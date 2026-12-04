-- Remove a customer from the admin directory without erasing reservations,
-- package history or login accounts.
alter table public.profiles add column archived_at timestamptz;
alter table public.guest_customers add column archived_at timestamptz;
alter table public.guest_package_requests add column archived_at timestamptz;
create function public.admin_remove_customer(p_type text,p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_guest uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 if p_type='account' then
  update public.profiles set archived_at=coalesce(archived_at,now()) where id=p_id and role='customer';
  if not found then raise exception 'Customer not found.'; end if;
 elsif p_type='guest' then
  update public.guest_customers set archived_at=coalesce(archived_at,now()) where id=p_id;
  if not found then raise exception 'Customer not found.'; end if;
  update public.guest_package_requests set archived_at=coalesce(archived_at,now()) where guest_customer_id=p_id;
 elsif p_type='request' then
  update public.guest_package_requests set archived_at=coalesce(archived_at,now()) where id=p_id returning guest_customer_id into v_guest;
  if not found then raise exception 'Customer not found.'; end if;
  if v_guest is not null then
   update public.guest_customers set archived_at=coalesce(archived_at,now()) where id=v_guest;
   update public.guest_package_requests set archived_at=coalesce(archived_at,now()) where guest_customer_id=v_guest;
  end if;
 else raise exception 'Choose a valid customer type.';
 end if;
end $$;
revoke execute on function public.admin_remove_customer(text,uuid) from public,anon;
grant execute on function public.admin_remove_customer(text,uuid) to authenticated;
