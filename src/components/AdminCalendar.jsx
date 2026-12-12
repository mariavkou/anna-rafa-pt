import { useEffect, useState } from 'react';
import AdminModal from './AdminModal';
import Navbar from './Navbar';
import { bookingCustomerOptions } from '../booking/customerDirectory';
import { adminPackageStatus, adminPackageMatchesTab } from '../booking/adminPackageStatus';
import { adminTimestamp, newestFirst, sessionRequestedAt } from '../booking/adminDates';
import { pendingPackagesForSlot } from '../booking/customerProfile';
import AdminCustomers from './AdminCustomers';
import { adminNotificationItems, adminNotificationCounts } from '../booking/adminNotifications';
import * as api from '../booking/api';
import { FORMATS, productLabel, money, dayKey, prettyDate, timeLabel, monday, addDays, holdsSlot, adminCustomerLimit, adminWeekCells } from '../booking/model';
import './BookingCalendar.css';
import '../booking/calendar.css';
import '../booking/admin.css';

const EMPTY={products:[],slots:[],packages:[],bookings:[],profiles:[],guest_customers:[],guest_package_requests:[]};

export default function AdminCalendar(){
  const [user,setUser]=useState(api.currentUser()),[preview,setPreview]=useState(false);
  const [data,setData]=useState(EMPTY),[authorized,setAuthorized]=useState(false),[loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [tab,setTab]=useState(()=>['calendar','packages','customers'].includes(window.location.hash.slice(1))?window.location.hash.slice(1):'calendar');
  const [packageTab,setPackageTab]=useState('all');
  const [directoryVisit,setDirectoryVisit]=useState(0);
  const [bookingCustomer,setBookingCustomer]=useState(null);
  const [rejectTarget,setRejectTarget]=useState(null),[deletePackageTarget,setDeletePackageTarget]=useState(null);
  const [week,setWeek]=useState(monday()),[details,setDetails]=useState('');
  const [editing,setEditing]=useState(null),[slotEdit,setSlotEdit]=useState(null),[action,setAction]=useState(null);
  const notificationItems=adminNotificationItems(data);
  const notificationCounts=adminNotificationCounts(notificationItems);
  const allPackages=[...data.packages.map(p=>({...p,isGuest:false})),...(data.guest_package_requests||[]).map(p=>({...p,isGuest:true}))].sort(newestFirst);
  const visiblePackages=allPackages.filter(p=>adminPackageMatchesTab(p,data,packageTab));
  const product=id=>data.products.find(p=>p.id===id);
  const slot=id=>data.slots.find(s=>s.id===id);
  const name=b=>b.guest_customer_id?data.guest_customers.find(c=>c.id===b.guest_customer_id)?.name||'Customer':data.profiles.find(p=>p.id===b.customer_id)?.name||data.profiles.find(p=>p.id===b.customer_id)?.email||'Customer';
  const format=b=>b.format||product(data.packages.find(p=>p.id===b.package_id)?.product_id)?.kind||'person';
  const roster=id=>data.bookings.filter(b=>b.slot_id===id&&holdsSlot(b.status));
  const count=s=>roster(s.id).length;
  const requests=id=>pendingPackagesForSlot(id,data.packages);
  const guestRequests=id=>(data.guest_package_requests||[]).filter(p=>p.status==='pending'&&p.preferred_slot_ids?.includes(id));
  async function refresh(){await api.ensureAdminWeek(week);const next=await api.adminSnapshot();setData(next);setAuthorized(true);return next;}
  async function run(fn){setBusy(true);setError('');setMessage('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}}
  useEffect(()=>{
    if(api.isLive?!user:!preview){setAuthorized(false);return;}
    let alive=true;
    setLoading(true);
    const load=async(prepare=false)=>{
      try{
        let next=await api.adminSnapshot();
        if(prepare){try{if(tab==='customers')await api.markCustomersSeen();await api.ensureAdminWeek(week);next=await api.adminSnapshot();}catch(e){if(alive)setError(e.message);}}
        if(alive){setData(next);setAuthorized(true);}
      }catch(e){if(alive){setError(e.message);setAuthorized(false);setData(EMPTY);}}
      finally{if(alive)setLoading(false);}
    };
    load(true);const timer=setInterval(load,15000);window.addEventListener('focus',load);
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',load);};
  },[user?.id,preview,week]);
  const days=Array.from({length:7},(_,i)=>addDays(week,i));
  function actions(b){return <div className="row admin-row-actions">
    {holdsSlot(b.status)&&<button className="btn" disabled={busy} onClick={()=>setEditing({...b,format:format(b)})}>Edit booking</button>}
    {holdsSlot(b.status)&&<button className="btn" disabled={busy} onClick={()=>setAction({kind:'cancel',booking:b})}>Cancel booking</button>}
  </div>;}
  function closeModal(){setDetails('');setSlotEdit(null);setEditing(null);setAction(null);}
  function closePrevious(){
    setError('');
    if(action){setAction(null);return;}
    if(editing){setEditing(null);return;}
    closeModal();
  }
  const selectedSlot=slot(details);
  const calendarCells=adminWeekCells(data.slots,week);
  function navigate(value){
    closeModal();if(value==='packages')setPackageTab('all');
    if(value==='customers')setDirectoryVisit(visit=>visit+1);
    setTab(value);window.history.replaceState(null,'',`#${value}`);
    if(authorized)run(async()=>{if(value==='customers')await api.markCustomersSeen();const latest=await api.adminSnapshot();setData(latest);});
  }
  function signOut(){run(async()=>{try{if(api.isLive)await api.signOut();}finally{closeModal();setAuthorized(false);setData(EMPTY);setUser(null);setPreview(false);setTab('calendar');if(api.isLive)window.location.replace('/');}});}
  return <>
    <Navbar adminNavigation={{authorized,tab,busy,counts:notificationCounts,onSelect:navigate,onSignOut:signOut}}/>
    <main className="booking-page admin-page"><div className="booking-inner"><div className="booking-calendar calendar-app admin-app">
    <div className="admin-topbar"><h1 className="eyebrow admin-heading">Administration</h1></div>
    {!api.isLive&&<div className="mode-note">LOCAL PREVIEW · Real password protection requires connecting Supabase. This preview uses only this browser’s sample data.</div>}
    {error&&<div className="message warn" role="alert">{error}</div>}
    {message&&<p className="status-note" role="status">{message}</p>}
    {!api.isLive&&!preview&&<section className="panel admin-login"><h2>Admin sign-in</h2><p>Connect Supabase to enable Anna’s email and password sign-in. Until then, try the workspace with local sample data.</p><fieldset disabled className="preview-login-fields"><label>Email<input type="email" autoComplete="off" placeholder="Anna’s account email"/></label><label>Password<input type="password" autoComplete="off" placeholder="Supabase connection required"/></label><button className="btn primary" disabled>Sign in</button></fieldset><button className="btn" onClick={()=>setPreview(true)}>Open local admin preview</button></section>}
    {api.isLive&&!authorized&&!loading&&<section className="panel admin-login"><h2>Admin sign-in</h2><p>Use Anna’s email and password. Only an account with the admin role can open this workspace.</p><form onSubmit={e=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));run(async()=>{await api.authenticate(v.email,v.password,false);setUser(api.currentUser());await refresh();});}}><label>Email<input name="email" type="email" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label><button className="btn primary" disabled={busy}>Sign in</button></form></section>}
    {loading&&!authorized&&<p role="status">Checking admin access…</p>}
    {authorized&&<>
      <div id="admin-panel-calendar" role="region" aria-label="Calendar" hidden={tab!=='calendar'}>
      <div className="admin-stats admin-notification-stats"><span className="stat-packages"><strong>{notificationCounts.packages}</strong> New package requests to activate</span><span className="stat-sessions"><strong>{notificationCounts.sessions}</strong> New session requests to confirm</span><span className="stat-customers"><strong>{notificationCounts.customers}</strong> New customers</span></div>
      <section className="panel"><div className="calendar-toolbar"><div><h2>Weekly calendar</h2><p className="foot">09:00–20:00 start times · Switzerland local time · Green = available, amber = partially booked group, orange = pending, red = fully booked, grey = not available or past. Open a slot for customer names.</p></div></div>
        <p className="foot">Group classes: Monday 12:00 &amp; 18:00 · Wednesday 12:00 · Friday 12:00 &amp; 17:00. Each group slot has six places.</p>
        <div className="calendar-legend admin-calendar-legend" aria-label="Calendar colours"><span><i className="legend-available"/>Green · Available</span><span><i className="legend-partial"/>Amber · Group places available</span><span><i className="legend-pending"/>Orange · Pending</span><span><i className="legend-booked"/>Red · Booked</span><span><i className="legend-unavailable"/>Gray · Unavailable / past</span></div>
        <div className="calendar-toolbar"><button className="btn" onClick={()=>setWeek(addDays(week,-7))}>Previous week</button><strong>{prettyDate(`${week}T12:00Z`)} – {prettyDate(`${addDays(week,6)}T12:00Z`)}</strong><button className="btn" onClick={()=>setWeek(addDays(week,7))}>Next week</button></div>
        <div className="calendar-scroll"><div className="date-grid">{days.map(day=><div className="calendar-day" key={day}><h3>{prettyDate(`${day}T12:00Z`)}</h3>{calendarCells.filter(s=>dayKey(s.starts_at)===day).map(s=>{
          const people=roster(s.id),proposals=[...requests(s.id),...guestRequests(s.id)];
          const hover=[...people.map(b=>`${name(b)} · ${b.status}`),...proposals.map(p=>`${p.name||name({customer_id:p.customer_id})} · Package awaiting activation`)].join('\n')||'No customers in this slot';
          const past=Date.parse(s.starts_at)<=Date.now();
          const personalBooked=s.kind!=='group'&&people.length>0;
          const hasPending=proposals.length>0||people.some(b=>b.status==='pending');
          const state=hasPending?'pending-slot':personalBooked&&!past&&s.is_open?'booked-slot':past||!s.is_open?'closed':people.some(b=>b.status==='pending')?'pending-slot':count(s)>=adminCustomerLimit(s)?'booked-slot':s.kind==='group'&&count(s)>0?'partial-slot':'available-slot';
          return <button key={s.id} className={`date-slot ${state} ${details===s.id?'selected':''}`} disabled={busy||s.placeholder} title={s.placeholder?s.past?'Past hour':'Availability not published yet':hover} aria-label={`${prettyDate(s.starts_at)} ${timeLabel(s.starts_at)}, ${s.kind}, ${count(s)} of ${adminCustomerLimit(s)}. ${hover}`} onClick={()=>{setDetails(s.id);setSlotEdit(s);setEditing(null);setAction(null);setError('');}}><strong>{timeLabel(s.starts_at)}</strong><small>{s.kind==='group'?'Group':'Personal / Duo'} · {count(s)}/{adminCustomerLimit(s)}</small><small>{hasPending?'Pending':personalBooked&&!past&&s.is_open?'Booked':past?'Past':s.placeholder?'Not published':!s.is_open?'Not available':count(s)>=adminCustomerLimit(s)?people.some(b=>b.status==='pending')?'Pending requests':'Fully booked':people.some(b=>b.status==='pending')?'Pending requests':'Available'}</small></button>;
        })}</div>)}</div></div>
      </section>
      <AdminModal open={!rejectTarget&&Boolean(selectedSlot||slotEdit||editing||action)} label={action?'Confirm booking change':editing?'Edit customer booking':selectedSlot?(selectedSlot.kind==='group'?'Online group':'Personal / Duo'):'Edit availability'} busy={busy} onClose={closePrevious}>
        {error&&<div className="message warn" role="alert">{error}</div>}
      {selectedSlot&&!editing&&!action&&<section className="panel slot-details" aria-labelledby="slot-details-heading">
        <h2 id="slot-details-heading">{selectedSlot.kind==='group'?'Online group':'Personal / Duo'}</h2>
        <p className="foot">{count(selectedSlot)}/{adminCustomerLimit(selectedSlot)} places held · {selectedSlot.is_open?'Open':'Not available'}</p>
        {roster(details).map(b=>{const pkg=data.packages.find(p=>p.id===b.package_id)||(data.guest_package_requests||[]).find(p=>p.id===b.guest_package_request_id),p=product(pkg?.product_id);return <div className="slot-customer" key={b.id}>
          <strong>{name(b)}</strong>
          <div className="slot-status-row"><span>{p?`${FORMATS.find(f=>f.id===p.kind)?.label} · ${productLabel(p)}`:'Manual booking'}</span>{pkg&&<span className="booking-status">Package active</span>}</div>
          <div className="slot-status-row"><span>{prettyDate(selectedSlot.starts_at)} · {timeLabel(selectedSlot.starts_at)}</span><span className={`booking-status ${b.status==='pending'?'pending':''}`}>{b.status==='pending'?'Waiting for date confirmation':'Date confirmed'}</span>{b.status==='pending'&&<button className="btn primary" disabled={busy} onClick={()=>run(async()=>{await api.adminConfirmBooking(b.id);await refresh();setMessage('Date confirmed.');})}>Confirm date</button>}{actions(b)}</div>
        </div>;})}
        {requests(details).map(p=><div className="slot-customer" key={`request-${p.id}`}>
          <strong>{name({customer_id:p.customer_id})}</strong>
          <div className="slot-status-row"><span>{FORMATS.find(f=>f.id===product(p.product_id)?.kind)?.label} · {product(p.product_id)?productLabel(product(p.product_id)):'Package'}</span><span className="booking-status pending">Waiting for package activation</span><button className="btn primary" disabled={busy} onClick={()=>run(async()=>{await api.activatePackageForReview(p.id);await refresh();setMessage('Package activated. Available future dates await confirmation. Past or closed dates were skipped and their credits remain available.');})}>Activate package</button><button className="btn reject-package" disabled={busy} onClick={()=>setRejectTarget({...p,isGuest:Boolean(p.isGuest||p.request_token)})}>Reject package</button></div>
          <div className="slot-status-row"><span>{prettyDate(selectedSlot.starts_at)} · {timeLabel(selectedSlot.starts_at)}</span><span className="booking-status pending">Waiting for date confirmation</span><button className="btn primary" disabled title="Activate the package first">Confirm date</button></div>
          <p className="foot">Activate the package first, then confirm each requested date.</p>
        </div>)}
        {guestRequests(details).map(p=><div className="slot-customer" key={`guest-request-${p.id}`}><strong>{p.name}</strong><div className="slot-status-row"><span>{product(p.product_id)?`${FORMATS.find(f=>f.id===product(p.product_id).kind)?.label} · ${productLabel(product(p.product_id))}`:'Guest package request'}</span><span className="booking-status pending">Guest · Awaiting activation</span><button className="btn" disabled={busy} onClick={()=>run(async()=>{await api.activateGuestPackage(p.id);await refresh();setMessage('Guest package activated. Available future dates await confirmation. Past or closed dates were skipped and their credits remain available.');})}>Activate package</button><button className="btn reject-package" disabled={busy} onClick={()=>setRejectTarget({...p,isGuest:Boolean(p.isGuest||p.request_token)})}>Reject package</button></div><div className="slot-status-row"><span>{prettyDate(selectedSlot.starts_at)} · {timeLabel(selectedSlot.starts_at)}</span><span className="booking-status pending">Awaiting date confirmation</span><button className="btn" disabled title="Activate the package first">Confirm date</button></div></div>)}
        {roster(details).length===0&&requests(details).length===0&&guestRequests(details).length===0&&<p className="status-note">No customers booked in this slot.</p>}
        <div className="row"><button type="button" className="btn primary" disabled={busy||count(selectedSlot)>=adminCustomerLimit(selectedSlot)||!selectedSlot.is_open||Date.parse(selectedSlot.starts_at)<=Date.now()} onClick={()=>setEditing({customer_id:bookingCustomer&&!bookingCustomer.guest?bookingCustomer.id:null,guest_customer_id:bookingCustomer?.guest?bookingCustomer.id:null,slot_id:details,format:selectedSlot.kind==='group'?'group':roster(details).some(b=>format(b)==='duo')?'duo':'person',status:'confirmed'})}>Add customer</button>{!slotEdit&&<button className="btn" disabled={busy} onClick={()=>setSlotEdit(selectedSlot)}>Edit availability</button>}</div>
      </section>}
      {slotEdit&&!editing&&!action&&<AdminSlotForm key={slotEdit.id||'new'} slot={slot(slotEdit.id)||slotEdit} busy={busy} onSave={values=>run(async()=>{await api.saveSlot(values);await refresh();setMessage('Availability saved.');})}/>}
      {editing&&!action&&<AdminBookingForm key={editing.id||`new-${editing.slot_id||''}`} booking={editing} data={data} busy={busy} count={count} onClose={()=>setEditing(null)} onSave={values=>run(async()=>{await api.adminSaveBooking(values);await refresh();setEditing(null);setBookingCustomer(null);setMessage('Booking saved.');})}/>}
      {action&&<section className="panel confirmation" aria-label="Confirm booking change"><h2>{action.kind==='delete'?'Delete this booking?':'Cancel this booking?'}</h2><p>{name(action.booking)} · {prettyDate(slot(action.booking.slot_id).starts_at)} at {timeLabel(slot(action.booking.slot_id).starts_at)}</p><p>{action.kind==='delete'?'This permanently removes the booking record. Any reserved package credit is returned once.':'This keeps a cancelled record and returns any reserved package credit.'}</p><div className="row"><button className="btn" disabled={busy} onClick={()=>setAction(null)}>Keep booking</button><button className="btn primary" disabled={busy} onClick={()=>run(async()=>{if(action.kind==='delete')await api.adminDeleteBooking(action.booking.id);else await api.cancelBooking(action.booking.id,true);await refresh();setAction(null);setMessage('Booking updated.');})}>{action.kind==='delete'?'Delete booking':'Cancel booking'}</button></div></section>}
      </AdminModal>
      </div>
      <div id="admin-panel-packages" role="region" aria-label="Packages" hidden={tab!=='packages'}>
      <section className="panel my-bookings admin-packages"><h2>Packages</h2><p className="foot">Review each customer’s package and requested dates before activation.</p>
        <div className="package-tabs" role="tablist" aria-label="Package status">{['all','pending','active','inactive'].map((value,index,values)=><button type="button" key={value} role="tab" id={`package-tab-${value}`} aria-selected={packageTab===value} aria-controls="package-status-panel" tabIndex={packageTab===value?0:-1} onClick={()=>setPackageTab(value)} onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?values[0]:event.key==='End'?values[values.length-1]:values[(index+(event.key==='ArrowRight'?1:values.length-1))%values.length];setPackageTab(next);document.getElementById(`package-tab-${next}`)?.focus();}}}>{value[0].toUpperCase()+value.slice(1)} <span>{allPackages.filter(p=>adminPackageMatchesTab(p,data,value)).length}</span></button>)}</div>
        <div id="package-status-panel" role="tabpanel" aria-labelledby={`package-tab-${packageTab}`}>
        {visiblePackages.map(p=>{
          const item=product(p.product_id),pending=p.status==='pending'&&!p.requests_cancelled_at;
          const customer=p.isGuest?data.guest_customers.find(c=>c.id===p.guest_customer_id):data.profiles.find(c=>c.id===p.customer_id);
          const packageBookings=data.bookings.filter(b=>p.isGuest?b.guest_package_request_id===p.id:b.package_id===p.id);
          const bookingFor=id=>packageBookings.find(b=>b.slot_id===id&&holdsSlot(b.status))||packageBookings.find(b=>b.slot_id===id);
          const dates=[...new Set([...(p.preferred_slot_ids||[]),...packageBookings.map(b=>b.slot_id)])].sort((a,b)=>(Date.parse(sessionRequestedAt(p,b,bookingFor(b)))||0)-(Date.parse(sessionRequestedAt(p,a,bookingFor(a)))||0));
          return <article className="pending-package-booking" key={`${p.isGuest?'guest':'account'}-${p.id}`}>
            <div className="pending-package-heading"><h3>{item?`${FORMATS.find(f=>f.id===item.kind)?.label} · ${productLabel(item)}`:'Package request'}</h3><span className={pending?'pending-request-badge':adminPackageStatus(p,data)==='inactive'?'booking-status cancelled-package':'booking-status'}>{p.isGuest&&p.status!=='rejected'?'Guest · ':''}{p.status==='rejected'?'Package rejected':pending?'Awaiting activation':p.requests_cancelled_at?'Request cancelled':adminPackageStatus(p,data)==='inactive'?'Inactive':'Active'}</span>{pending&&<button className="btn activate-package" disabled={busy} onClick={()=>run(async()=>{if(p.isGuest)await api.activateGuestPackage(p.id);else await api.activatePackageForReview(p.id);await refresh();setMessage('Package activated. Available future dates await confirmation. Past or closed dates were skipped and their credits remain available.');})}>Activate package</button>}{pending&&<button className="btn reject-package" disabled={busy} onClick={()=>setRejectTarget(p)}>Reject package</button>}{adminPackageStatus(p,data)==='inactive'&&<button className="btn delete-package" disabled={busy} onClick={()=>setDeletePackageTarget(p)}>Delete package</button>}</div>
            <p className="package-customer"><strong>{p.isGuest?p.name:name({customer_id:p.customer_id})}</strong>{p.isGuest?<> · <a href={`mailto:${p.email}`}>{p.email}</a></>:item?` · ${money(item.price)}`:''}</p>
            <p className="foot request-timestamps">Package requested: {adminTimestamp(p.created_at)}<br/>{p.isGuest?'Customer added':'Account created'}: {adminTimestamp(customer?.created_at)}{p.isGuest&&<><br/>Guest request received: {adminTimestamp(p.created_at)}</>}</p>
            {dates.length?<ul className="request-dates">{dates.map(id=>{const s=slot(id),b=bookingFor(id),awaiting=pending||b?.status==='pending';return <li key={id}><span>{s?adminTimestamp(s.starts_at):'Date unavailable'}<small className="session-requested-at">Session requested: {adminTimestamp(sessionRequestedAt(p,id,b))}</small></span><span className={awaiting?'pending-request-badge':b?.status!=='confirmed'&&(b?.status==='cancelled'||p.requests_cancelled_at||p.status==='cancelled'||p.status==='rejected')?'booking-status cancelled':'booking-status'}>{awaiting?'Awaiting confirmation':b?.status==='confirmed'?'Confirmed':b?.status==='cancelled'||p.requests_cancelled_at||p.status==='cancelled'||p.status==='rejected'?'Cancelled':'Not booked'}</span>{awaiting&&<button className="btn" disabled={busy||pending||!b} title={pending?'Activate the package first':undefined} onClick={()=>run(async()=>{await api.adminConfirmBooking(b.id);await refresh();setMessage('Date confirmed.');})}>Confirm date</button>}</li>;})}</ul>:<p className="status-note">No dates selected yet.</p>}
            {pending&&<p className="foot">Activate the package first, then confirm each requested date.</p>}
          </article>;
        })}
        {!visiblePackages.length&&<p className="status-note empty-bookings">{packageTab==='all'?'No packages yet.':`No ${packageTab} packages.`}</p>}
        </div>
      </section>
      </div>
      <div id="admin-panel-customers" role="region" aria-label="Customers" hidden={tab!=='customers'}>
        <AdminCustomers onAddCustomer={async(name,email)=>{setBusy(true);setError('');try{const id=await api.adminAddCustomer(name,email);await refresh();setMessage('Customer added. You can book sessions without an account.');return id;}finally{setBusy(false);}}} directoryVisit={directoryVisit} data={data} busy={busy} onDeleteCustomer={async(type,id)=>{setBusy(true);setError('');try{await api.removeCustomer(type,id);await refresh();setMessage('Customer removed from directory.');}finally{setBusy(false);}}}/>
      </div>
      <AdminModal open={Boolean(deletePackageTarget)} label="Delete package" busy={busy} onClose={()=>{setDeletePackageTarget(null);setError('');}}>
        <section className="panel confirmation"><h2>Delete this package?</h2>
          <p>{deletePackageTarget&&product(deletePackageTarget.product_id)?productLabel(product(deletePackageTarget.product_id)):'Package'}</p>
          <p>This permanently deletes the package and its linked booking history. Its reserved dates will be freed. Customer details and login accounts will be kept.</p>
          {error&&<p className="message warn" role="alert">{error}</p>}
          <div className="row"><button className="btn" disabled={busy} onClick={()=>{setDeletePackageTarget(null);setError('');}}>Keep package</button><button className="btn delete-package" disabled={busy} onClick={()=>run(async()=>{await api.deletePackage(deletePackageTarget.id,deletePackageTarget.isGuest);await refresh();setDeletePackageTarget(null);setMessage('Package deleted. Its dates have been released.');})}>Delete package</button></div>
        </section>
      </AdminModal>
      <AdminModal open={Boolean(rejectTarget)} label="Reject package" busy={busy} onClose={()=>{setRejectTarget(null);setError('');}}>
        <section className="panel confirmation"><h2>Reject this package request?</h2>
          <p>{rejectTarget&&product(rejectTarget.product_id)?productLabel(product(rejectTarget.product_id)):'Package request'}</p>
          <p>The request will remain in the package history as Rejected. Its requested dates will be released. The customer’s account and other packages will remain available.</p>
          {error&&<p className="message warn" role="alert">{error}</p>}
          <div className="row"><button className="btn" disabled={busy} onClick={()=>{setRejectTarget(null);setError('');}}>Keep request</button><button className="btn reject-package" disabled={busy} onClick={()=>run(async()=>{await api.rejectPackage(rejectTarget.id,rejectTarget.isGuest);await refresh();setRejectTarget(null);setMessage('Package rejected. Requested dates have been released.');})}>Reject package</button></div>
        </section>
      </AdminModal>
    </>}
  </div></div></main></>;
}

function AdminBookingForm({booking,data,busy,onSave}){
  const customers=bookingCustomerOptions(data);
  const customerOptions=excluded=>['Registered account','Manually added account','Guest mode account'].map(type=><optgroup label={type} key={type}>{customers.filter(c=>c.accountType===type&&c.value!==excluded).map(c=><option key={c.key} value={c.value} disabled={c.role==='admin'}>{c.name||c.email||'Customer'}</option>)}</optgroup>);
  const [who,setWho]=useState(booking.customer_id?`account:${booking.customer_id}`:booking.guest_customer_id?`guest:${booking.guest_customer_id}`:'new');
  const guest=data.guest_customers.find(c=>c.id===booking.guest_customer_id);
  const [name,setName]=useState(guest?.name||''),[email,setEmail]=useState(guest?.email||'');
  const [format,setFormat]=useState(booking.format||'person'),[packageId,setPackageId]=useState(booking.package_id||'');
  const slotId=booking.slot_id;
  const [secondWho,setSecondWho]=useState(''),[secondName,setSecondName]=useState(''),[secondEmail,setSecondEmail]=useState('');
  const canAddSecond=!booking.id&&format==='duo'&&!data.bookings.some(b=>b.slot_id===slotId&&holdsSlot(b.status));
  const secondCustomer=canAddSecond&&secondWho?{customer_id:secondWho.startsWith('account:')?secondWho.slice(8):null,guest_customer_id:secondWho.startsWith('guest:')?secondWho.slice(6):null,guest_request_id:secondWho.startsWith('request:')?secondWho.slice(8):null,name:secondName,email:secondEmail}:null;
  const accountId=who.startsWith('account:')?who.slice(8):null;
  const packages=data.packages.filter(p=>p.customer_id===accountId&&p.status==='active'&&(p.remaining>0||p.id===booking.package_id)&&data.products.find(x=>x.id===p.product_id)?.kind===format);

  return <section className="panel admin-editor" aria-labelledby="booking-editor-heading"><h2 id="booking-editor-heading">{booking.id?'Edit booking':'Create a booking'}</h2><p>Choose an existing customer or add a name yourself. A customer login is not required for manually entered names.</p><form onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));onSave({...booking,slot_id:slotId,format,status:values.status,customer_id:accountId,guest_customer_id:who.startsWith('guest:')?who.slice(6):null,guest_request_id:who.startsWith('request:')?who.slice(8):null,name,email,package_id:packageId||null,second_customer:secondCustomer});}}>
    <label>Customer<select value={who} onChange={e=>{const value=e.target.value;setWho(value);setPackageId('');const record=customers.find(c=>c.value===value);setName(record?.name||'');setEmail(record?.email||'');}}><option value="new">Add a customer name</option>{customerOptions()}</select></label>
    {!accountId&&<div className="formgrid"><label>Customer name<input value={name} onChange={e=>setName(e.target.value)} required maxLength={150} placeholder="Full name"/></label><label>Email · optional<input value={email} onChange={e=>setEmail(e.target.value)} type="email"/></label></div>}
    {who.startsWith('guest:')&&<p className="foot">Changing this saved customer’s name updates their other bookings too.</p>}
    <div className="formgrid"><label>Training format<select value={format} onChange={e=>{setFormat(e.target.value);setPackageId('');}}>{FORMATS.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label><label>Status<select name="status" defaultValue={booking.status||'confirmed'}><option value="pending">Awaiting confirmation</option><option value="confirmed">Confirmed</option></select></label></div>

    {canAddSecond&&<div className="duo-second-customer"><label>Second customer<select value={secondWho} onChange={event=>{const value=event.target.value;setSecondWho(value);const record=customers.find(c=>c.value===value);setSecondName(record?.name||'');setSecondEmail(record?.email||'');}}><option value="">Add the second customer later</option><option value="new">Add a new customer name</option>{customerOptions(who)}</select></label>
      {secondWho&&!secondWho.startsWith('account:')&&<div className="formgrid"><label>Second customer name<input value={secondName} onChange={event=>setSecondName(event.target.value)} required maxLength={150} placeholder="Full name"/></label><label>Email · optional<input type="email" value={secondEmail} onChange={event=>setSecondEmail(event.target.value)}/></label></div>}
      <p className="foot">Both customers share this Duo session. A selected package uses one credit for the pair.</p>
    </div>}
    {accountId&&<label>Package credit<select value={packageId} onChange={e=>setPackageId(e.target.value)}><option value="">Manual booking · do not deduct a package credit</option>{packages.map(p=><option key={p.id} value={p.id}>{productLabel(data.products.find(x=>x.id===p.product_id))} · {p.remaining} remaining</option>)}</select></label>}
    <p className="status-note">{packageId?'One session will be allocated to this booking. Editing or confirming it will not deduct the same credit twice.':'This is a manual booking. No package credit will be deducted.'} Pending bookings also hold their place in the calendar.</p>
    <div className="row"><button className="btn primary" disabled={busy}>Save booking</button></div>
  </form></section>;
}

function AdminSlotForm({slot,busy,onSave}){
  return <section className="panel admin-editor" id="admin-slot-editor">
    <h2>Edit availability</h2>
    <label>Format<select value={slot.kind} disabled={busy} onChange={event=>onSave({...slot,kind:event.target.value})}><option value="personal">Personal / Duo</option><option value="group">Online group · 6 places</option></select></label>
    <label className="checkbox-label"><input type="checkbox" checked={slot.is_open} disabled={busy} onChange={event=>onSave({...slot,is_open:event.target.checked})}/>Open for bookings</label>
    <p className="foot" role="status">{busy?'Saving…':'Changes save automatically.'}</p>
  </section>;
}
