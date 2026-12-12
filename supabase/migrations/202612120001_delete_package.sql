-- Retain guest customer identity even when their last package is deleted.
alter table public.guest_customers add column origin text not null default 'manual' check(origin in ('manual','guest'));
update public.guest_customers g set origin='guest' where exists(select 1 from public.guest_package_requests r where r.guest_customer_id=g.id);

create or replace function public.admin_guest_request_customer(p_request uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_request public.guest_package_requests; v_id uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_request from public.guest_package_requests where id=p_request and archived_at is null for update;
 if v_request.guest_customer_id is not null then return v_request.guest_customer_id; end if;
 insert into public.guest_customers(name,email,accepted_at,origin) values(v_request.name,v_request.email,v_request.accepted_at,'guest') returning id into v_id;
 update public.guest_package_requests set guest_customer_id=v_id where id=p_request;
 return v_id;
end $$;

create function public.admin_delete_package(p_package uuid,p_guest boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare v_request public.guest_package_requests;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 if p_guest then
  select * into v_request from public.guest_package_requests where id=p_package for update;
  if not found then return; end if;
  if v_request.guest_customer_id is null and v_request.archived_at is null then
   perform public.admin_guest_request_customer(p_package);
  end if;
  delete from public.bookings where guest_package_request_id=p_package;
  delete from public.guest_package_requests where id=p_package;
 else
  perform 1 from public.customer_packages where id=p_package for update;
  if not found then return; end if;
  delete from public.bookings where package_id=p_package;
  delete from public.customer_packages where id=p_package;
 end if;
 -- Foreign keys remove proposal holds. Customer/Auth records and slots remain.
end $$;
revoke execute on function public.admin_delete_package(uuid,boolean) from public,anon;
grant execute on function public.admin_delete_package(uuid,boolean) to authenticated;
