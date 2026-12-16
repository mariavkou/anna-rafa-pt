import { dayKey } from './model.js';

export function resizeSessionDemo(state,id,starts_at,ends_at,now=Date.now()) {
  const original=state.slots.find(s=>s.id===id);
  if(!original)throw new Error('Session not found.');
  const start=Date.parse(starts_at),end=Date.parse(ends_at),oldStart=Date.parse(original.starts_at),oldEnd=Date.parse(original.ends_at);
  if(start===oldStart&&end===oldEnd)return;
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<=now||end-start<15*60000||dayKey(starts_at)!==dayKey(ends_at))throw new Error('Choose future start and end times on the same day, at least 15 minutes apart.');
  const overlaps=state.slots.filter(s=>s.id!==id&&Date.parse(s.starts_at)<end&&Date.parse(s.ends_at)>start);
  for(const slot of overlaps){
    if(!slot.is_open||original.kind==='personal'&&slot.kind==='group'||state.bookings.some(b=>b.slot_id===slot.id)
      ||[...state.packages,...(state.guest_package_requests||[])].some(p=>p.preferred_slot_ids?.includes(slot.id)))throw new Error('This time overlaps another session, requested date or unavailable slot. Choose another time.');
  }
  for(const booking of state.bookings.filter(b=>b.slot_id===id&&['pending','confirmed'].includes(b.status))){
    const pkg=state.packages.find(p=>p.id===booking.package_id)||(state.guest_package_requests||[]).find(p=>p.id===booking.guest_package_request_id);
    if(pkg?.expires_at&&Date.parse(pkg.expires_at)<=start)throw new Error('The new time falls outside a customer package validity.');
  }
  state.session_time_layouts ||= {};
  const layout=state.session_time_layouts[id] ||= {original_slots:[structuredClone(original)],generated_ids:[]};
  for(const slot of overlaps)if(!layout.generated_ids.includes(slot.id)&&!layout.original_slots.some(s=>s.id===slot.id))layout.original_slots.push(structuredClone(slot));
  const fragments=[];
  function fragment(slot,a,b){if(a<b)fragments.push({...slot,id:crypto.randomUUID(),starts_at:new Date(a).toISOString(),ends_at:new Date(b).toISOString()});}
  for(const slot of overlaps){fragment(slot,Date.parse(slot.starts_at),Math.min(start,Date.parse(slot.ends_at)));fragment(slot,Math.max(end,Date.parse(slot.starts_at)),Date.parse(slot.ends_at));}
  fragment(original,oldStart,Math.min(start,oldEnd));fragment(original,Math.max(end,oldStart),oldEnd);
  const removed=new Set(overlaps.map(s=>s.id));
  state.slots=state.slots.filter(s=>!removed.has(s.id));
  Object.assign(original,{starts_at,ends_at});state.slots.push(...fragments);layout.generated_ids.push(...fragments.map(s=>s.id));
}

export const sessionMinutes=value=>{
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Zurich',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
  return Number(parts.find(p=>p.type==='hour').value)*60+Number(parts.find(p=>p.type==='minute').value);
};
export function calendarTimeline(slots){
  return {start:Math.min(9*60,...slots.map(s=>sessionMinutes(s.starts_at))),end:Math.max(21*60,...slots.map(s=>sessionMinutes(s.ends_at)))};
}

export function restoreSessionLayoutsDemo(state){
  for(const [sourceId,layout] of Object.entries(state.session_time_layouts||{})){
    if(!state.session_time_layouts[sourceId])continue;
    const ids=new Set(state.slots.filter(s=>s.id===sourceId||layout.generated_ids.includes(s.id)||layout.original_slots.some(o=>Date.parse(s.starts_at)<Date.parse(o.ends_at)&&Date.parse(s.ends_at)>Date.parse(o.starts_at))).map(s=>s.id));
    if(state.bookings.some(b=>ids.has(b.slot_id)&&['pending','confirmed'].includes(b.status))
      ||[...state.packages,...(state.guest_package_requests||[])].some(p=>p.status==='pending'&&!p.requests_cancelled_at&&!p.archived_at&&p.preferred_slot_ids?.some(id=>ids.has(id))))continue;
    for(const booking of state.bookings.filter(b=>ids.has(b.slot_id))){
      const previous=state.slots.find(s=>s.id===booking.slot_id);
      booking.slot_id=(booking.slot_id===sourceId?layout.original_slots[0]:layout.original_slots.find(s=>Date.parse(s.starts_at)<=Date.parse(previous.starts_at)&&Date.parse(s.ends_at)>Date.parse(previous.starts_at)))?.id||sourceId;
    }
    state.slots=state.slots.filter(s=>!ids.has(s.id));state.slots.push(...structuredClone(layout.original_slots));
    for(const id of ids)delete state.session_time_layouts[id];
  }
}
