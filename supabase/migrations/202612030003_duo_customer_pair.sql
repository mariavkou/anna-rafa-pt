-- Save both named Duo participants atomically. The package belongs to the
-- first customer and one package session covers both participants.
create function public.admin_save_duo_booking(p_slot uuid,p_first jsonb,p_second jsonb,p_status text,p_package uuid) returns uuid[]
language plpgsql security definer set search_path='' as $$
declare v_first uuid; v_second uuid;
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 perform pg_advisory_xact_lock(734912);
 v_first:=public.admin_save_booking(null,p_slot,nullif(p_first->>'customer_id','')::uuid,nullif(p_first->>'guest_customer_id','')::uuid,coalesce(p_first->>'name',''),p_first->>'email','duo',p_status,p_package);
 v_second:=public.admin_save_booking(null,p_slot,nullif(p_second->>'customer_id','')::uuid,nullif(p_second->>'guest_customer_id','')::uuid,coalesce(p_second->>'name',''),p_second->>'email','duo',p_status,null);
 return array[v_first,v_second];
end $$;
revoke execute on function public.admin_save_duo_booking(uuid,jsonb,jsonb,text,uuid) from public,anon;
grant execute on function public.admin_save_duo_booking(uuid,jsonb,jsonb,text,uuid) to authenticated;
