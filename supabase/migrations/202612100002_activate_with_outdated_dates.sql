-- Outdated or closed requested dates must not block package activation.
-- Keep the original proposals for history; skipped dates consume no credits.
-- Activate a requested package while leaving its dates pending individual review.
create or replace function public.activate_package_for_review(p_package uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_pkg public.customer_packages; v_kind text; v_slot uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_pkg from public.customer_packages where id=p_package for update;
 if v_pkg.status<>'pending' then return; end if;
 select kind into strict v_kind from public.products where id=v_pkg.product_id;
 perform public.activate_package(p_package);
 for v_slot in select id from public.calendar_slots where id=any(v_pkg.preferred_slot_ids) and is_open and starts_at>now() and (kind='group')=(v_kind='group') order by starts_at loop
  perform public.admin_save_booking(null,v_slot,v_pkg.customer_id,null,'',null,v_kind,'pending',p_package);
 end loop;
end $$;
revoke execute on function public.activate_package_for_review(uuid) from public,anon;
grant execute on function public.activate_package_for_review(uuid) to authenticated;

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
 insert into public.guest_customers(name,email) values(v_request.name,v_request.email) returning id into v_guest;
 update public.guest_package_requests set status='active',guest_customer_id=v_guest,remaining=v_product.sessions,expires_at=case when v_product.validity_months is null then null else now()+make_interval(months=>v_product.validity_months) end where id=p_request;
 for v_slot in select id from public.calendar_slots where id=any(v_request.preferred_slot_ids) and is_open and starts_at>now() and (kind='group')=(v_product.kind='group') order by starts_at loop
  v_booking:=public.admin_save_booking(null,v_slot,null,v_guest,v_request.name,v_request.email,v_product.kind,'pending',null);
  update public.bookings set guest_package_request_id=p_request where id=v_booking;
 end loop;
end $$;
