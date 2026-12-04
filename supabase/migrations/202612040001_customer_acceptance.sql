-- Acceptance is an admin acknowledgement, independent from package activation.
alter table public.profiles add column accepted_at timestamptz;
alter table public.guest_customers add column accepted_at timestamptz;
alter table public.guest_package_requests add column accepted_at timestamptz;

create function public.admin_accept_customer(p_type text,p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 if p_type='account' then
  update public.profiles set accepted_at=coalesce(accepted_at,now()) where id=p_id and role='customer';
 elsif p_type='request' then
  update public.guest_package_requests set accepted_at=coalesce(accepted_at,now()) where id=p_id;
  if not found then raise exception 'Customer not found.'; end if;
  update public.guest_customers set accepted_at=coalesce(accepted_at,now()) where id=(select guest_customer_id from public.guest_package_requests where id=p_id);
  return;
 elsif p_type='guest' then
  update public.guest_customers set accepted_at=coalesce(accepted_at,now()) where id=p_id;
  if not found then raise exception 'Customer not found.'; end if;
  update public.guest_package_requests set accepted_at=coalesce(accepted_at,now()) where guest_customer_id=p_id;
  return;
 else raise exception 'Choose a valid customer type.';
 end if;
 if not found then raise exception 'Customer not found.'; end if;
end $$;
revoke execute on function public.admin_accept_customer(text,uuid) from public,anon;
grant execute on function public.admin_accept_customer(text,uuid) to authenticated;
