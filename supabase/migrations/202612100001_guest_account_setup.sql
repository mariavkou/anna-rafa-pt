-- Transfer guest requests only after the customer proves ownership of the email.
-- The browser never gets to choose the destination account or email address.
create function public.claim_guest_packages() returns integer
language plpgsql security definer set search_path='' as $$
declare v_email text; v_request public.guest_package_requests; v_count integer:=0;
begin
 if not public.booking_session_active() then raise exception 'Please sign in first.'; end if;
 select lower(trim(email)) into v_email from auth.users
 where id=auth.uid() and email_confirmed_at is not null;
 if v_email is null then return 0; end if;
 perform pg_advisory_xact_lock(734912);
 for v_request in select * from public.guest_package_requests
  where lower(trim(email))=v_email and archived_at is null and status in ('pending','active')
  order by created_at,id for update
 loop
  -- Preserve IDs, timestamps, balances and statuses while transferring ownership.
  insert into public.customer_packages(id,customer_id,product_id,status,remaining,expires_at,created_at)
  select v_request.id,auth.uid(),v_request.product_id,v_request.status,
   coalesce(v_request.remaining,p.sessions),v_request.expires_at,v_request.created_at
  from public.products p where p.id=v_request.product_id;
  update public.session_request_holds set package_id=v_request.id,guest_request_id=null
  where guest_request_id=v_request.id;
  -- Account credits are already copied as a balance. Moving the bookings must
  -- not deduct them again; guest credit refunds only touch the soon-removed row.
  update public.bookings set customer_id=auth.uid(),guest_customer_id=null,
   package_id=v_request.id,guest_package_request_id=null,
   credit_used=case when status in ('pending','confirmed') then true else credit_used end
  where guest_package_request_id=v_request.id;
  -- Rebuild account holds under the same lock and transaction, then restore
  -- the original request timestamps overwritten by the standard date trigger.
  update public.customer_packages set preferred_slot_ids=v_request.preferred_slot_ids where id=v_request.id;
  update public.customer_packages set preferred_slot_requested_at=v_request.preferred_slot_requested_at where id=v_request.id;
  update public.profiles set accepted_at=coalesce(accepted_at,v_request.accepted_at) where id=auth.uid();
  delete from public.guest_package_requests where id=v_request.id;
  if v_request.guest_customer_id is not null then
   delete from public.guest_customers g where g.id=v_request.guest_customer_id
    and not exists(select 1 from public.bookings b where b.guest_customer_id=g.id)
    and not exists(select 1 from public.guest_package_requests r where r.guest_customer_id=g.id);
  end if;
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke execute on function public.claim_guest_packages() from public,anon;
grant execute on function public.claim_guest_packages() to authenticated;
