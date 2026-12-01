-- Reserve the established weekly group hours instead of offering personal bookings.
-- Safe to apply after migration 004, even if it already created personal slots.
create or replace function public.ensure_admin_week(p_monday date) returns void
language plpgsql security definer set search_path='' as $$
declare v_day integer; v_hour integer; v_start timestamptz; v_group boolean; v_existing public.calendar_slots;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 if p_monday is null or extract(isodow from p_monday)<>1 then raise exception 'Choose a week beginning on Monday.'; end if;
 perform pg_advisory_xact_lock(734912);
 for v_day in 0..6 loop
  for v_hour in 9..20 loop
   v_start:=((p_monday+v_day)+make_time(v_hour,0,0)) at time zone 'Europe/Zurich';
   if v_start<=now() then continue; end if;
   v_group:=(v_day=0 and v_hour in (12,18)) or (v_day=2 and v_hour=12) or (v_day=4 and v_hour in (12,17));
   -- Correct empty default personal slots created by the earlier migration.
   -- Never reclassify a booked, blocked or off-hour appointment.
   select * into v_existing from public.calendar_slots s
   where s.starts_at=v_start and s.ends_at=v_start+interval '1 hour' for update;
   if found then
    if v_group and v_existing.kind='personal' and v_existing.is_open and not exists(
     select 1 from public.bookings b where b.slot_id=v_existing.id and b.status in ('pending','confirmed')
    ) then
     update public.calendar_slots set kind='group',capacity=6 where id=v_existing.id;
    end if;
   elsif not exists(select 1 from public.calendar_slots s where s.starts_at<v_start+interval '1 hour' and s.ends_at>v_start) then
    insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open)
    values(v_start,v_start+interval '1 hour',case when v_group then 'group' else 'personal' end,case when v_group then 6 else 1 end,true)
    on conflict do nothing;
   end if;
  end loop;
 end loop;
end $$;
revoke execute on function public.ensure_admin_week(date) from public,anon;
grant execute on function public.ensure_admin_week(date) to authenticated;

-- Repair already-published future weeks immediately, not only the week Anna opens.
do $$
begin
 perform pg_advisory_xact_lock(734912);
 update public.calendar_slots s set kind='group',capacity=6
 where s.kind='personal' and s.is_open and s.starts_at>now()
 and s.ends_at=s.starts_at+interval '1 hour'
 and (
  (extract(isodow from s.starts_at at time zone 'Europe/Zurich')=1 and (s.starts_at at time zone 'Europe/Zurich')::time in (time '12:00',time '18:00'))
  or (extract(isodow from s.starts_at at time zone 'Europe/Zurich')=3 and (s.starts_at at time zone 'Europe/Zurich')::time=time '12:00')
  or (extract(isodow from s.starts_at at time zone 'Europe/Zurich')=5 and (s.starts_at at time zone 'Europe/Zurich')::time in (time '12:00',time '17:00'))
 )
 and not exists(select 1 from public.bookings b where b.slot_id=s.id and b.status in ('pending','confirmed'));
end $$;
