import { FORMATS, productLabel, availableCredits } from '../booking/model';
import { customerPackageProgress } from '../booking/customerProfile';

export default function CustomerProfile({packages, products, bookings, slots, selectedId, onSelect, busy}) {
  const active = packages.filter(p => {const progress=customerPackageProgress(p,bookings,slots);return p.status==='active'&&!progress.expired&&(progress.unscheduled>0||progress.scheduled>0);});
  const expiry = value => new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Zurich',day:'numeric',month:'short',year:'numeric'}).format(new Date(value));
  return <section id="profile" className="panel customer-profile" aria-labelledby="my-profile">
    <div className="my-packages-heading"><h2 id="my-profile">My packages</h2>{active.some(p=>!p.expires_at||Date.parse(p.expires_at)>Date.now())&&<span className="profile-status active-badge">Active</span>}</div>
    {!active.length && <p className="status-note">You have no active packages. <a href="/booking">Book a new package</a> to reserve your next sessions.</p>}
    <div className="profile-packages">{active.map(pkg => {
      const product = products.find(p => p.id === pkg.product_id);
      const progress = customerPackageProgress(pkg, bookings, slots);
      return <article key={pkg.id} className={`profile-package ${selectedId===pkg.id?'selected':''}`}>
        <div className="profile-package-heading"><h3>{FORMATS.find(f => f.id===product?.kind)?.label || 'Training'}</h3><span className={`profile-status ${progress.expired?'':'active-badge'}`}>{progress.expired?'Expired':'Active'}</span></div>
        <p>{product ? productLabel(product) : 'Training package'}{pkg.expires_at ? ` · Valid until ${expiry(pkg.expires_at)}` : ''}</p>
        <div className="profile-progress"><span className="progress-completed"><strong>{progress.completed}</strong>Completed</span><span className="progress-booked"><strong>{progress.scheduled}</strong>Booked</span><span className="progress-to-book"><strong>{progress.unscheduled}</strong>To be booked</span></div>
        <p className="profile-remaining">{progress.unscheduled>0 ? `${progress.unscheduled} ${progress.unscheduled===1?'session still needs a date — reserve your spot':'sessions still need dates — reserve your spots'}${progress.expired?' · package expired':''}.` : progress.scheduled>0 ? 'All remaining sessions have dates booked.' : 'No sessions left in this package.'}</p>
        {progress.unscheduled>0 && <button type="button" className="btn primary" disabled={busy || !availableCredits(pkg)} onClick={()=>onSelect(pkg)}>Choose remaining dates</button>}
      </article>;
    })}</div>
    {packages.some(p=>p.status==='pending') && <p className="status-note">{packages.filter(p=>p.status==='pending').length} package request(s) awaiting Anna’s activation.</p>}
    <p className="foot">Completed counts confirmed sessions whose end time has passed. Booked includes upcoming confirmed sessions and pending requests. Cancelled sessions are excluded; late cancellations may use a credit.</p>
  </section>;
}
