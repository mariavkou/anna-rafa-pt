-- Fill a viewed week with hourly availability, 09:00 through 20:00 inclusive.
-- Existing appointments, group classes and blocked slots always take precedence.
create function public.ensure_admin_week(p_monday date) returns void
language plpgsql security definer set search_path='' as $$
declare v_day integer; v_hour integer; v_start timestamptz;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 if p_monday is null or extract(isodow from p_monday)<>1 then raise exception 'Choose a week beginning on Monday.'; end if;
 perform pg_advisory_xact_lock(734912);
 for v_day in 0..6 loop
  for v_hour in 9..20 loop
   v_start:=((p_monday+v_day)+make_time(v_hour,0,0)) at time zone 'Europe/Zurich';
   if v_start>now() and not exists(
    select 1 from public.calendar_slots s
    where s.starts_at<v_start+interval '1 hour' and s.ends_at>v_start
   ) then
    insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open)
    values(v_start,v_start+interval '1 hour','personal',1,true)
    on conflict do nothing;
   end if;
  end loop;
 end loop;
end $$;
revoke execute on function public.ensure_admin_week(date) from public,anon;
grant execute on function public.ensure_admin_week(date) to authenticated;
