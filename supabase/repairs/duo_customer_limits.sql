-- Run this complete file in the Supabase SQL Editor. Safe to run again.
-- Updates admin functions only; existing customers, bookings and credits are preserved.
begin;

-- Admins may enter six customers for Group and two for Personal / Duo.
-- Public personal reservations still occupy a private appointment.
create or replace function public.admin_save_booking(p_booking uuid,p_slot uuid,p_customer uuid,p_guest uuid,p_name text,p_email text,p_format text,p_status text,p_package uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_old public.bookings; v_slot public.calendar_slots; v_pkg public.customer_packages; v_product public.products;
 v_guest uuid:=p_guest; v_id uuid; v_charge boolean:=false;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 if p_status not in ('pending','confirmed') or p_format not in ('online','person','duo','group') then raise exception 'Choose a valid booking format and status.'; end if;
 -- Serialize administrative lifecycle changes, including credit refunds.
 perform pg_advisory_xact_lock(734912);
 if p_booking is not null then
 select * into strict v_old from public.bookings where id=p_booking for update;
 if v_old.status='cancelled' then raise exception 'Create a new booking instead of editing a cancelled one.'; end if;
 end if;
 perform 1 from public.calendar_slots where id in (p_slot,v_old.slot_id) order by id for update;
 select * into strict v_slot from public.calendar_slots where id=p_slot;
 if p_booking is null or p_slot is distinct from v_old.slot_id then
 if v_slot.starts_at<=now() or not v_slot.is_open then raise exception 'Choose an open future slot.'; end if;
 end if;
 if (p_format='group')<>(v_slot.kind='group') then raise exception 'This slot does not match the training format.'; end if;
 if (select count(*) from public.bookings where slot_id=p_slot and status in ('pending','confirmed') and id is distinct from p_booking)>=(case when v_slot.kind='group' then 6 else 2 end) then raise exception 'This slot is fully booked.'; end if;
 if p_customer is not null then
 if not exists(select 1 from public.profiles where id=p_customer and role='customer') then raise exception 'Choose a customer account.'; end if;
 v_guest:=null;
 else
 if v_guest is null then
 if length(trim(coalesce(p_name,''))) not between 1 and 150 then raise exception 'Enter the customer name.'; end if;
 insert into public.guest_customers(name,email) values(trim(p_name),nullif(trim(p_email),'')) returning id into v_guest;
 elsif not exists(select 1 from public.guest_customers where id=v_guest) then raise exception 'Customer record not found.';
 else
 if length(trim(coalesce(p_name,''))) not between 1 and 150 then raise exception 'Enter the customer name.'; end if;
 update public.guest_customers set name=trim(p_name),email=nullif(trim(p_email),'') where id=v_guest;
 end if;
 end if;
 if exists(select 1 from public.bookings where slot_id=p_slot and status in ('pending','confirmed') and id is distinct from p_booking
 and ((p_customer is not null and customer_id=p_customer) or (v_guest is not null and guest_customer_id=v_guest))) then raise exception 'This customer already has a booking in this slot.'; end if;
 -- Refund the previous allocation first; the transaction rolls it back if validation fails.
 if v_old.id is not null and v_old.credit_used and v_old.package_id is not null then
 update public.customer_packages set remaining=remaining+1 where id=v_old.package_id;
 end if;
 if p_package is not null then
 select * into strict v_pkg from public.customer_packages where id=p_package for update;
 select * into strict v_product from public.products where id=v_pkg.product_id;
 if p_customer is null or v_pkg.customer_id<>p_customer or v_product.kind<>p_format then raise exception 'The package must belong to this customer and training format.'; end if;
 if v_pkg.status<>'active' or v_pkg.remaining<1 then raise exception 'The selected package has no active credits.'; end if;
 if v_pkg.expires_at is not null and v_slot.starts_at>=v_pkg.expires_at then raise exception 'Choose a date before the package expires.'; end if;
 update public.customer_packages set remaining=remaining-1 where id=p_package;
 v_charge:=true;
 end if;
 if p_booking is null then
 insert into public.bookings(customer_id,guest_customer_id,package_id,slot_id,format,status,credit_used)
 values(p_customer,v_guest,p_package,p_slot,p_format,p_status,v_charge) returning id into v_id;
 else
 update public.bookings set customer_id=p_customer,guest_customer_id=v_guest,package_id=p_package,slot_id=p_slot,format=p_format,status=p_status,credit_used=v_charge where id=p_booking returning id into v_id;
 end if;
 return v_id;
end $$;

-- Save both named Duo participants atomically. The package belongs to the
-- first customer and one package session covers both participants.
create or replace function public.admin_save_duo_booking(p_slot uuid,p_first jsonb,p_second jsonb,p_status text,p_package uuid) returns uuid[]
language plpgsql security definer set search_path='' as $$
declare v_first uuid; v_second uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 v_first:=public.admin_save_booking(null,p_slot,nullif(p_first->>'customer_id','')::uuid,nullif(p_first->>'guest_customer_id','')::uuid,coalesce(p_first->>'name',''),p_first->>'email','duo',p_status,p_package);
 v_second:=public.admin_save_booking(null,p_slot,nullif(p_second->>'customer_id','')::uuid,nullif(p_second->>'guest_customer_id','')::uuid,coalesce(p_second->>'name',''),p_second->>'email','duo',p_status,null);
 return array[v_first,v_second];
end $$;
revoke execute on function public.admin_save_duo_booking(uuid,jsonb,jsonb,text,uuid) from public,anon;
grant execute on function public.admin_save_duo_booking(uuid,jsonb,jsonb,text,uuid) to authenticated;

commit;
