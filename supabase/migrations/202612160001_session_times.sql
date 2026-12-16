-- Sessions may occupy part of an hour or extend across neighbouring free hours.
do $$ declare v_constraint record; begin
 for v_constraint in select conname from pg_constraint where conrelid='public.calendar_slots'::regclass and contype='c' and pg_get_constraintdef(oid) like '%ends_at%' loop
  execute format('alter table public.calendar_slots drop constraint %I',v_constraint.conname);
 end loop;
end $$;
alter table public.calendar_slots add constraint positive_session_duration check(ends_at>starts_at);

create function public.admin_resize_session(p_slot uuid,p_start timestamptz,p_end timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare v_original public.calendar_slots; v_other public.calendar_slots;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_original from public.calendar_slots where id=p_slot for update;
 if p_start=v_original.starts_at and p_end=v_original.ends_at then return; end if;
 if p_start is null or p_end is null or p_start<=now() or p_end<p_start+interval '15 minutes'
  or (p_start at time zone 'Europe/Zurich')::date<>(p_end at time zone 'Europe/Zurich')::date
  then raise exception 'Choose future start and end times on the same day, at least 15 minutes apart.'; end if;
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
  delete from public.calendar_slots where id=v_other.id;
  if v_other.starts_at<p_start then
   insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(v_other.starts_at,p_start,v_other.kind,v_other.capacity,v_other.is_open);
  end if;
  if v_other.ends_at>p_end then
   insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(p_end,v_other.ends_at,v_other.kind,v_other.capacity,v_other.is_open);
  end if;
 end loop;
 update public.calendar_slots set starts_at=p_start,ends_at=p_end where id=p_slot;
 -- Restore any time vacated in the original slot as bookable availability.
 if v_original.starts_at<least(p_start,v_original.ends_at) then
  insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(v_original.starts_at,least(p_start,v_original.ends_at),v_original.kind,v_original.capacity,v_original.is_open);
 end if;
 if greatest(p_end,v_original.starts_at)<v_original.ends_at then
  insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(greatest(p_end,v_original.starts_at),v_original.ends_at,v_original.kind,v_original.capacity,v_original.is_open);
 end if;
end $$;
revoke execute on function public.admin_resize_session(uuid,timestamptz,timestamptz) from public,anon;
grant execute on function public.admin_resize_session(uuid,timestamptz,timestamptz) to authenticated;

create function public.admin_save_timed_booking(p_booking jsonb,p_start timestamptz,p_end timestamptz) returns uuid[]
language plpgsql security definer set search_path='' as $$
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform public.admin_resize_session((p_booking->>'slot_id')::uuid,p_start,p_end);
 return public.admin_save_package_booking(p_booking);
end $$;
revoke execute on function public.admin_save_timed_booking(jsonb,timestamptz,timestamptz) from public,anon;
grant execute on function public.admin_save_timed_booking(jsonb,timestamptz,timestamptz) to authenticated;

-- Availability edits preserve the session duration.
create or replace function public.save_calendar_slot(p_id uuid,p_start timestamptz,p_kind text,p_open boolean) returns void language plpgsql security definer set search_path='' as $$
declare v_existing public.calendar_slots;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 if p_start<=now() then raise exception 'Choose a future date and time.'; end if;
 if p_kind not in ('personal','group') then raise exception 'Choose a valid slot format.'; end if;
 if p_id is not null then
 select * into strict v_existing from public.calendar_slots where id=p_id for update;
 if exists(select 1 from public.bookings where slot_id=p_id and status in ('pending','confirmed')) and (v_existing.starts_at<>p_start or v_existing.kind<>p_kind) then raise exception 'Move or cancel existing bookings before changing the time or format.'; end if;
 update public.calendar_slots set starts_at=p_start,ends_at=p_start+(ends_at-starts_at),kind=p_kind,capacity=case when p_kind='group' then 6 else 1 end,is_open=p_open where id=p_id;
 else
 insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values(p_start,p_start+interval '1 hour',p_kind,case when p_kind='group' then 6 else 1 end,p_open);
 end if;
end $$;

