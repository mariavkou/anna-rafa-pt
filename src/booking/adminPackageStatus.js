import { holdsSlot } from './model.js';

export function adminPackageStatus(pkg,data,now=Date.now()) {
  const customer=pkg.isGuest?(data.guest_customers||[]).find(c=>c.id===pkg.guest_customer_id):(data.profiles||[]).find(c=>c.id===pkg.customer_id);
  if(pkg.archived_at||customer?.archived_at||pkg.requests_cancelled_at||pkg.status==='cancelled')return 'inactive';
  if(pkg.status==='pending')return 'pending';
  if(pkg.status!=='active'||pkg.expires_at&&Date.parse(pkg.expires_at)<=now)return 'inactive';
  const slots=new Map((data.slots||[]).map(s=>[s.id,s]));
  const upcoming=(data.bookings||[]).some(b=>(pkg.isGuest?b.guest_package_request_id===pkg.id:b.package_id===pkg.id)&&holdsSlot(b.status)&&Date.parse(slots.get(b.slot_id)?.ends_at)>now);
  return pkg.remaining>0||upcoming?'active':'inactive';
}

export function adminPackageMatchesTab(pkg,data,tab,now=Date.now()) {
  if(tab==='all')return true;
  const status=adminPackageStatus(pkg,data,now);
  if(tab==='pending')return status==='pending'||status==='active'&&(data.bookings||[]).some(b=>b.status==='pending'&&(pkg.isGuest?b.guest_package_request_id===pkg.id:b.package_id===pkg.id));
  return status===tab;
}
