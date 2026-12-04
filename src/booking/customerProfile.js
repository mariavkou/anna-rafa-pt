import { holdsSlot, availableCredits, compatible, PRODUCTS } from './model.js';

export function customerPackageProgress(pkg, bookings, slots, now = Date.now()) {
  const byId = new Map(slots.map(s => [s.id, s]));
  const own = bookings.filter(b => b.package_id === pkg.id);
  const completed = own.filter(b => b.status === 'confirmed' && Date.parse(byId.get(b.slot_id)?.ends_at) <= now).length;
  const booked = own.filter(b => holdsSlot(b.status) && Date.parse(byId.get(b.slot_id)?.ends_at) > now).length;
  const proposals=pkg.status==='pending'?[...new Set(pkg.preferred_slot_ids||[])].filter(id=>!own.some(b=>b.slot_id===id&&holdsSlot(b.status))):[];
  const scheduled=booked+proposals.length;
  const unscheduled=Math.max(0,pkg.remaining-proposals.length);
  const expired = Boolean(pkg.expires_at && Date.parse(pkg.expires_at) <= now);
  return { completed, scheduled, unscheduled, remaining: scheduled + unscheduled, expired };
}

export function customerSlotState(slot, bookings, customerId, now = Date.now()) {
  if (bookings.some(b => b.customer_id === customerId && b.slot_id === slot.id && holdsSlot(b.status))) return 'own';
  const reserved = Number(slot.reserved ?? bookings.filter(b => b.slot_id === slot.id && holdsSlot(b.status)).length);
  return slot.is_open && Date.parse(slot.starts_at) > now && reserved < slot.capacity ? 'available' : 'unavailable';
}

export function customerBookingSlotState(slot, bookings, customerId, product, now = Date.now(), selectedIds = []) {
  if (!product || !compatible(product, slot)) return 'unavailable';
  if(selectedIds.includes(slot.id))return 'available';
  if(new Set(selectedIds).size>=product.sessions)return 'unavailable';
  const state = customerSlotState(slot, bookings, customerId, now);
  return state === 'own' ? 'unavailable' : state;
}

export function packageForSlot(slot, packages, products, preferredId, now = Date.now()) {
  return [...packages].sort((a,b) => Number(b.id === preferredId) - Number(a.id === preferredId)).find(pkg => {
    const product = products.find(p => p.id === pkg.product_id);
    return product && availableCredits(pkg, now) && compatible(product, slot) && (!pkg.expires_at || Date.parse(slot.starts_at) < Date.parse(pkg.expires_at));
  });
}

export function pendingPackageForSlot(slotId, packages, customerId) {
  return packages.find(pkg => pkg.customer_id === customerId && pkg.status === 'pending' && !pkg.requests_cancelled_at && pkg.preferred_slot_ids?.includes(slotId));
}

export function pendingPackagesForSlot(slotId, packages) {
  return packages.filter(pkg => pkg.status === 'pending' && !pkg.requests_cancelled_at && pkg.preferred_slot_ids?.includes(slotId));
}

export function eligibleCustomerPackages(slot,packages,products,customerId,now=Date.now()) {
  return packages.filter(pkg=>{
    if(pkg.customer_id!==customerId)return false;
    const product=products.find(p=>p.id===pkg.product_id);
    if(!product||!compatible(product,slot))return false;
    if(pkg.expires_at&&(Date.parse(pkg.expires_at)<=now||Date.parse(slot.starts_at)>=Date.parse(pkg.expires_at)))return false;
    if(pkg.requests_cancelled_at)return false;
    if(pkg.status==='pending')return Math.min(pkg.remaining,product.sessions)>new Set(pkg.preferred_slot_ids||[]).size;
    return availableCredits(pkg,now);
  });
}

export function customerCalendarState(slot, bookings, packages, customerId, now=Date.now(),products=PRODUCTS) {
  if(pendingPackageForSlot(slot.id,packages,customerId)||bookings.some(b=>b.slot_id===slot.id&&b.customer_id===customerId&&holdsSlot(b.status)))return 'own';
  if(slot.placeholder||!slot.is_open||Date.parse(slot.starts_at)<=now)return 'unavailable';
  if(!eligibleCustomerPackages(slot,packages,products,customerId,now).length)return 'unavailable';
  const reserved=Number(slot.reserved??bookings.filter(b=>b.slot_id===slot.id&&holdsSlot(b.status)).length);
  return reserved>=slot.capacity?'unavailable':'available';
}

export function rescheduleCustomerDemo(state,bookingId,targetId,customerId='demo-customer',now=Date.now()) {
  const booking=state.bookings.find(b=>b.id===bookingId);
  if(!booking||booking.customer_id!==customerId)throw new Error('This booking belongs to another customer.');
  if(!holdsSlot(booking.status))throw new Error('This booking is no longer active.');
  if(booking.slot_id===targetId)return;
  const source=state.slots.find(s=>s.id===booking.slot_id),target=state.slots.find(s=>s.id===targetId);
  if(!source||Date.parse(source.starts_at)<now+86400000)throw new Error('Bookings can be changed at least 24 hours before the session. Contact Anna for help.');
  const pkg=state.packages.find(p=>p.id===booking.package_id),product=state.products.find(p=>p.id===pkg?.product_id);
  if(!pkg||pkg.status!=='active'||pkg.expires_at&&(Date.parse(pkg.expires_at)<=now||Date.parse(target?.starts_at)>=Date.parse(pkg.expires_at)))throw new Error('Choose a date within your active package validity.');
  if(!target||!target.is_open||Date.parse(target.starts_at)<=now||!compatible(product,target))throw new Error('Choose an available future date for the same training format.');
  if(state.bookings.filter(b=>b.slot_id===targetId&&holdsSlot(b.status)).length>=target.capacity)throw new Error('This time is fully booked.');
  if(state.bookings.some(b=>b.slot_id===targetId&&b.customer_id===customerId&&holdsSlot(b.status)))throw new Error('You already have a booking on this date.');
  booking.slot_id=targetId;booking.status='pending';
}
