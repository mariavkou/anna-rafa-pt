-- Customers can move their own future booking without consuming a second credit.
-- Confirmed sessions require 24 hours' notice; the new date awaits trainer review.
create function public.customer_reschedule_booking(p_booking uuid,p_target uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_booking public.bookings; v_source public.calendar_slots; v_target public.calendar_slots; v_pkg public.customer_packages; v_kind text;
begin
 if auth.uid() is null then raise exception 'Please sign in first.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_booking from public.bookings where id=p_booking for update;
 if v_booking.customer_id is distinct from auth.uid() then raise exception 'This booking belongs to another customer.'; end if;
 if v_booking.status not in ('pending','confirmed') then raise exception 'This booking is no longer active.'; end if;
 if v_booking.slot_id=p_target then return; end if;
 select * into strict v_source from public.calendar_slots where id=v_booking.slot_id;
 if v_source.starts_at<=now() or (v_booking.status='confirmed' and v_source.starts_at<now()+interval '24 hours') then raise exception 'Confirmed bookings can be changed at least 24 hours before the session. Contact Anna for help.'; end if;
 select * into strict v_target from public.calendar_slots where id=p_target for update;
 if v_booking.package_id is null then raise exception 'Contact Anna to change a booking without a package.'; end if;
 select * into strict v_pkg from public.customer_packages where id=v_booking.package_id;
 select kind into strict v_kind from public.products where id=v_pkg.product_id;
 if v_pkg.status<>'active' or (v_pkg.expires_at is not null and (v_pkg.expires_at<=now() or v_target.starts_at>=v_pkg.expires_at)) then raise exception 'Choose a date within your active package validity.'; end if;
 if not v_target.is_open or v_target.starts_at<=now() or (v_kind='group')<>(v_target.kind='group') then raise exception 'Choose an available future date for the same training format.'; end if;
 if (select count(*) from public.bookings where slot_id=p_target and status in ('pending','confirmed'))>=v_target.capacity then raise exception 'This time is fully booked.'; end if;
 if exists(select 1 from public.bookings where slot_id=p_target and customer_id=auth.uid() and status in ('pending','confirmed')) then raise exception 'You already have a booking on this date.'; end if;
 update public.bookings set slot_id=p_target,status='pending' where id=p_booking;
end $$;
revoke execute on function public.customer_reschedule_booking(uuid,uuid) from public,anon;
grant execute on function public.customer_reschedule_booking(uuid,uuid) to authenticated;
