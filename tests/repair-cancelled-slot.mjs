import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
const runtime=process.env.BOOKING_PGLITE_DIR;
const {PGlite}=await import(runtime?`${runtime}/dist/index.js`:'@electric-sql/pglite');
const {btree_gist}=await import(runtime?`${runtime}/dist/contrib/btree_gist.js`:'@electric-sql/pglite/contrib/btree_gist');
const db=new PGlite({extensions:{btree_gist}});
try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to anon,authenticated;`);
 for(const file of (await readdir(new URL('../supabase/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 const at=time=>`2026-12-20 ${time} Europe/Zurich`;
 for(const [start,end] of [['12:00','12:15'],['12:15','13:30'],['13:30','14:00'],['14:00','15:00']])await db.query("insert into public.calendar_slots(starts_at,ends_at,kind,capacity,is_open) values($1::timestamptz,$2::timestamptz,'personal',1,true)",[at(start),at(end)]);
 const source=(await db.query('select id from public.calendar_slots where starts_at=$1::timestamptz',[at('12:15')])).rows[0].id;
 const fragment=(await db.query('select id from public.calendar_slots where starts_at=$1::timestamptz',[at('13:30')])).rows[0].id;
 const guest=(await db.query("insert into public.guest_customers(name) values('Repair customer') returning id")).rows[0].id;
 await db.query("insert into public.bookings(slot_id,guest_customer_id,format,status,credit_used) values($1,$2,'person','cancelled',false)",[source,guest]);
 const blocker=(await db.query("insert into public.bookings(slot_id,guest_customer_id,format,status,credit_used) values($1,$2,'person','confirmed',false) returning id",[fragment,guest])).rows[0].id;
 const repair=await readFile(new URL('../supabase/repairs/restore_cancelled_20261220_1215.sql',import.meta.url),'utf8');
 await assert.rejects(()=>db.exec(repair),/Another session/);await db.exec('rollback');
 assert.equal((await db.query('select * from public.calendar_slots')).rows.length,4);
 await db.query("update public.bookings set status='cancelled' where id=$1",[blocker]);
 const bookingsBefore=(await db.query('select id,credit_used,status from public.bookings order by id')).rows;
 await db.exec(repair);
 const repaired=(await db.query("select to_char(starts_at at time zone 'Europe/Zurich','HH24:MI') as start,to_char(ends_at at time zone 'Europe/Zurich','HH24:MI') as end from public.calendar_slots order by starts_at")).rows;
 assert.deepEqual(repaired,[{start:'12:00',end:'13:00'},{start:'13:00',end:'14:00'},{start:'14:00',end:'15:00'}]);
 assert.deepEqual((await db.query('select id,credit_used,status from public.bookings order by id')).rows,bookingsBefore);
 assert.equal((await db.query('select * from public.guest_customers where id=$1',[guest])).rows.length,1);
 await assert.rejects(()=>db.exec(repair),/was not found/);await db.exec('rollback');
 console.log('Targeted repair passed: exact Zurich date/time, conflict rollback, restored hourly boxes, cancelled history and customer preservation, safe repeat guard.');
}finally{await db.close();}
