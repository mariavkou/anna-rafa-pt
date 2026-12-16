-- One-off repair for the cancelled session, 20 December 2026, 12:15–13:30 Zurich.
-- Restores the default 12:00–13:00 and 13:00–14:00 boxes. Keeps customer,
-- package, credit and cancelled booking records. Run in Supabase SQL Editor.
begin;
select pg_advisory_xact_lock(734912);

do $$
declare
 v_start timestamptz:='2026-12-20 12:00 Europe/Zurich';
 v_middle timestamptz:='2026-12-20 13:00 Europe/Zurich';
 v_end timestamptz:='2026-12-20 14:00 Europe/Zurich';
 v_target uuid; v_ids uuid[]; v_second uuid:=gen_random_uuid();
 v_first_kind text; v_second_kind text; v_first_open boolean; v_second_open boolean;
 v_history jsonb; v_entry jsonb;
begin
 select id into v_target from public.calendar_slots
 where starts_at='2026-12-20 12:15 Europe/Zurich'::timestamptz
 and ends_at='2026-12-20 13:30 Europe/Zurich'::timestamptz for update;
 if v_target is null then
  raise exception 'The 20 December 12:15–13:30 slot was not found. Nothing has been changed.';
 end if;
 if not exists(select 1 from public.bookings where slot_id=v_target and status='cancelled') then
  raise exception 'This slot has no cancelled booking. Nothing has been changed.';
 end if;
 perform 1 from public.calendar_slots where starts_at<v_end and ends_at>v_start order by starts_at for update;
 select array_agg(id) into v_ids from public.calendar_slots where starts_at<v_end and ends_at>v_start;
 if exists(select 1 from public.calendar_slots where id=any(v_ids) and (starts_at<v_start or ends_at>v_end))
  or exists(select 1 from public.bookings where slot_id=any(v_ids) and status in ('pending','confirmed'))
  or exists(select 1 from public.session_request_holds where slot_id=any(v_ids)) then
  raise exception 'Another session or requested date uses the repair area, or a slot extends outside it. Nothing has been changed.';
 end if;
 if exists(select 1 from public.session_time_layouts where not(slot_id=any(v_ids)) and generated_ids&&v_ids) then
  raise exception 'This area belongs to another resized session. Nothing has been changed.';
 end if;
 -- Prefer the surrounding availability's format over the stretched session.
 select kind into v_first_kind from public.calendar_slots where id=any(v_ids) and starts_at<v_middle and ends_at>v_start order by (id=v_target),starts_at limit 1;
 select kind into v_second_kind from public.calendar_slots where id=any(v_ids) and starts_at<v_end and ends_at>v_middle order by (id=v_target),starts_at limit 1;
 select bool_and(is_open) into v_first_open from public.calendar_slots where id=any(v_ids) and starts_at<v_middle and ends_at>v_start;
 select bool_and(is_open) into v_second_open from public.calendar_slots where id=any(v_ids) and starts_at<v_end and ends_at>v_middle;
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'start',s.starts_at)),'[]') into v_history
  from public.bookings b join public.calendar_slots s on s.id=b.slot_id where b.slot_id=any(v_ids);
 delete from public.session_time_layouts where slot_id=any(v_ids);
 -- All affected bookings are cancelled; these reference updates use no credits.
 update public.bookings set slot_id=v_target where slot_id=any(v_ids) and slot_id<>v_target;
 delete from public.calendar_slots where id=any(v_ids) and id<>v_target;
 update public.calendar_slots set starts_at=v_start,ends_at=v_middle,kind=v_first_kind,
  capacity=case when v_first_kind='group' then 6 else 1 end,is_open=v_first_open where id=v_target;
 insert into public.calendar_slots(id,starts_at,ends_at,kind,capacity,is_open)
 values(v_second,v_middle,v_end,v_second_kind,case when v_second_kind='group' then 6 else 1 end,v_second_open);
 for v_entry in select * from jsonb_array_elements(v_history) loop
  update public.bookings set slot_id=case when (v_entry->>'start')::timestamptz<v_middle then v_target else v_second end
   where id=(v_entry->>'id')::uuid;
 end loop;
end $$;
commit;

select starts_at at time zone 'Europe/Zurich' as starts_at_zurich,
 ends_at at time zone 'Europe/Zurich' as ends_at_zurich,kind,is_open
from public.calendar_slots
where starts_at>='2026-12-20 12:00 Europe/Zurich'::timestamptz
 and ends_at<='2026-12-20 14:00 Europe/Zurich'::timestamptz
order by starts_at;
