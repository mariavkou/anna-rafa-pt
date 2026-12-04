export const adminTimestamp = value => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Zurich',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value)) : 'Not recorded';
export const newestFirst = (a,b) => (Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0);
export function sessionRequestedAt(pkg,slotId,booking) {
  return pkg.preferred_slot_requested_at?.[slotId] || (pkg.preferred_slot_ids?.includes(slotId)?null:booking?.created_at) || null;
}
export function updatePreferredRequestDates(pkg,ids,now=new Date().toISOString()) {
  return Object.fromEntries(ids.flatMap(id=>pkg.preferred_slot_requested_at?.[id]?[[id,pkg.preferred_slot_requested_at[id]]]:(pkg.preferred_slot_ids||[]).includes(id)?[]:[[id,now]]));
}
