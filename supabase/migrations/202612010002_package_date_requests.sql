-- Preferred dates are proposals, not reservations. Approval validates and books
-- every date atomically, or leaves the entire request pending.
alter table public.customer_packages add column preferred_slot_ids uuid[] not null default '{}';

create function public.request_package_with_dates(p_product text,p_slots uuid[]) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_pkg public.customer_packages; v_product public.products; v_slot public.calendar_slots; v_slot_id uuid;
begin
 if auth.uid() is null then raise exception 'Please sign in first.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_product from public.products where id=p_product;
 if p_slots is null or cardinality(p_slots)>v_product.sessions then raise exception 'Choose no more dates than the package includes.'; end if;
 if cardinality(p_slots)<>(select count(distinct id) from unnest(p_slots) id) then raise exception 'Choose each date only once.'; end if;
 foreach v_slot_id in array p_slots loop
  select * into strict v_slot from public.calendar_slots where id=v_slot_id;
  if not v_slot.is_open or v_slot.starts_at<=now() or (v_product.kind='group')<>(v_slot.kind='group') then raise exception 'Choose an available future date for this package.'; end if;
  if (select count(*) from public.bookings where slot_id=v_slot_id and status in ('pending','confirmed'))>=v_slot.capacity then raise exception 'One of your preferred dates is fully booked.'; end if;
  if exists(select 1 from public.bookings where slot_id=v_slot_id and customer_id=auth.uid() and status in ('pending','confirmed')) then raise exception 'You already have a booking on a selected date.'; end if;
 end loop;
 v_id:=public.request_package(p_product);
 select * into strict v_pkg from public.customer_packages where id=v_id for update;
 if v_pkg.status<>'pending' then raise exception 'You already have an active package of this type. Choose its remaining dates from your profile.'; end if;
 update public.customer_packages set preferred_slot_ids=p_slots where id=v_id;
 return v_id;
end $$;

create function public.approve_package_request(p_package uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_pkg public.customer_packages; v_kind text; v_slot_id uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_pkg from public.customer_packages where id=p_package for update;
 if v_pkg.status<>'pending' then return; end if;
 select kind into strict v_kind from public.products where id=v_pkg.product_id;
 perform public.activate_package(p_package);
 foreach v_slot_id in array v_pkg.preferred_slot_ids loop
  perform public.admin_save_booking(null,v_slot_id,v_pkg.customer_id,null,'',null,v_kind,'confirmed',p_package);
 end loop;
end $$;
revoke execute on function public.request_package_with_dates(text,uuid[]),public.approve_package_request(uuid) from public,anon;
grant execute on function public.request_package_with_dates(text,uuid[]),public.approve_package_request(uuid) to authenticated;
