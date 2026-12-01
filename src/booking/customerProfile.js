import { holdsSlot, availableCredits, compatible } from './model.js';

export function customerPackageProgress(pkg, bookings, slots, now = Date.now()) {
  const byId = new Map(slots.map(s => [s.id, s]));
  const own = bookings.filter(b => b.package_id === pkg.id);
  const completed = own.filter(b => b.status === 'confirmed' && Date.parse(byId.get(b.slot_id)?.ends_at) <= now).length;
  const scheduled = own.filter(b => holdsSlot(b.status) && Date.parse(byId.get(b.slot_id)?.ends_at) > now).length;
  const expired = Boolean(pkg.expires_at && Date.parse(pkg.expires_at) <= now);
  return { completed, scheduled, unscheduled: pkg.remaining, remaining: scheduled + pkg.remaining, expired };
}

export function customerSlotState(slot, bookings, customerId, now = Date.now()) {
  if (bookings.some(b => b.customer_id === customerId && b.slot_id === slot.id && holdsSlot(b.status))) return 'own';
  const reserved = Number(slot.reserved ?? bookings.filter(b => b.slot_id === slot.id && holdsSlot(b.status)).length);
  return slot.is_open && Date.parse(slot.starts_at) > now && reserved < slot.capacity ? 'available' : 'unavailable';
}

export function packageForSlot(slot, packages, products, preferredId, now = Date.now()) {
  return [...packages].sort((a,b) => Number(b.id === preferredId) - Number(a.id === preferredId)).find(pkg => {
    const product = products.find(p => p.id === pkg.product_id);
    return product && availableCredits(pkg, now) && compatible(product, slot) && (!pkg.expires_at || Date.parse(slot.starts_at) < Date.parse(pkg.expires_at));
  });
}
