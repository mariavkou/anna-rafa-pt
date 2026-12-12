import { holdsSlot } from './model.js';

export function packageSummary(pkg, bookings, slots, now = Date.now()) {
  const byId = new Map(slots.map(slot => [slot.id, slot]));
  const dates = bookings.filter(booking => booking.package_id === pkg.id)
    .map(booking => ({ ...booking, slot: byId.get(booking.slot_id) }))
    .sort((a, b) => (Date.parse(a.slot?.starts_at) || 0) - (Date.parse(b.slot?.starts_at) || 0));
  const upcoming = dates.filter(booking => holdsSlot(booking.status) && Date.parse(booking.slot?.starts_at) > now);
  const expired = Boolean(pkg.expires_at && Date.parse(pkg.expires_at) <= now);
  const pending = pkg.status === 'pending'&&!pkg.requests_cancelled_at;
  const current = !pending && (upcoming.length > 0 || (pkg.status === 'active' && !expired && pkg.remaining > 0));
  return { dates, upcoming, expired, pending, current,
    label: pkg.status==='rejected'?'Rejected':pkg.requests_cancelled_at?'Request cancelled':pending ? 'Awaiting activation' : expired ? 'Expired' : pkg.remaining === 0 ? (upcoming.length ? 'Fully scheduled' : 'Used up') : 'Active',
    available: pkg.status === 'active' && !expired ? pkg.remaining : 0 };
}
