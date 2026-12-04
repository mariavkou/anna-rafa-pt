-- Submitted requests hold capacity before package activation. Draft selections
-- do not hold places. Existing conflicting requests remain for admin review.
create table public.session_request_holds (
 id uuid primary key default gen_random_uuid(),
 slot_id uuid not null references public.calendar_slots(id) on delete cascade,
 package_id uuid references public.customer_packages(id) on delete cascade,
 guest_request_id uuid references public.guest_package_requests(id) on delete cascade,
 check((package_id is not null)<>(guest_request_id is not null))
);
create unique index account_request_slot_hold on public.session_request_holds(package_id,slot_id) where package_id is not null;
create unique index guest_request_slot_hold on public.session_request_holds(guest_request_id,slot_id) where guest_request_id is not null;
alter table public.session_request_holds enable row level security;
revoke all on public.session_request_holds from public,anon,authenticated;

create function public.slot_reserved_count(p_slot uuid,p_exclude_booking uuid default null) returns bigint
language sql stable security definer set search_path='' as $$
 select (select count(*) from public.bookings where slot_id=p_slot and status in ('pending','confirmed') and id is distinct from p_exclude_booking)
 +(select count(*) from public.session_request_holds where slot_id=p_slot);
$$;

create function public.sync_requested_slot_holds() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_slot uuid; v_capacity integer; v_account boolean:=TG_TABLE_NAME='customer_packages'; v_keep boolean;
begin
 perform pg_advisory_xact_lock(734912);
 if v_account then
  delete from public.session_request_holds where package_id=NEW.id;
  v_keep:=NEW.status='pending' and NEW.requests_cancelled_at is null and not exists(select 1 from public.profiles where id=NEW.customer_id and archived_at is not null);
 else
  delete from public.session_request_holds where guest_request_id=NEW.id;
  v_keep:=NEW.status='pending' and NEW.archived_at is null;
 end if;
 if not v_keep then return NEW; end if;
 for v_slot in select distinct id from unnest(NEW.preferred_slot_ids) id order by id loop
  select capacity into strict v_capacity from public.calendar_slots where id=v_slot for update;
  if public.slot_reserved_count(v_slot)>=v_capacity then raise exception 'One of your selected dates is unavailable. Choose another time.'; end if;
  insert into public.session_request_holds(slot_id,package_id,guest_request_id) values(v_slot,case when v_account then NEW.id end,case when not v_account then NEW.id end);
 end loop;
 return NEW;
end $$;
create trigger customer_pending_date_holds after insert or update of preferred_slot_ids,status,requests_cancelled_at on public.customer_packages for each row execute function public.sync_requested_slot_holds();
create trigger guest_pending_date_holds after insert or update of preferred_slot_ids,status,archived_at on public.guest_package_requests for each row execute function public.sync_requested_slot_holds();

-- Retain all existing requests, including legacy conflicts, so no customer data
-- disappears. Over-capacity slots remain unavailable until requests are resolved.
insert into public.session_request_holds(slot_id,package_id)
 select distinct s.id,p.id from public.customer_packages p cross join lateral unnest(p.preferred_slot_ids) requested(id) join public.calendar_slots s on s.id=requested.id
 where p.status='pending' and p.requests_cancelled_at is null and s.starts_at>now() and not exists(select 1 from public.profiles c where c.id=p.customer_id and c.archived_at is not null);
insert into public.session_request_holds(slot_id,guest_request_id)
 select distinct s.id,p.id from public.guest_package_requests p cross join lateral unnest(p.preferred_slot_ids) requested(id) join public.calendar_slots s on s.id=requested.id
 where p.status='pending' and p.archived_at is null and s.starts_at>now();

-- Cover every booking write, including customer booking, admin entry and moves.
create function public.check_booking_request_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_slot public.calendar_slots; v_limit integer;
begin
 if NEW.status not in ('pending','confirmed') then return NEW; end if;
 if TG_OP='UPDATE' and OLD.status in ('pending','confirmed') and OLD.slot_id=NEW.slot_id then return NEW; end if;
 perform pg_advisory_xact_lock(734912);
 select * into strict v_slot from public.calendar_slots where id=NEW.slot_id for update;
 v_limit:=v_slot.capacity;
 -- Anna may add the second Duo participant, but not take another request's hold.
 if public.booking_admin() and v_slot.kind='personal' and not exists(select 1 from public.session_request_holds where slot_id=NEW.slot_id) then v_limit:=2; end if;
 if public.slot_reserved_count(NEW.slot_id,NEW.id)>=v_limit then raise exception 'This time is unavailable. Choose another slot.'; end if;
 return NEW;
end $$;
create trigger booking_request_capacity before insert or update of slot_id,status on public.bookings for each row execute function public.check_booking_request_capacity();

create or replace function public.calendar_slots() returns table(id uuid,starts_at timestamptz,ends_at timestamptz,kind text,capacity integer,is_open boolean,reserved bigint)
language sql stable security definer set search_path='' as $$
 select s.id,s.starts_at,s.ends_at,s.kind,s.capacity,s.is_open,public.slot_reserved_count(s.id)
 from public.calendar_slots s where s.starts_at>now()-interval '1 day'
 or exists(select 1 from public.bookings own where own.slot_id=s.id and own.customer_id=auth.uid())
 order by s.starts_at;
$$;
create or replace function public.admin_calendar_slots() returns table(id uuid,starts_at timestamptz,ends_at timestamptz,kind text,capacity integer,is_open boolean,reserved bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.booking_admin() then raise exception 'Admin access required.'; end if;
 return query select s.id,s.starts_at,s.ends_at,s.kind,s.capacity,s.is_open,public.slot_reserved_count(s.id) from public.calendar_slots s order by s.starts_at;
end $$;
revoke execute on function public.sync_requested_slot_holds(),public.check_booking_request_capacity() from public,anon,authenticated;
