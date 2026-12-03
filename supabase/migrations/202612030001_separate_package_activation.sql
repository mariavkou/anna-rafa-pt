-- Activate a requested package while leaving its dates pending individual review.
create function public.activate_package_for_review(p_package uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_pkg public.customer_packages; v_kind text; v_slot uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_pkg from public.customer_packages where id=p_package for update;
 if v_pkg.status<>'pending' then return; end if;
 select kind into strict v_kind from public.products where id=v_pkg.product_id;
 perform public.activate_package(p_package);
 foreach v_slot in array v_pkg.preferred_slot_ids loop
  perform public.admin_save_booking(null,v_slot,v_pkg.customer_id,null,'',null,v_kind,'pending',p_package);
 end loop;
end $$;
revoke execute on function public.activate_package_for_review(uuid) from public,anon;
grant execute on function public.activate_package_for_review(uuid) to authenticated;
