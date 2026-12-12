-- Anna can save a customer without creating an Auth account or a booking.
create function public.admin_add_customer(p_name text,p_email text default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_email text:=nullif(lower(trim(p_email)),'');
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 if length(trim(coalesce(p_name,''))) not between 1 and 150 then raise exception 'Enter the customer name.'; end if;
 if v_email is not null and (length(v_email)>254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'Enter a valid email address.'; end if;
 insert into public.guest_customers(name,email,accepted_at) values(trim(p_name),v_email,now()) returning id into v_id;
 return v_id;
end $$;
revoke execute on function public.admin_add_customer(text,text) from public,anon;
grant execute on function public.admin_add_customer(text,text) to authenticated;
