-- Recover real account creation dates where available, without inventing dates
-- for historical profiles or preferred-session requests.
alter table public.profiles add column created_at timestamptz;
do $$ begin
 if exists(select 1 from information_schema.columns where table_schema='auth' and table_name='users' and column_name='created_at') then
  execute 'update public.profiles p set created_at=u.created_at from auth.users u where p.id=u.id';
 end if;
end $$;
alter table public.profiles alter column created_at set default now();
create or replace function public.create_booking_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,name,email,created_at) values(new.id,coalesce(new.raw_user_meta_data->>'name',''),new.email,coalesce((to_jsonb(new)->>'created_at')::timestamptz,now()));
 return new;
end $$;

alter table public.customer_packages add column preferred_slot_requested_at jsonb not null default '{}';
alter table public.guest_package_requests add column preferred_slot_requested_at jsonb not null default '{}';
create function public.track_preferred_request_dates() returns trigger language plpgsql set search_path='' as $$
declare v_id uuid; v_dates jsonb:='{}'; v_old jsonb:='{}'; v_existing uuid[]:='{}';
begin
 if TG_OP='UPDATE' then v_old:=OLD.preferred_slot_requested_at;v_existing:=OLD.preferred_slot_ids; end if;
 foreach v_id in array NEW.preferred_slot_ids loop
  if v_old ? v_id::text then v_dates:=v_dates||jsonb_build_object(v_id::text,v_old->v_id::text);
  elsif not(v_id=any(v_existing)) then v_dates:=v_dates||jsonb_build_object(v_id::text,now());
  end if;
 end loop;
 NEW.preferred_slot_requested_at:=v_dates;
 return NEW;
end $$;
create trigger customer_preferred_request_dates before insert or update of preferred_slot_ids on public.customer_packages for each row execute function public.track_preferred_request_dates();
create trigger guest_preferred_request_dates before insert or update of preferred_slot_ids on public.guest_package_requests for each row execute function public.track_preferred_request_dates();
