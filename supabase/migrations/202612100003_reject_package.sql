-- Keep rejected requests for history while releasing all proposed date holds.
alter table public.customer_packages drop constraint customer_packages_status_check;
alter table public.customer_packages add constraint customer_packages_status_check check(status in ('pending','active','rejected'));
alter table public.guest_package_requests drop constraint guest_package_requests_status_check;
alter table public.guest_package_requests add constraint guest_package_requests_status_check check(status in ('pending','active','cancelled','rejected'));
alter table public.customer_packages add column rejected_at timestamptz;
alter table public.guest_package_requests add column rejected_at timestamptz;

create function public.admin_reject_package(p_package uuid,p_guest boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare v_status text;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 if p_guest then
  select status into strict v_status from public.guest_package_requests where id=p_package for update;
 else
  select status into strict v_status from public.customer_packages where id=p_package for update;
 end if;
 if v_status='rejected' then return; end if;
 if v_status<>'pending' then raise exception 'Only pending package requests can be rejected.'; end if;
 if p_guest then
  update public.guest_package_requests set status='rejected',rejected_at=now() where id=p_package;
 else
  update public.customer_packages set status='rejected',rejected_at=now() where id=p_package;
 end if;
 -- The existing status triggers release request holds atomically.
end $$;
revoke execute on function public.admin_reject_package(uuid,boolean) from public,anon;
grant execute on function public.admin_reject_package(uuid,boolean) to authenticated;

-- Direct activation must not bypass a rejection.
create or replace function public.activate_package(p_package uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_pkg public.customer_packages; v_months integer;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_pkg from public.customer_packages where id=p_package for update;
 if v_pkg.status='active' then return; end if;
 if v_pkg.status<>'pending' then raise exception 'Only pending package requests can be activated.'; end if;
 select validity_months into v_months from public.products where id=v_pkg.product_id;
 update public.customer_packages set status='active',expires_at=case when v_months is null then null else now()+make_interval(months=>v_months) end where id=p_package;
end $$;
