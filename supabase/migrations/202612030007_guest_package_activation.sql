-- Guest activation creates private guest records and pending reservations.
-- Guest session credits are tracked separately from account-owned packages.
alter table public.guest_package_requests add column guest_customer_id uuid references public.guest_customers(id), add column remaining integer check(remaining>=0), add column expires_at timestamptz;
alter table public.bookings add column guest_package_request_id uuid references public.guest_package_requests(id);
alter table public.bookings add constraint one_package_source check(package_id is null or guest_package_request_id is null);

create function public.track_guest_package_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_old uuid; v_new uuid; v_pkg public.guest_package_requests; v_product public.products; v_slot public.calendar_slots;
begin
 if TG_OP<>'INSERT' and OLD.status in ('pending','confirmed') then v_old:=OLD.guest_package_request_id; end if;
 if TG_OP<>'DELETE' and NEW.status in ('pending','confirmed') then v_new:=NEW.guest_package_request_id; end if;
 if v_new is not null then
  select * into strict v_pkg from public.guest_package_requests where id=v_new for update;
  select * into strict v_product from public.products where id=v_pkg.product_id;
  select * into strict v_slot from public.calendar_slots where id=NEW.slot_id;
  if v_pkg.status<>'active' or v_pkg.guest_customer_id is distinct from NEW.guest_customer_id or NEW.format<>v_product.kind then raise exception 'Choose an active guest package for this customer and format.'; end if;
  if v_pkg.expires_at is not null and v_slot.starts_at>=v_pkg.expires_at then raise exception 'Choose a date before the package expires.'; end if;
 end if;
 if v_old is distinct from v_new then
  if v_old is not null then update public.guest_package_requests set remaining=remaining+1 where id=v_old; end if;
  if v_new is not null then
   update public.guest_package_requests set remaining=remaining-1 where id=v_new and remaining>0;
   if not found then raise exception 'This guest package has no sessions left.'; end if;
  end if;
 end if;
 return null;
end $$;
create trigger guest_package_credit after insert or update or delete on public.bookings for each row execute function public.track_guest_package_credit();

create function public.activate_guest_package(p_request uuid) returns void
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
 foreach v_slot in array v_request.preferred_slot_ids loop
  v_booking:=public.admin_save_booking(null,v_slot,null,v_guest,v_request.name,v_request.email,v_product.kind,'pending',null);
  update public.bookings set guest_package_request_id=p_request where id=v_booking;
 end loop;
end $$;
revoke execute on function public.activate_guest_package(uuid),public.track_guest_package_credit() from public,anon;
grant execute on function public.activate_guest_package(uuid) to authenticated;
