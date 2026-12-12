-- Customer notifications acknowledge viewing the directory, not package approval.
create function public.admin_mark_customers_seen() returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 update public.profiles set accepted_at=now() where role='customer' and archived_at is null and accepted_at is null;
 update public.guest_customers set accepted_at=now() where archived_at is null and accepted_at is null;
 update public.guest_package_requests set accepted_at=now() where archived_at is null and accepted_at is null;
end $$;
revoke execute on function public.admin_mark_customers_seen() from public,anon;
grant execute on function public.admin_mark_customers_seen() to authenticated;
