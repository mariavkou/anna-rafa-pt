-- Remove authentication while preserving customer/profile IDs for history.
alter table public.profiles drop constraint profiles_id_fkey;
alter table public.profiles add column auth_user_id uuid unique references auth.users(id) on delete set null;
update public.profiles set auth_user_id=id;
create or replace function public.create_booking_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,auth_user_id,name,email,created_at) values(new.id,new.id,coalesce(new.raw_user_meta_data->>'name',''),new.email,coalesce((to_jsonb(new)->>'created_at')::timestamptz,now()));
 return new;
end $$;

create function public.booking_session_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and auth_user_id=auth.uid() and archived_at is null);
$$;
create or replace function public.booking_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and auth_user_id=auth.uid() and archived_at is null and role='admin');
$$;
-- A removed user's old JWT must not read private data or call customer mutations.
create policy active_profile_session on public.profiles as restrictive for select to authenticated using(public.booking_session_active());
create policy active_package_session on public.customer_packages as restrictive for select to authenticated using(public.booking_session_active());
create policy active_booking_session on public.bookings as restrictive for select to authenticated using(public.booking_session_active());
do $$ declare v_function record; v_definition text; begin
 for v_function in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('request_package','request_package_with_dates','reserve_slot','reserve_dates','cancel_booking','customer_reschedule_booking') loop
  v_definition:=pg_get_functiondef(v_function.oid);
  if position('if auth.uid() is null then' in v_definition)=0 then raise exception 'Customer function is missing its expected authentication guard.'; end if;
  execute replace(v_definition,'if auth.uid() is null then','if not public.booking_session_active() then');
 end loop;
end $$;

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
 if p_type='account' then delete from auth.users where id=p_id; end if;
end $$;
revoke execute on function public.admin_remove_customer(text,uuid) from public,anon;
grant execute on function public.admin_remove_customer(text,uuid) to authenticated;


-- Apply the same login removal to customers previously deleted from the directory.
-- Profiles, packages and booking history remain; Auth removes its user/session data.
delete from auth.users u using public.profiles p where p.auth_user_id=u.id and p.archived_at is not null and p.role='customer';
