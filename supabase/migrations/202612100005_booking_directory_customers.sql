-- Book any customer shown in the directory, including an unactivated guest.
create function public.admin_guest_request_customer(p_request uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_request public.guest_package_requests; v_id uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_request from public.guest_package_requests where id=p_request and archived_at is null for update;
 if v_request.guest_customer_id is not null then return v_request.guest_customer_id; end if;
 insert into public.guest_customers(name,email,accepted_at) values(v_request.name,v_request.email,v_request.accepted_at) returning id into v_id;
 update public.guest_package_requests set guest_customer_id=v_id where id=p_request;
 return v_id;
end $$;
revoke execute on function public.admin_guest_request_customer(uuid) from public,anon;
grant execute on function public.admin_guest_request_customer(uuid) to authenticated;

create or replace function public.activate_guest_package(p_request uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_request public.guest_package_requests; v_product public.products; v_guest uuid; v_slot uuid; v_booking uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_request from public.guest_package_requests where id=p_request for update;
 if v_request.status='active' then return; end if;
 if v_request.status<>'pending' then raise exception 'This request is no longer pending.'; end if;
 select * into strict v_product from public.products where id=v_request.product_id;
 v_guest:=public.admin_guest_request_customer(p_request);
 update public.guest_package_requests set status='active',guest_customer_id=v_guest,remaining=v_product.sessions,expires_at=case when v_product.validity_months is null then null else now()+make_interval(months=>v_product.validity_months) end where id=p_request;
 for v_slot in select id from public.calendar_slots where id=any(v_request.preferred_slot_ids) and is_open and starts_at>now() and (kind='group')=(v_product.kind='group') order by starts_at loop
  v_booking:=public.admin_save_booking(null,v_slot,null,v_guest,v_request.name,v_request.email,v_product.kind,'pending',null);
  update public.bookings set guest_package_request_id=p_request where id=v_booking;
 end loop;
end $$;
