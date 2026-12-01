-- Keep anonymous availability recent; include historical dates only for the
-- signed-in customer's own bookings, without exposing other customer details.
create or replace function public.calendar_slots() returns table(id uuid,starts_at timestamptz,ends_at timestamptz,kind text,capacity integer,is_open boolean,reserved bigint)
language sql stable security definer set search_path='' as $$
 select s.id,s.starts_at,s.ends_at,s.kind,s.capacity,s.is_open,
 (select count(*) from public.bookings b where b.slot_id=s.id and b.status in ('pending','confirmed'))
 from public.calendar_slots s
 where s.starts_at>now()-interval '1 day'
 or exists(select 1 from public.bookings own where own.slot_id=s.id and own.customer_id=auth.uid())
 order by s.starts_at;
$$;
