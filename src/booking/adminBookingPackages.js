export function adminBookingPackages(data,customerValue,slot,booking={},now=Date.now()) {
  const account=customerValue.startsWith('account:')?customerValue.slice(8):null;
  const guest=customerValue.startsWith('guest:')?customerValue.slice(6):null;
  return [
    ...(data.packages||[]).filter(p=>account&&p.customer_id===account).map(p=>({...p,value:`account:${p.id}`,isGuest:false})),
    ...(data.guest_package_requests||[]).filter(p=>guest&&p.guest_customer_id===guest).map(p=>({...p,value:`guest:${p.id}`,isGuest:true})),
  ].filter(p=>{
    const product=data.products.find(item=>item.id===p.product_id);
    const current=p.isGuest?booking.guest_package_request_id===p.id:booking.package_id===p.id;
    return product&&p.status==='active'&&!p.archived_at&&!p.requests_cancelled_at&&(p.remaining>0||current)
      &&(!p.expires_at||Date.parse(p.expires_at)>Math.max(now,Date.parse(slot?.starts_at)||now))
      &&(!slot||(product.kind==='group')===(slot.kind==='group'));
  });
}
