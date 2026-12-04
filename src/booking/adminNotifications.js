// Stable IDs keep the same notification when activation turns a requested date
// into a pending booking. Counts remain until activation, confirmation or acceptance.
export function adminNotificationItems(data) {
  const packages=new Set(),sessions=new Set(),customers=new Set();
  const accountPackages=data.packages||[],guestPackages=data.guest_package_requests||[];
  for(const pkg of accountPackages){
    if(pkg.status!=='pending'||pkg.requests_cancelled_at)continue;
    packages.add(`package:${pkg.id}`);
    for(const id of pkg.preferred_slot_ids||[])sessions.add(`date:package:${pkg.id}:${id}`);
  }
  for(const pkg of guestPackages){
    if(!pkg.accepted_at&&!pkg.archived_at)customers.add(`guest-request:${pkg.id}`);
    if(pkg.status!=='pending'||pkg.requests_cancelled_at)continue;
    packages.add(`guest-package:${pkg.id}`);
    for(const id of pkg.preferred_slot_ids||[])sessions.add(`date:guest-package:${pkg.id}:${id}`);
  }
  for(const b of data.bookings||[]){
    if(b.status!=='pending')continue;
    const owner=b.package_id?`package:${b.package_id}`:b.guest_package_request_id?`guest-package:${b.guest_package_request_id}`:`booking:${b.id}`;
    sessions.add(`date:${owner}:${b.slot_id}`);
  }
  for(const customer of data.profiles||[])if(customer.role!=='admin'&&!customer.accepted_at&&!customer.archived_at)customers.add(`customer:${customer.id}`);
  const linkedGuests=new Set(guestPackages.map(p=>p.guest_customer_id).filter(Boolean));
  for(const guest of data.guest_customers||[])if(!linkedGuests.has(guest.id)&&!guest.accepted_at&&!guest.archived_at)customers.add(`guest:${guest.id}`);
  return {packages:[...packages],sessions:[...sessions],customers:[...customers]};
}

export function adminNotificationCounts(items) {
  return Object.fromEntries(Object.entries(items).map(([type,ids])=>[type,ids.length]));
}

export function customerHasPendingApproval(customer,data) {
  if(!customer.accepted_at)return true;
  const guestPackages=(data.guest_package_requests||[]).filter(p=>p.id===customer.requestId||p.guest_customer_id===customer.id);
  if(customer.guest?guestPackages.some(p=>p.status==='pending'):(data.packages||[]).some(p=>p.customer_id===customer.id&&p.status==='pending'))return true;
  return (data.bookings||[]).some(b=>b.status==='pending'&&(customer.guest?(b.guest_customer_id===customer.id||guestPackages.some(p=>p.id===b.guest_package_request_id)):b.customer_id===customer.id));
}
