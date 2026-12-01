import { FORMATS, productLabel, availableCredits } from '../booking/model';
import { customerPackageProgress } from '../booking/customerProfile';

export default function CustomerProfile({name, packages, products, bookings, slots, selectedId, onSelect, busy}) {
  const active = packages.filter(p => p.status === 'active');
  const expiry = value => new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Zurich',day:'numeric',month:'short',year:'numeric'}).format(new Date(value));
  return <section id="profile" className="panel customer-profile" aria-labelledby="my-profile">
    <div className="profile-heading"><div><div className="eyebrow">My profile</div><h2 id="my-profile">Welcome{name ? `, ${name}` : ''}.</h2></div><span>{active.length} active {active.length===1?'package':'packages'}</span></div>
    <h3>My packages</h3>
    {!active.length && <p className="status-note">No active packages yet. Use “Book new package” to request activation from Anna.</p>}
    <div className="profile-packages">{active.map(pkg => {
      const product = products.find(p => p.id === pkg.product_id);
      const progress = customerPackageProgress(pkg, bookings, slots);
      return <article key={pkg.id} className={`profile-package ${selectedId===pkg.id?'selected':''}`}>
        <div className="profile-package-heading"><h3>{FORMATS.find(f => f.id===product?.kind)?.label || 'Training'}</h3><span className="profile-status">{progress.expired?'Expired':selectedId===pkg.id?'Selected for booking':'Active'}</span></div>
        <p>{product ? productLabel(product) : 'Training package'}{pkg.expires_at ? ` · Valid until ${expiry(pkg.expires_at)}` : ''}</p>
        <div className="profile-progress"><span><strong>{progress.completed}</strong>Completed</span><span><strong>{progress.remaining}</strong>Sessions left</span><span><strong>{progress.scheduled}</strong>Dates booked</span></div>
        <p className="profile-remaining">{progress.unscheduled>0 ? `${progress.unscheduled} ${progress.unscheduled===1?'session still needs a date':'sessions still need dates'}${progress.expired?' · package expired':''}.` : progress.scheduled>0 ? 'All remaining sessions have dates booked.' : 'No sessions left in this package.'}</p>
        {progress.unscheduled>0 && <button type="button" className="btn primary" disabled={busy || !availableCredits(pkg)} onClick={()=>onSelect(pkg)}>Choose remaining dates</button>}
      </article>;
    })}</div>
    {packages.some(p=>p.status==='pending') && <p className="status-note">{packages.filter(p=>p.status==='pending').length} package request(s) awaiting Anna’s activation.</p>}
    <p className="foot">Completed counts confirmed sessions whose end time has passed. Sessions left include booked dates and credits still to schedule. Cancelled sessions are excluded; late cancellations may use a credit.</p>
  </section>;
}
