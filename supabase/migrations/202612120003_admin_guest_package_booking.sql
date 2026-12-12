-- Assign guest package credits through the same atomic admin booking workflow.
create function public.admin_save_package_booking(p_booking jsonb) returns uuid[]
language plpgsql security definer set search_path='' as $$
declare v_guest_package uuid:=nullif(p_booking->>'guest_package_request_id','')::uuid;
 v_id uuid:=nullif(p_booking->>'id','')::uuid; v_guest uuid:=nullif(p_booking->>'guest_customer_id','')::uuid;
 v_account uuid:=nullif(p_booking->>'customer_id','')::uuid; v_package uuid:=nullif(p_booking->>'package_id','')::uuid;
 v_slot uuid:=(p_booking->>'slot_id')::uuid; v_format text:=p_booking->>'format';
 v_status text:=p_booking->>'status'; v_request public.guest_package_requests; v_ids uuid[];
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 if v_guest_package is not null then
  select * into strict v_request from public.guest_package_requests where id=v_guest_package for update;
  if v_package is not null or v_account is not null or v_request.guest_customer_id is distinct from v_guest or v_request.status<>'active' or v_request.archived_at is not null
   then raise exception 'Choose an active package belonging to this customer.'; end if;
  if not exists(select 1 from public.products where id=v_request.product_id and kind=v_format) then raise exception 'Training format must match the selected package.'; end if;
 end if;
 -- Detaching first refunds the old guest allocation. The whole transaction
 -- rolls back if the new booking, package or second participant is invalid.
 if v_id is not null then
  perform 1 from public.bookings where id=v_id for update;
  update public.bookings set guest_package_request_id=null where id=v_id;
 end if;
 if p_booking->'second_customer' is not null and p_booking->'second_customer'<>'null'::jsonb then
  if v_id is not null or v_format<>'duo' then raise exception 'Two customers can be added together only for a new Duo booking.'; end if;
  v_ids:=public.admin_save_duo_booking(v_slot,p_booking,p_booking->'second_customer',v_status,v_package);
 else
  v_ids:=array[public.admin_save_booking(v_id,v_slot,v_account,v_guest,coalesce(p_booking->>'name',''),p_booking->>'email',v_format,v_status,v_package)];
 end if;
 if v_guest_package is not null then
  update public.bookings set guest_package_request_id=v_guest_package where id=v_ids[1];
 end if;
 return v_ids;
end $$;
revoke execute on function public.admin_save_package_booking(jsonb) from public,anon;
grant execute on function public.admin_save_package_booking(jsonb) to authenticated;
