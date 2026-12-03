import { compatible, holdsSlot } from './model.js';

export function validatePreferredDates(product, ids, slots, bookings, customerId, now = Date.now()) {
  if (!product) throw new Error('Choose a package first.');
  if (ids.length > product.sessions) throw new Error('Choose no more dates than the package includes.');
  if (new Set(ids).size !== ids.length) throw new Error('Choose each date only once.');
  for (const id of ids) {
    const slot = slots.find(s => s.id === id);
    if (!slot || !slot.is_open || Date.parse(slot.starts_at) <= now || !compatible(product, slot)) throw new Error('Choose an available future date for this package.');
    const held = bookings.filter(b => b.slot_id === id && holdsSlot(b.status));
    if (Number(slot.reserved ?? held.length) >= slot.capacity) throw new Error('One of your preferred dates is fully booked.');
    if (held.some(b => b.customer_id === customerId)) throw new Error('You already have a booking on a selected date.');
  }
}

export function validateGuestContact(name,email) {
  if(!name?.trim()||name.trim().length>150)throw new Error('Enter your full name.');
  if(!email||email.trim().length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))throw new Error('Enter a valid email address.');
  return {name:name.trim(),email:email.trim().toLowerCase()};
}
