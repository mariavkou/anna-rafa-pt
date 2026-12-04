-- One-off test-data cleanup. Run in the Supabase SQL Editor.
-- Deletes ALL account/guest packages and their linked bookings/request holds.
-- Keeps customer/login records, calendar slots and bookings without a package.
begin;
select pg_advisory_xact_lock(734912);

delete from public.bookings
where package_id is not null or guest_package_request_id is not null;

delete from public.customer_packages;
delete from public.guest_package_requests;
-- Request holds are removed by their package foreign keys (ON DELETE CASCADE).
commit;

select
 (select count(*) from public.customer_packages) as account_packages_remaining,
 (select count(*) from public.guest_package_requests) as guest_packages_remaining,
 (select count(*) from public.session_request_holds) as request_holds_remaining;
