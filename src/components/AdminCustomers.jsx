import { useState } from 'react';
import AdminModal from './AdminModal';
import { customerHasPendingApproval } from '../booking/adminNotifications';
import { FORMATS, productLabel } from '../booking/model';
import { adminTimestamp, newestFirst, sessionRequestedAt } from '../booking/adminDates';
import { packageSummary } from '../booking/customerSummary';

const date = value => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : 'Not recorded';
const dateTime = value => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));

export default function AdminCustomers({ data, busy, onActivateGuest, onConfirmDate, onAcceptCustomer, onDeleteCustomer }) {
  const [deleteCustomer,setDeleteCustomer]=useState(null);
  const [deleteError,setDeleteError]=useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const now = Date.now();
  const customers = [...data.profiles.filter(p => p.role !== 'admin'&&!p.archived_at).map(p => ({ ...p, key: `account:${p.id}` })),
    ...data.guest_customers.filter(p=>!p.archived_at&&!(data.guest_package_requests||[]).some(r=>r.guest_customer_id===p.id&&r.archived_at)).map(p => {const request=(data.guest_package_requests||[]).find(r=>r.guest_customer_id===p.id);return { ...p, key: request?`request:${request.id}`:`guest:${p.id}`, guest: true,requestId:request?.id,accepted_at:p.accepted_at||request?.accepted_at };}),
    ...(data.guest_package_requests||[]).filter(p=>!p.guest_customer_id&&!p.archived_at).map(p=>({id:p.id,name:p.name,email:p.email,key:`request:${p.id}`,guest:true,requestId:p.id,accepted_at:p.accepted_at,created_at:p.created_at}))]
    .sort(newestFirst);
  const filtered = customers.filter(c => `${c.name} ${c.email || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const customer = filtered.find(c => c.key === selected) || filtered[0];
  const guestPackages=customer?.guest?(data.guest_package_requests||[]).filter(p=>p.id===customer.requestId||p.guest_customer_id===customer.id).map(p=>({...p,guest:true,remaining:p.remaining??data.products.find(item=>item.id===p.product_id)?.sessions??0})):[];
  const packages = customer ? (customer.guest?guestPackages:data.packages.filter(p=>p.customer_id===customer.id))
    .map(p=>{
      const actual=data.bookings.filter(b=>p.guest?b.guest_package_request_id===p.id:b.package_id===p.id).map(b=>({...b,package_id:p.id,requested_at:sessionRequestedAt(p,b.slot_id,b)}));
      const proposed=p.status==='pending'?(p.preferred_slot_ids||[]).filter(id=>!actual.some(b=>b.slot_id===id)).map(id=>({id:`proposal-${p.id}-${id}`,package_id:p.id,slot_id:id,status:'pending',proposal:true,requested_at:sessionRequestedAt(p,id)})):[];
      return {...p,summary:packageSummary(p,[...actual,...proposed],data.slots,now)};
    }).sort((a,b)=>Date.parse(b.created_at||0)-Date.parse(a.created_at||0)) : [];
  const current = packages.filter(p => p.summary.current), pending = packages.filter(p => p.summary.pending), past = packages.filter(p => !p.summary.current && !p.summary.pending);
  const usable = data.packages.filter(p => p.status === 'active' && p.remaining > 0 && (!p.expires_at || Date.parse(p.expires_at) > now));
  const expiring = usable.filter(p => p.expires_at && Date.parse(p.expires_at) <= now + 14 * 86400000);
  function packageCard(pkg) {
    const product = data.products.find(p => p.id === pkg.product_id);
    return <article className="customer-package" key={pkg.id}>
      <div className="calendar-toolbar"><h4>{product ? `${FORMATS.find(f => f.id === product.kind)?.label} · ${productLabel(product)}` : 'Package'}</h4><span className={`booking-status ${pkg.status==='pending'?'pending':''}`}>{pkg.summary.label}</span>{pkg.guest&&pkg.status==='pending'&&<button className="btn" disabled={busy} onClick={()=>onActivateGuest?.(pkg.id)}>Activate package</button>}</div>
      <p className="foot">Package requested {adminTimestamp(pkg.created_at)} · {pkg.expires_at ? `Expires ${date(pkg.expires_at)}` : 'No expiry set'}</p>
      <div className="package-totals"><span><strong>{pkg.summary.upcoming.length}</strong> selected upcoming dates</span><span><strong>{pkg.summary.available}</strong> sessions left to book</span><span><strong>{pkg.remaining}</strong> unused credits{pkg.summary.expired ? ' (expired)' : pkg.summary.pending ? ' (not active)' : ''}</span></div>
      <details open={pkg.guest}><summary>Session dates and history ({pkg.summary.dates.length})</summary><BookingDates bookings={pkg.summary.dates} busy={busy} onConfirmDate={onConfirmDate}/></details>
    </article>;
  }
  const manual = customer ? data.bookings.filter(b => !b.package_id && !b.guest_package_request_id && (customer.guest ? b.guest_customer_id === customer.id : b.customer_id === customer.id))
    .map(b => ({ ...b, slot: data.slots.find(s => s.id === b.slot_id) })).sort((a, b) => (Date.parse(a.slot?.starts_at) || 0) - (Date.parse(b.slot?.starts_at) || 0)) : [];
  return <>
    <div className="admin-stats"><span><strong>{customers.length}</strong> Customers</span><span><strong>{expiring.length}</strong> Packages expiring in 14 days</span><span><strong>{usable.filter(p => p.remaining <= 2).length}</strong> Packages with 1–2 credits left to book</span></div>
    <section className="panel"><div className="calendar-toolbar customer-directory-toolbar"><div><h2>Customers</h2><p className="foot">Package history and session dates · All times are in Switzerland.</p></div><label className="customer-search">Search customers<input type="search" placeholder="Name or email" value={search} onChange={e => setSearch(e.target.value)}/></label></div>
      {filtered.length === 0 ? <p className="status-note">{customers.length ? 'No customers match your search.' : 'No customers yet. Registered accounts and saved customer names will appear here.'}</p> : <div className="customer-workspace">
        <div className="customer-list-panel"><div className="customer-list" aria-label="Customers">{filtered.map(c => <button type="button" key={c.key} className={`customer-choice ${customer.key === c.key ? 'selected' : ''}`} aria-pressed={customer.key === c.key} onClick={() => setSelected(c.key)}><span className="customer-choice-title"><strong>{c.name || c.email || 'Customer'}</strong>{customerHasPendingApproval(c,data)&&<span className="booking-status pending">Pending</span>}</span><small>{c.email || 'No email saved'}</small><small>{c.guest ? 'Customer added' : 'Account created'}: {adminTimestamp(c.created_at)}</small></button>)}</div></div>
        <div className="customer-detail"><div className="customer-acceptance-heading"><h2>{customer.name || customer.email || 'Customer'}</h2><div className="customer-management-actions">{customerHasPendingApproval(customer,data)&&<span className="booking-status pending">Pending</span>}{customer.accepted_at?<span className="booking-status">Accepted</span>:<button className="btn accept-customer" disabled={busy} onClick={()=>onAcceptCustomer?.(customer.guest?customer.requestId?'request':'guest':'account',customer.requestId||customer.id)}>Accept customer</button>}<button className="btn delete-customer" disabled={busy} onClick={()=>{setDeleteError('');setDeleteCustomer(customer);}}>Delete customer</button></div></div>{customer.email && <p>{customer.email}</p>}<p className="foot">{customer.guest?'Customer added':'Account created'}: {adminTimestamp(customer.created_at)}{customer.accepted_at&&<><br/>Accepted: {adminTimestamp(customer.accepted_at)}</>}</p>
          {customer.guest && <p className="status-note">Guest customer · No login account required.</p>}
          <h3>Current packages ({current.length})</h3>{current.length ? current.map(packageCard) : <p className="foot">No current packages.</p>}
          <p className="foot">Selected dates already reserve credits. Sessions left to book are additional dates the customer can choose.</p>
          {pending.length > 0 && <><h3>Pending packages ({pending.length})</h3>{pending.map(packageCard)}</>}
          <h3>Past packages ({past.length})</h3>{past.length ? past.map(packageCard) : <p className="foot">No past packages.</p>}
          {manual.length > 0 && <><h3>Bookings without a package</h3><BookingDates bookings={manual}/></>}
        </div>
      </div>}
    </section>
    <AdminModal open={Boolean(deleteCustomer)} label="Delete customer" busy={busy} showClose={false} onClose={()=>setDeleteCustomer(null)}>
      {deleteCustomer&&<section className="panel"><h2>Delete customer?</h2><p>Remove <strong>{deleteCustomer.name||deleteCustomer.email||'this customer'}</strong> from the customer directory? Their upcoming bookings and pending date requests will be cancelled, freeing those places. Their login account will also be deleted. Contact details, past sessions and package history will be kept for Anna.</p>{deleteError&&<p role="alert" className="message warn">{deleteError}</p>}<div className="row"><button className="btn" disabled={busy} onClick={()=>setDeleteCustomer(null)}>Keep customer</button><button className="btn delete-customer" disabled={busy} onClick={async()=>{try{await onDeleteCustomer?.(deleteCustomer.guest?deleteCustomer.requestId?'request':'guest':'account',deleteCustomer.requestId||deleteCustomer.id);setDeleteCustomer(null);}catch(e){setDeleteError(e.message);}}}>Delete customer</button></div></section>}
    </AdminModal>
  </>;
}

function BookingDates({ bookings, busy, onConfirmDate }) {
  return bookings.length ? <ul className="customer-dates">{bookings.map(b => <li key={b.id}><span>{b.slot ? dateTime(b.slot.starts_at) : 'Date unavailable'}<small className="session-requested-at">Session requested: {adminTimestamp(Object.hasOwn(b,'requested_at')?b.requested_at:b.created_at)}</small></span><span className={`booking-status ${b.status}`}>{b.status === 'pending' ? 'Awaiting confirmation' : b.status === 'confirmed' && Date.parse(b.slot?.ends_at) <= Date.now() ? 'Past · confirmed' : b.status}{b.status === 'cancelled' && b.credit_used ? ' · credit used' : ''}</span>{onConfirmDate&&b.status==='pending'&&<button className="btn" disabled={busy||b.proposal} title={b.proposal?'Activate the package first':undefined} onClick={()=>onConfirmDate(b.id)}>Confirm date</button>}</li>)}</ul> : <p className="foot">No dates selected yet.</p>;
}
