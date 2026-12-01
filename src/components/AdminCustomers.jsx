import { useState } from 'react';
import { FORMATS, productLabel } from '../booking/model';
import { packageSummary } from '../booking/customerSummary';

const date = value => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : 'Not recorded';
const dateTime = value => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));

export default function AdminCustomers({ data }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const now = Date.now();
  const customers = [...data.profiles.filter(p => p.role !== 'admin').map(p => ({ ...p, key: `account:${p.id}` })),
    ...data.guest_customers.map(p => ({ ...p, key: `guest:${p.id}`, guest: true }))]
    .sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''));
  const filtered = customers.filter(c => `${c.name} ${c.email || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const customer = filtered.find(c => c.key === selected) || filtered[0];
  const packages = customer && !customer.guest ? data.packages.filter(p => p.customer_id === customer.id)
    .map(p => ({ ...p, summary: packageSummary(p, data.bookings, data.slots, now) }))
    .sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0)) : [];
  const current = packages.filter(p => p.summary.current), pending = packages.filter(p => p.summary.pending), past = packages.filter(p => !p.summary.current && !p.summary.pending);
  const usable = data.packages.filter(p => p.status === 'active' && p.remaining > 0 && (!p.expires_at || Date.parse(p.expires_at) > now));
  const expiring = usable.filter(p => p.expires_at && Date.parse(p.expires_at) <= now + 14 * 86400000);
  function packageCard(pkg) {
    const product = data.products.find(p => p.id === pkg.product_id);
    return <article className="customer-package" key={pkg.id}>
      <div className="calendar-toolbar"><h4>{product ? `${FORMATS.find(f => f.id === product.kind)?.label} · ${productLabel(product)}` : 'Package'}</h4><span className="booking-status">{pkg.summary.label}</span></div>
      <p className="foot">Requested {date(pkg.created_at)} · {pkg.expires_at ? `Expires ${date(pkg.expires_at)}` : 'No expiry set'}</p>
      <div className="package-totals"><span><strong>{pkg.summary.upcoming.length}</strong> selected upcoming dates</span><span><strong>{pkg.summary.available}</strong> sessions left to book</span><span><strong>{pkg.remaining}</strong> unused credits{pkg.summary.expired ? ' (expired)' : pkg.summary.pending ? ' (not active)' : ''}</span></div>
      <details><summary>Session dates and history ({pkg.summary.dates.length})</summary><BookingDates bookings={pkg.summary.dates}/></details>
    </article>;
  }
  const manual = customer ? data.bookings.filter(b => !b.package_id && (customer.guest ? b.guest_customer_id === customer.id : b.customer_id === customer.id))
    .map(b => ({ ...b, slot: data.slots.find(s => s.id === b.slot_id) })).sort((a, b) => (Date.parse(a.slot?.starts_at) || 0) - (Date.parse(b.slot?.starts_at) || 0)) : [];
  return <>
    <div className="admin-stats"><span><strong>{customers.length}</strong> Customers</span><span><strong>{expiring.length}</strong> Packages expiring in 14 days</span><span><strong>{usable.filter(p => p.remaining <= 2).length}</strong> Packages with 1–2 credits left to book</span></div>
    <section className="panel"><div className="calendar-toolbar"><div><h2>Customers</h2><p className="foot">Package history and session dates · All times are in Switzerland.</p></div><label>Search customers<input type="search" placeholder="Name or email" value={search} onChange={e => setSearch(e.target.value)}/></label></div>
      {filtered.length === 0 ? <p className="status-note">{customers.length ? 'No customers match your search.' : 'No customers yet. Registered accounts and saved customer names will appear here.'}</p> : <div className="customer-workspace">
        <div className="customer-list" aria-label="Customers">{filtered.map(c => <button type="button" key={c.key} className={`customer-choice ${customer.key === c.key ? 'selected' : ''}`} aria-pressed={customer.key === c.key} onClick={() => setSelected(c.key)}><strong>{c.name || c.email || 'Customer'}</strong><small>{c.email || 'No email saved'}</small><small>{c.guest ? 'Manually added' : 'Registered account'}</small></button>)}</div>
        <div className="customer-detail"><h2>{customer.name || customer.email || 'Customer'}</h2>{customer.email && <p>{customer.email}</p>}
          {customer.guest && <p className="status-note">This customer has manual bookings. Packages are currently linked to registered accounts.</p>}
          <h3>Current packages ({current.length})</h3>{current.length ? current.map(packageCard) : <p className="foot">No current packages.</p>}
          <p className="foot">Selected dates already reserve credits. Sessions left to book are additional dates the customer can choose.</p>
          {pending.length > 0 && <><h3>Pending packages ({pending.length})</h3>{pending.map(packageCard)}</>}
          <h3>Past packages ({past.length})</h3>{past.length ? past.map(packageCard) : <p className="foot">No past packages.</p>}
          {manual.length > 0 && <><h3>Bookings without a package</h3><BookingDates bookings={manual}/></>}
        </div>
      </div>}
    </section>
  </>;
}

function BookingDates({ bookings }) {
  return bookings.length ? <ul className="customer-dates">{bookings.map(b => <li key={b.id}><span>{b.slot ? dateTime(b.slot.starts_at) : 'Date unavailable'}</span><span className={`booking-status ${b.status}`}>{b.status === 'pending' ? 'Awaiting confirmation' : b.status === 'confirmed' && Date.parse(b.slot?.ends_at) <= Date.now() ? 'Past · confirmed' : b.status}{b.status === 'cancelled' && b.credit_used ? ' · credit used' : ''}</span></li>)}</ul> : <p className="foot">No dates selected yet.</p>;
}
