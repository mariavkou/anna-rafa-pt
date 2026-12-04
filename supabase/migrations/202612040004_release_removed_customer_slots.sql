-- Directory removal cancels future bookings and pending date proposals.
-- Slot definitions, past bookings, contact details and package history remain.
alter table public.customer_packages add column requests_cancelled_at timestamptz;
create or replace function public.admin_remove_customer(p_type text,p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_guest uuid; v_booking uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 if p_type='account' then
  update public.profiles set archived_at=coalesce(archived_at,now()) where id=p_id and role='customer';
  if not found then raise exception 'Customer not found.'; end if;
  update public.customer_packages set requests_cancelled_at=coalesce(requests_cancelled_at,now()) where customer_id=p_id and status='pending';
 elsif p_type='guest' then
  v_guest:=p_id;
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
 if p_type<>'account' then
  update public.guest_package_requests set status='cancelled' where status='pending' and ((p_type='request' and id=p_id) or guest_customer_id=v_guest);
 end if;
 for v_booking in select b.id from public.bookings b join public.calendar_slots s on s.id=b.slot_id where b.status in ('pending','confirmed') and s.starts_at>now() and ((p_type='account' and b.customer_id=p_id) or (p_type<>'account' and b.guest_customer_id=v_guest)) loop
  perform public.cancel_booking(v_booking);
 end loop;
end $$;
revoke execute on function public.admin_remove_customer(text,uuid) from public,anon;
grant execute on function public.admin_remove_customer(text,uuid) to authenticated;

-- Release future reservations for customers already removed from the directory.
update public.customer_packages set requests_cancelled_at=coalesce(requests_cancelled_at,now()) where status='pending' and customer_id in(select id from public.profiles where archived_at is not null);
update public.guest_package_requests set status='cancelled' where status='pending' and (archived_at is not null or guest_customer_id in(select id from public.guest_customers where archived_at is not null));
-- Account credits are restored once; guest credits are restored by the existing trigger.
with candidates as materialized (
 select b.id,b.package_id,b.credit_used from public.bookings b join public.calendar_slots s on s.id=b.slot_id
 where s.starts_at>now() and b.status in ('pending','confirmed') and
 (exists(select 1 from public.profiles p where p.id=b.customer_id and p.archived_at is not null) or exists(select 1 from public.guest_customers g where g.id=b.guest_customer_id and g.archived_at is not null))
), removed as (
 update public.bookings b set status='cancelled',credit_used=false from candidates c where b.id=c.id returning c.package_id,c.credit_used
), refunds as(select package_id,count(*)::int as credits from removed where package_id is not null and credit_used group by package_id)
update public.customer_packages p set remaining=p.remaining+refunds.credits from refunds where p.id=refunds.package_id;
