import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { customerDirectory } from '../booking/customerDirectory';
import AdminModal from './AdminModal';
import { customerIsNew } from '../booking/adminNotifications';
import { FORMATS, productLabel } from '../booking/model';
import { adminTimestamp, sessionRequestedAt } from '../booking/adminDates';
import { packageSummary } from '../booking/customerSummary';

const date = value => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : 'Not recorded';
const dateTime = value => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));

export default function AdminCustomers({ data, busy, directoryVisit, onAddCustomer, onDeleteCustomer }) {
  const [adding,setAdding]=useState(false),[addError,setAddError]=useState('');
  const [deleteCustomer,setDeleteCustomer]=useState(null);
  const [deleteError,setDeleteError]=useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const now = Date.now();
  useEffect(()=>{setSearch('');setSelected('');},[directoryVisit]);
  const customers = customerDirectory(data);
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
      <div className="calendar-toolbar"><h4>{product ? `${FORMATS.find(f => f.id === product.kind)?.label} · ${productLabel(product)}` : 'Package'}</h4><span className={`booking-status ${pkg.status==='rejected'?'cancelled-package':pkg.status==='pending'?'pending':''}`}>{pkg.summary.label}</span></div>
      <p className="foot">Package requested {adminTimestamp(pkg.created_at)} · {pkg.expires_at ? `Expires ${date(pkg.expires_at)}` : 'No expiry set'}</p>
      <div className="package-totals"><span><strong>{pkg.summary.upcoming.length}</strong> selected upcoming dates</span><span><strong>{pkg.summary.available}</strong> sessions left to book</span><span><strong>{pkg.remaining}</strong> unused credits{pkg.summary.expired ? ' (expired)' : pkg.summary.pending ? ' (not active)' : ''}</span></div>
      <details open={pkg.guest}><summary>Session dates and history ({pkg.summary.dates.length})</summary><BookingDates bookings={pkg.summary.dates}/></details>
    </article>;
  }
  const manual = customer ? data.bookings.filter(b => !b.package_id && !b.guest_package_request_id && (customer.guest ? b.guest_customer_id === customer.id : b.customer_id === customer.id))
    .map(b => ({ ...b, slot: data.slots.find(s => s.id === b.slot_id) })).sort((a, b) => (Date.parse(a.slot?.starts_at) || 0) - (Date.parse(b.slot?.starts_at) || 0)) : [];
  return <>
    <div className="admin-stats"><span><strong>{customers.length}</strong> Customers</span><span><strong>{expiring.length}</strong> Packages expiring in 14 days</span><span><strong>{usable.filter(p => p.remaining <= 2).length}</strong> Packages with 1–2 credits left to book</span></div>
    <section className="panel"><div className="calendar-toolbar customer-directory-toolbar"><div><div className="customer-directory-heading"><h2>Customers</h2><button type="button" className="btn primary add-customer-button" disabled={busy} onClick={()=>{setAddError('');setAdding(true);}}><UserPlus size={17} aria-hidden="true"/><span>Add customer</span></button></div><p className="foot">Package history and session dates · All times are in Switzerland.</p></div><label className="customer-search">Search customers<input type="search" placeholder="Name or email" value={search} onChange={e => setSearch(e.target.value)}/></label></div>
      {filtered.length === 0 ? <p className="status-note">{customers.length ? 'No customers match your search.' : 'No customers yet. Registered accounts and saved customer names will appear here.'}</p> : <div className="customer-workspace">
        <div className="customer-list-panel"><p className="customer-mobile-section-label">Select a customer <span>{filtered.length}</span></p><div className="customer-list" aria-label="Customers">{filtered.map(c => <button type="button" key={c.key} className={`customer-choice ${customer.key === c.key ? 'selected' : ''}`} aria-pressed={customer.key === c.key} onClick={() => setSelected(c.key)}><span className="customer-choice-title"><strong>{c.name || c.email || 'Customer'}</strong>{customerIsNew(c,data)&&<span className="booking-status pending">New</span>}</span><small className="customer-email" title={c.email||undefined}>{c.email || 'No email saved'}</small><small className="customer-account-type">{c.accountType}</small><small>{c.guest ? 'Customer added' : 'Account created'}: {adminTimestamp(c.created_at)}</small></button>)}</div></div>
        <div className="customer-detail"><p className="customer-mobile-section-label">Selected customer</p><div className="customer-acceptance-heading"><h2>{customer.name || customer.email || 'Customer'}</h2><div className="customer-management-actions">{customerIsNew(customer,data)&&<span className="booking-status pending">New</span>}<button className="btn delete-customer" disabled={busy||customer.role==='admin'} title={customer.role==='admin'?'Admin accounts cannot be deleted here':undefined} onClick={()=>{setDeleteError('');setDeleteCustomer(customer);}}>Delete customer</button></div></div>{customer.email && <p>{customer.email}</p>}<p className="foot">{customer.guest?'Customer added':'Account created'}: {adminTimestamp(customer.created_at)}</p>
          <p className="status-note customer-account-type">{customer.accountType}</p>

          <h3>Current packages ({current.length})</h3>{current.length ? current.map(packageCard) : <p className="foot">No current packages.</p>}
          <p className="foot">Selected dates already reserve credits. Sessions left to book are additional dates the customer can choose.</p>
          {pending.length > 0 && <><h3>Pending packages ({pending.length})</h3>{pending.map(packageCard)}</>}
          <h3>Past packages ({past.length})</h3>{past.length ? past.map(packageCard) : <p className="foot">No past packages.</p>}
          {manual.length > 0 && <><h3>Bookings without a package</h3><BookingDates bookings={manual}/></>}
        </div>
      </div>}
    </section>
    <AdminModal open={adding} label="Add customer" busy={busy} showClose={false} onClose={()=>setAdding(false)}>
      <section className="panel"><h2>Add customer</h2><p>Save their details without creating an account. You can book their sessions manually from the calendar.</p>
        <form onSubmit={async event=>{event.preventDefault();setAddError('');const values=Object.fromEntries(new FormData(event.currentTarget));try{const id=await onAddCustomer(values.name,values.email);setSearch('');setSelected(`guest:${id}`);setAdding(false);}catch(e){setAddError(e.message);}}}>
          <label>Full name<input name="name" autoComplete="name" required maxLength={150} disabled={busy}/></label>
          <label>Email · optional<input name="email" type="email" autoComplete="email" maxLength={254} disabled={busy}/></label>
          {addError&&<p className="message warn" role="alert">{addError}</p>}
          <div className="row"><button type="submit" className="btn primary" disabled={busy}>{busy?'Saving…':'Add customer'}</button><button type="button" className="btn" disabled={busy} onClick={()=>setAdding(false)}>Cancel</button></div>
        </form>
      </section>
    </AdminModal>
    <AdminModal open={Boolean(deleteCustomer)} label="Delete customer" busy={busy} showClose={false} onClose={()=>setDeleteCustomer(null)}>
      {deleteCustomer&&<section className="panel"><h2>Delete customer?</h2><p>Remove <strong>{deleteCustomer.name||deleteCustomer.email||'this customer'}</strong> from the customer directory? Their upcoming bookings and pending date requests will be cancelled, freeing those places. Their login account will also be deleted. Contact details, past sessions and package history will be kept for Anna.</p>{deleteError&&<p role="alert" className="message warn">{deleteError}</p>}<div className="row"><button className="btn" disabled={busy} onClick={()=>setDeleteCustomer(null)}>Keep customer</button><button className="btn delete-customer" disabled={busy} onClick={async()=>{try{await onDeleteCustomer?.(deleteCustomer.guest?deleteCustomer.requestId?'request':'guest':'account',deleteCustomer.requestId||deleteCustomer.id);setDeleteCustomer(null);}catch(e){setDeleteError(e.message);}}}>Delete customer</button></div></section>}
    </AdminModal>
  </>;
}

function BookingDates({ bookings }) {
  return bookings.length ? <ul className="customer-dates">{bookings.map(b => <li key={b.id}><span>{b.slot ? dateTime(b.slot.starts_at) : 'Date unavailable'}<small className="session-requested-at">Session requested: {adminTimestamp(Object.hasOwn(b,'requested_at')?b.requested_at:b.created_at)}</small></span><span className={`booking-status ${b.status}`}>{b.status === 'pending' ? 'Awaiting confirmation' : b.status === 'confirmed' && Date.parse(b.slot?.ends_at) <= Date.now() ? 'Past · confirmed' : b.status}{b.status === 'cancelled' && b.credit_used ? ' · credit used' : ''}</span></li>)}</ul> : <p className="foot">No dates selected yet.</p>;
}
