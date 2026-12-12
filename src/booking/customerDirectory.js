import { newestFirst } from './adminDates.js';

export function customerDirectory(data) {
  const requests=data.guest_package_requests||[];
  const packageOwners=new Set((data.packages||[]).map(pkg=>pkg.customer_id));
  return [
    ...(data.profiles||[]).filter(p=>!p.archived_at&&(p.role!=='admin'||packageOwners.has(p.id)))
      .map(p=>({...p,key:`account:${p.id}`,accountType:'Registered account'})),
    ...(data.guest_customers||[]).filter(p=>!p.archived_at&&!requests.some(r=>r.guest_customer_id===p.id&&r.archived_at))
      .map(p=>{const request=requests.find(r=>r.guest_customer_id===p.id);return {...p,key:request?`request:${request.id}`:`guest:${p.id}`,guest:true,accountType:request||p.origin==='guest'?'Guest mode account':'Manually added account',requestId:request?.id,accepted_at:p.accepted_at||request?.accepted_at};}),
    ...requests.filter(p=>!p.guest_customer_id&&!p.archived_at)
      .map(p=>({id:p.id,name:p.name,email:p.email,key:`request:${p.id}`,guest:true,accountType:'Guest mode account',requestId:p.id,accepted_at:p.accepted_at,created_at:p.created_at})),
  ].sort(newestFirst);
}

export function bookingCustomerOptions(data) {
  return customerDirectory(data).map(customer=>({...customer,
    value:customer.guest?(data.guest_customers||[]).some(g=>g.id===customer.id)?`guest:${customer.id}`:`request:${customer.requestId}`:`account:${customer.id}`,
  }));
}
