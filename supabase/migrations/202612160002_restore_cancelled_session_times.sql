-- Remember the layout before time editing so cancellation can restore it.
create table public.session_time_layouts (
 slot_id uuid primary key references public.calendar_slots(id) on delete cascade,
 original_slots jsonb not null,
 generated_ids uuid[] not null default '{}'
);
alter table public.session_time_layouts enable row level security;
revoke all on public.session_time_layouts from public,anon,authenticated;

create or replace function public.admin_resize_session(p_slot uuid,p_start timestamptz,p_end timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare v_original public.calendar_slots; v_other public.calendar_slots; v_generated uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_original from public.calendar_slots where id=p_slot for update;
 if p_start=v_original.starts_at and p_end=v_original.ends_at then return; end if;
 if p_start is null or p_end is null or p_start<=now() or p_end<p_start+interval '15 minutes'
  or (p_start at time zone 'Europe/Zurich')::date<>(p_end at time zone 'Europe/Zurich')::date
  then raise exception 'Choose future start and end times on the same day, at least 15 minutes apart.'; end if;
 insert into public.session_time_layouts(slot_id,original_slots) values(p_slot,jsonb_build_array(to_jsonb(v_original))) on conflict(slot_id) do nothing;
 -- A group/Duo slot is one session: all customers already in it share its times.
 if exists(select 1 from public.bookings b left join public.customer_packages p on p.id=b.package_id left join public.guest_package_requests g on g.id=b.guest_package_request_id
  where b.slot_id=p_slot and b.status in ('pending','confirmed') and coalesce(p.expires_at,g.expires_at)<=p_start)
  then raise exception 'The new time falls outside a customer package validity.'; end if;
 for v_other in select * from public.calendar_slots where id<>p_slot and starts_at<p_end and ends_at>p_start order by starts_at for update loop
  if not v_other.is_open or (v_original.kind='personal' and v_other.kind='group')
   or exists(select 1 from public.bookings where slot_id=v_other.id)
   or exists(select 1 from public.session_request_holds where slot_id=v_other.id)
   or exists(select 1 from public.customer_packages where v_other.id=any(preferred_slot_ids))
   or exists(select 1 from public.guest_package_requests where v_other.id=any(preferred_slot_ids))
   then raise exception 'This time overlaps another session, requested date or unavailable slot. Choose another time.'; end if;
  update public.session_time_layouts set original_slots=original_slots||jsonb_build_array(to_jsonb(v_other))
   where slot_id=p_slot and not(v_other.id=any(generated_ids))
   and not exists(select 1 from jsonb_array_elements(original_slots) item where item->>'id'=v_other.id::text);
  delete from public.calendar_slots where id=v_other.id;
  if v_other.starts_at<p_start then
   insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(v_other.starts_at,p_start,v_other.kind,v_other.capacity,v_other.is_open) returning id into v_generated;
   update public.session_time_layouts set generated_ids=array_append(generated_ids,v_generated) where slot_id=p_slot;
  end if;
  if v_other.ends_at>p_end then
   insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(p_end,v_other.ends_at,v_other.kind,v_other.capacity,v_other.is_open) returning id into v_generated;
   update public.session_time_layouts set generated_ids=array_append(generated_ids,v_generated) where slot_id=p_slot;
  end if;
 end loop;
 update public.calendar_slots set starts_at=p_start,ends_at=p_end where id=p_slot;
 -- Restore any time vacated in the original slot as bookable availability.
 if v_original.starts_at<least(p_start,v_original.ends_at) then
  insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(v_original.starts_at,least(p_start,v_original.ends_at),v_original.kind,v_original.capacity,v_original.is_open) returning id into v_generated;
   update public.session_time_layouts set generated_ids=array_append(generated_ids,v_generated) where slot_id=p_slot;
 end if;
 if greatest(p_end,v_original.starts_at)<v_original.ends_at then
  insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(greatest(p_end,v_original.starts_at),v_original.ends_at,v_original.kind,v_original.capacity,v_original.is_open) returning id into v_generated;
   update public.session_time_layouts set generated_ids=array_append(generated_ids,v_generated) where slot_id=p_slot;
 end if;
end $$;

-- Restore only when no other booking or requested date uses the changed area.
-- A later cancellation retries any layout that could not yet be restored.
create function public.restore_unused_session_layouts() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_layout public.session_time_layouts; v_source public.calendar_slots;
 v_original public.calendar_slots; v_ids uuid[]; v_history jsonb; v_entry jsonb; v_destination uuid;
begin
 if OLD.status not in ('pending','confirmed') then return null; end if;
 if TG_OP='UPDATE' and NEW.status in ('pending','confirmed') and NEW.slot_id=OLD.slot_id then return null; end if;
 perform pg_advisory_xact_lock(734912);
 for v_layout in select * from public.session_time_layouts order by slot_id for update loop
  if not exists(select 1 from public.session_time_layouts where slot_id=v_layout.slot_id) then continue; end if;
  select * into v_source from jsonb_populate_record(null::public.calendar_slots,v_layout.original_slots->0);
  select array_agg(distinct s.id) into v_ids from public.calendar_slots s where s.id=v_layout.slot_id or s.id=any(v_layout.generated_ids)
   or exists(select 1 from jsonb_populate_recordset(null::public.calendar_slots,v_layout.original_slots) o where s.starts_at<o.ends_at and s.ends_at>o.starts_at);
  if exists(select 1 from public.bookings where slot_id=any(v_ids) and status in ('pending','confirmed'))
   or exists(select 1 from public.session_request_holds where slot_id=any(v_ids)) then continue; end if;
  -- Keep cancelled booking history, remapping it onto the restored slot.
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'start',s.starts_at)),'[]') into v_history
   from public.bookings b join public.calendar_slots s on s.id=b.slot_id where b.slot_id=any(v_ids) and b.slot_id<>v_layout.slot_id;
  update public.bookings set slot_id=v_layout.slot_id where slot_id=any(v_ids) and slot_id<>v_layout.slot_id;
  delete from public.calendar_slots where id=any(v_ids) and id<>v_layout.slot_id;
  update public.calendar_slots set starts_at=v_source.starts_at,ends_at=v_source.ends_at,kind=v_source.kind,capacity=v_source.capacity,is_open=v_source.is_open where id=v_layout.slot_id;
  for v_original in select * from jsonb_populate_recordset(null::public.calendar_slots,v_layout.original_slots) loop
   if v_original.id<>v_layout.slot_id then
    insert into public.calendar_slots(id,starts_at,ends_at,kind,capacity,is_open) values(v_original.id,v_original.starts_at,v_original.ends_at,v_original.kind,v_original.capacity,v_original.is_open);
   end if;
  end loop;
  for v_entry in select * from jsonb_array_elements(v_history) loop
   select id into v_destination from jsonb_populate_recordset(null::public.calendar_slots,v_layout.original_slots)
    where starts_at<=(v_entry->>'start')::timestamptz and ends_at>(v_entry->>'start')::timestamptz order by starts_at limit 1;
   update public.bookings set slot_id=coalesce(v_destination,v_layout.slot_id) where id=(v_entry->>'id')::uuid;
  end loop;
  delete from public.session_time_layouts where slot_id=v_layout.slot_id;
 end loop;
 return null;
end $$;
revoke execute on function public.restore_unused_session_layouts() from public,anon,authenticated;
create trigger restore_cancelled_session_times after update of status,slot_id or delete on public.bookings for each row execute function public.restore_unused_session_layouts();
