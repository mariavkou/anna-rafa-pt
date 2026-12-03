-- Guest contact details are private. Anonymous visitors may submit a request,
-- but only administrators may read requests; no login account is created.
create table public.guest_package_requests (
 id uuid primary key default gen_random_uuid(),
 request_token uuid not null unique,
 name text not null check(length(name) between 1 and 150),
 email text not null check(length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 product_id text not null references public.products(id),
 preferred_slot_ids uuid[] not null default '{}',
 status text not null default 'pending' check(status in ('pending','active','cancelled')),
 created_at timestamptz not null default now()
);
alter table public.guest_package_requests enable row level security;
revoke all on public.guest_package_requests from anon,authenticated;
grant select on public.guest_package_requests to authenticated;
create policy admin_guest_requests on public.guest_package_requests for select to authenticated using(public.booking_admin());

create function public.request_guest_package(p_token uuid,p_name text,p_email text,p_product text,p_slots uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare v_product public.products; v_slot public.calendar_slots; v_id uuid;
begin
 perform pg_advisory_xact_lock(734912);
 if p_token is null or length(trim(coalesce(p_name,''))) not between 1 and 150 then raise exception 'Enter your full name.'; end if;
 if length(coalesce(p_email,''))>254 or trim(coalesce(p_email,'')) !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'Enter a valid email address.'; end if;
 -- A retry with the same token must not create another request or reveal data.
 if exists(select 1 from public.guest_package_requests where request_token=p_token) then return; end if;
 select * into strict v_product from public.products where id=p_product;
 if p_slots is null or cardinality(p_slots)>v_product.sessions then raise exception 'Choose no more dates than the package includes.'; end if;
 if cardinality(p_slots)<>(select count(distinct id) from unnest(p_slots) id) then raise exception 'Choose each date only once.'; end if;
 foreach v_id in array p_slots loop
  select * into strict v_slot from public.calendar_slots where id=v_id;
  if not v_slot.is_open or v_slot.starts_at<=now() or (v_product.kind='group')<>(v_slot.kind='group') then raise exception 'Choose an available future date for this package.'; end if;
  if (select count(*) from public.bookings where slot_id=v_id and status in ('pending','confirmed'))>=v_slot.capacity then raise exception 'One of your preferred dates is unavailable.'; end if;
 end loop;
 insert into public.guest_package_requests(request_token,name,email,product_id,preferred_slot_ids) values(p_token,trim(p_name),lower(trim(p_email)),p_product,p_slots);
end $$;
revoke execute on function public.request_guest_package(uuid,text,text,text,uuid[]) from public;
grant execute on function public.request_guest_package(uuid,text,text,text,uuid[]) to anon,authenticated;
