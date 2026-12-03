import { useEffect, useState } from 'react';
import CustomerProfile from './CustomerProfile';
import { customerSlotState, customerBookingSlotState, packageForSlot, pendingPackageForSlot } from '../booking/customerProfile';
import * as api from '../booking/api';
import { FORMATS, money, productLabel, dayKey, prettyDate, timeLabel, monday, addDays, availableCredits, compatible, holdsSlot } from '../booking/model';
import './BookingCalendar.css';
import '../booking/calendar.css';

const empty = {products:[],slots:[],packages:[],bookings:[],profiles:[]};

export default function BookingCalendar({onProfileNameChange,view='profile',trainingType='online',initialTab='personal'}) {
  const [data,setData]=useState(empty),[user,setUser]=useState(api.currentUser()),[loading,setLoading]=useState(true);
  const [format,setFormat]=useState(initialTab==='group'?'group':trainingType==='in-person'?'person':'online');
  const [packageId,setPackageId]=useState(''),[selectedProductId,setSelectedProductId]=useState(''),[chosen,setChosen]=useState([]),[week,setWeek]=useState(monday());
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const [cancelTarget,setCancelTarget]=useState(null);
  const profile=data.profiles.find(p=>p.id===user?.id);
  useEffect(()=>{onProfileNameChange?.(profile?.name||'');},[profile?.name,onProfileNameChange]);
  const customerId=api.isLive?user?.id:'demo-customer';
  const product=id=>data.products.find(p=>p.id===id);
  const slot=id=>data.slots.find(s=>s.id===id);
  const reserved=s=>Number(s.reserved??data.bookings.filter(b=>b.slot_id===s.id&&holdsSlot(b.status)).length);
  const ownPackages=data.packages.filter(p=>p.customer_id===customerId);
  const packages=ownPackages.filter(p=>product(p.product_id)?.kind===format);
  const selectedPackage=packages.find(p=>p.id===packageId);
  const offers=data.products.filter(p=>p.kind===format);
  const selectedProduct=product(selectedPackage?.product_id)||offers.find(p=>p.id===selectedProductId)||offers[0];
  const active=availableCredits(selectedPackage);
  const weekDays=Array.from({length:7},(_,i)=>addDays(week,i));
  const weeklySlots=data.slots.filter(s=>weekDays.includes(dayKey(s.starts_at))&&(view!=='profile'||(customerSlotState(s,data.bookings,customerId)!=='unavailable'||pendingPackageForSlot(s.id,ownPackages,customerId))));
  const refresh=async()=>{const next=await api.snapshot();setData(next);return next;};

  useEffect(()=>{
    if(loading)return;
    const navigate=()=>{const id=window.location.hash.slice(1);const section=document.getElementById(id);if(!section)return;if(id==='new-package')section.open=true;section.scrollIntoView({behavior:'instant',block:'start'});};
    navigate();window.addEventListener('hashchange',navigate);return()=>window.removeEventListener('hashchange',navigate);
  },[loading]);
  useEffect(()=>{
    let alive=true;
    const load=()=>api.snapshot().then(next=>{if(alive){setData(next);}}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});
    load();const interval=setInterval(load,15000);window.addEventListener('focus',load);
    return()=>{alive=false;clearInterval(interval);window.removeEventListener('focus',load);};
  },[]);
  useEffect(()=>{
    if(loading||view!=='booking')return;
    const params=new URLSearchParams(window.location.search);
    const pkg=ownPackages.find(p=>p.id===params.get('package'));
    if(!pkg)return;
    if(pkg.status==='pending')setChosen(pkg.preferred_slot_ids||[]);
    setFormat(product(pkg.product_id)?.kind||'online');setPackageId(pkg.id);setSelectedProductId(pkg.product_id);
    const requestedSlot=slot(params.get('slot'));
    if(pkg.status==='active'&&requestedSlot&&customerSlotState(requestedSlot,data.bookings,customerId)==='available'&&packageForSlot(requestedSlot,[pkg],data.products,pkg.id))setChosen([requestedSlot.id]);
  },[loading]);
  useEffect(()=>{
    if(view!=='profile'||loading||busy||!offers.length||selectedPackage)return;
    // Reuse owned credits before proposing a new package. Merely viewing the
    // live page never creates a package request or grants credits.
    const owned=packages.find(p=>availableCredits(p)&&(!selectedProductId||p.product_id===selectedProductId));
    const id=selectedProductId||owned?.product_id||offers[0].id;
    setSelectedProductId(id);
    const existing=owned||packages.find(p=>p.product_id===id&&p.status==='pending');
    if(existing){setPackageId(existing.id);return;}
  },[loading,busy,format,customerId,selectedProductId,packageId,data.products,data.packages]);
  async function run(action){setBusy(true);setError('');setNotice('');try{await action();}catch(e){setError(e.message);try{await refresh();}catch{/* Keep the original action error visible. */}}finally{setBusy(false);}}
  function changeFormat(next){if(chosen.length){setError('Save or remove your selected dates before changing training formats.');return;}setFormat(next);setPackageId('');setSelectedProductId('');setChosen([]);setNotice('');}
  async function choosePackage(id){
    if(chosen.length&&id!==selectedProduct?.id){setError('Remove your selected dates before choosing another package.');return;}
    const pending=packages.find(p=>p.product_id===id&&p.status==='pending');
    setSelectedProductId(id);setPackageId(pending?.id||'');setChosen(pending?.preferred_slot_ids||[]);setNotice('');setError('');
  }
  async function submitPackageRequest(){await run(async()=>{
    const id=await api.requestPackageWithDates(selectedProduct.id,chosen);
    await refresh();setPackageId(id);
    setNotice('Request sent — waiting for Anna’s confirmation. Your selected dates are included in the request. You can still add more dates and update it.');
  });}
  function selectOwnedPackage(pkg){
    if(chosen.length&&pkg.id!==packageId){setError('Save or remove your selected dates before switching packages.');return;}
    const kind=product(pkg.product_id)?.kind;
    if(kind)setFormat(kind);
    setPackageId(pkg.id);setSelectedProductId(pkg.product_id);setChosen([]);setError('');
    document.getElementById('choose-dates')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function pickCalendarDate(s){
    if(chosen.includes(s.id)){setChosen(chosen.filter(id=>id!==s.id));return;}
    if(view==='booking'){
      if(customerBookingSlotState(s,data.bookings,customerId,selectedProduct)!=='available'){setError('Choose an available date for your selected training format.');return;}
      if(!selectedProduct||!compatible(selectedProduct,s)){setError('Choose a date matching your selected training format.');return;}
      if(chosen.length>=selectedProduct.sessions){setError('You have selected all sessions included in this package.');return;}
      setError('');setChosen([...chosen,s.id]);return;
    }
    const pkg=packageForSlot(s,ownPackages,data.products,packageId);
    if(!pkg){setError(`Choose an active ${s.kind==='group'?'group':'personal'} package with available credits for this date.`);return;}
    if(pkg.id!==packageId){
      if(chosen.length){setError('Save or remove your selected dates before booking with another package.');return;}
      setFormat(product(pkg.product_id).kind);setPackageId(pkg.id);setSelectedProductId(pkg.product_id);setChosen([s.id]);setError('');
      setNotice('Switched packages. Save these dates before choosing dates for another package.');return;
    }
    toggleDate(s);
  }
  function toggleDate(s){
    if(chosen.includes(s.id)){setChosen(chosen.filter(id=>id!==s.id));return;}
    if(!active){setError('Choose an active package first. New live packages need Anna’s activation.');return;}
    if(chosen.length>=selectedPackage.remaining){setError('You have selected all remaining sessions in this package.');return;}
    setError('');setChosen([...chosen,s.id]);
  }
  async function confirmDates(){await run(async()=>{await api.reserveDates(packageId,chosen);setChosen([]);await refresh();setNotice(`${api.isLive?'Requests sent':'Saved in this preview'}: your dates are held until Anna confirms. Package credits have been allocated.`);});}
  const pendingPackages=ownPackages.filter(p=>p.status==='pending');
  const requestChanged=selectedPackage?.status==='pending'&&(chosen.length!==(selectedPackage.preferred_slot_ids||[]).length||chosen.some(id=>!(selectedPackage.preferred_slot_ids||[]).includes(id)));
  const upcoming=data.bookings.filter(b=>holdsSlot(b.status)&&slot(b.slot_id)&&Date.parse(slot(b.slot_id).starts_at)>Date.now()&&(b.customer_id===customerId)).sort((a,b)=>Date.parse(slot(a.slot_id).starts_at)-Date.parse(slot(b.slot_id).starts_at));

  return <div className={`booking-calendar calendar-app customer-app ${format==='group'?'group-calendar':''}`}>
    <div className="mode-note">{api.isLive?'Bookings · Payments are not enabled. New packages are activated by Anna.':'LOCAL PREVIEW · Example availability. Saved only in this browser; no real booking or payment.'}</div>
    {!api.isLive&&<p className="status-note">Anna’s tools are on a separate page: <a href="./admin.html">Open admin preview</a>.</p>}
    {api.isLive&&!user&&<AccountForm busy={busy} onSubmit={(values)=>run(async()=>{const signed=await api.authenticate(values.email,values.password,values.signup,values.name);setUser(api.currentUser());setPackageId('');setSelectedProductId('');await refresh();if(signed){window.location.replace('/profile');return;}setNotice('Check your email to confirm your account, then sign in here.');})}/>}


    {error&&<div className="message warn" role="alert">{error}</div>}
    {notice&&<div className="status-note" role="status">{notice}</div>}
    {loading?<p role="status">Loading calendar…</p>:<>
    <>
      {view==='booking'&&<>
      <section id="new-package" className="panel">
        <h2>Choose a new package</h2>
        <p>Choose a format and package first, then select the dates that suit you. You can book your sessions together or return later for the remaining dates.</p>
        <fieldset className="format-choices"><legend className="visually-hidden">Training format</legend>{FORMATS.map(f=><label key={f.id} className="format-choice"><input type="radio" name="booking-format" checked={format===f.id} onChange={()=>changeFormat(f.id)}/><span><strong>{f.label}</strong><small>{f.detail}</small></span></label>)}</fieldset>
        <h3>Choose your package</h3>

        <div className="package-choices">{offers.map(p=><article className={`smallcard ${selectedProduct?.id===p.id?'selected':''}`} key={p.id}>
          <span className="pill">{productLabel(p)}</span><strong>{money(p.price)}</strong><p>{p.id==='online-10-member'?'For existing Online Group members. Anna confirms eligibility before activation.':p.validity_months?`Valid ${p.validity_months} months from activation`:'Package terms confirmed with Anna'}{format==='duo'?' · Total for both participants':''}</p>
          <button className="btn primary" disabled={busy||(api.isLive&&!user)} onClick={()=>choosePackage(p.id)}>{selectedProduct?.id===p.id?'Selected':'Select package'}</button>
        </article>)}</div>
        {api.isLive&&!user&&<p className="status-note">Sign in or create an account to request package activation. Use your profile to book remaining dates on an active package.</p>}
        {format==='online'&&<p className="status-note">Existing Online Group members attending at least twice weekly may qualify for the 10-session Online Personal package at CHF 750. Select the Group Members package above; Anna will confirm eligibility before activating it.</p>}
        {(format==='person'||format==='duo')&&<p className="status-note">Private gym or studio training is arranged individually, with pricing upon request depending on location and studio fees. Travel fees may apply outside Thalwil and nearby areas.</p>}
        {format==='group'&&<p className="status-note">Greek-speaking classes · up to 6 people. One reservation uses one class. All times are in Switzerland local time.</p>}
      </section>
      </>}
      {view==='profile'&&(user||!api.isLive)&&<CustomerProfile packages={ownPackages} products={data.products} bookings={data.bookings} slots={data.slots} selectedId={packageId} onSelect={selectOwnedPackage} busy={busy}/>}
      {view!=='bookings'&&<section className="panel" aria-labelledby="choose-dates">
        <h2 id="choose-dates">My calendar</h2>
        {view==='booking'?<p className="status-note">Choose preferred dates for your selected package, or leave them for later. These dates are not reserved until Anna approves your request.</p>:!selectedPackage?<p className="status-note">Choose an active package from your profile, or use “Book a new package” in the navigation. Anna activates new packages before dates can be booked.</p>:<p className="status-note">{selectedPackage.status==='pending'?'Your package is awaiting activation by Anna. You can browse availability; date selection unlocks after activation.':`${FORMATS.find(f=>f.id===selectedProduct?.kind)?.label} · ${selectedPackage.remaining} sessions left to book · ${chosen.length} selected.`}</p>}
        <p className="foot">{view==='booking'?'Only available times for your selected training format are green. Other formats, booked and past times are gray. Submit your preferred dates in the activation request below.':'Your group and personal bookings appear together. Choose a green time to book with a matching active package. Save one package’s dates before switching to another.'}</p>
        <div className="calendar-legend" aria-label="Calendar colours"><span><i className="legend-own"/>Orange · Requested / booked</span><span><i className="legend-available"/>Green · Available</span>{view==='booking'&&<span><i className="legend-unavailable"/>Gray · Unavailable for this package</span>}<span><i className="legend-chosen"/>Outlined · Selected to book</span></div>
        <WeekNavigation week={week} setWeek={setWeek}/>
        <div className="calendar-scroll"><div className="date-grid">{weekDays.map(day=><div className="calendar-day" key={day}><h3>{prettyDate(`${day}T12:00Z`)}</h3>{weeklySlots.filter(s=>dayKey(s.starts_at)===day).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)).map(s=>{
          const requestedPackage=pendingPackageForSlot(s.id,ownPackages,customerId);
          const own=customerSlotState(s,data.bookings,customerId)==='own';
          const state=own||requestedPackage?'own':view==='profile'?customerSlotState(s,data.bookings,customerId):customerBookingSlotState(s,data.bookings,customerId,selectedProduct);
          const booking=data.bookings.find(b=>b.slot_id===s.id&&b.customer_id===customerId&&holdsSlot(b.status));
          const pkg=ownPackages.find(p=>p.id===booking?.package_id)||requestedPackage;
          const label=FORMATS.find(f=>f.id===(booking?.format||product(pkg?.product_id)?.kind))?.label || (s.kind==='group'?'Online Group':'Personal / Duo');
          const selected=chosen.includes(s.id);
          const status=state==='own'?(requestedPackage||booking?.status==='pending'?'Awaiting confirmation':'My booking · confirmed'):state==='unavailable'?(Date.parse(s.starts_at)<=Date.now()?'Past':own?'Already booked':!s.is_open?'Unavailable':selectedProduct&&!compatible(selectedProduct,s)?'':'Fully booked'):s.kind==='group'?`${s.capacity-reserved(s)} places available`:'Available';
          return <button key={s.id} type="button" className={`date-slot customer-slot-${state} ${selected?'selected':''}`} disabled={busy||state!=='available'} aria-pressed={selected} aria-label={`${prettyDate(s.starts_at)} ${timeLabel(s.starts_at)} · ${label} · ${status}${selected?' · Selected to book':''}`} onClick={()=>pickCalendarDate(s)}><strong>{timeLabel(s.starts_at)}</strong><small>{label}</small><small>{state==='own'?status:selected?'✓ Selected':status}</small></button>;
        })}{!weeklySlots.some(s=>dayKey(s.starts_at)===day)&&<small>No published sessions</small>}</div>)}</div></div>
        <p className="foot">60-minute sessions · Times shown in Europe/Zurich · Availability is checked again when you confirm.</p>
        {view==='profile'&&chosen.length>0&&<div className="reservation-summary"><h3>Your selected dates</h3><ul>{chosen.map(id=>{const s=slot(id);return s&&<li key={id}>{prettyDate(s.starts_at)} at {timeLabel(s.starts_at)}<button className="text-action" onClick={()=>setChosen(chosen.filter(x=>x!==id))} disabled={busy}>Remove</button></li>;})}</ul><p>{selectedPackage.remaining-chosen.length} sessions will remain in this package.</p><button className="btn primary" disabled={busy||!active} onClick={confirmDates}>{busy?'Saving…':`${api.isLive?'Request':'Save preview'} ${chosen.length} ${chosen.length===1?'booking':'bookings'}`}</button></div>}
      </section>}
    </>
    {view==='booking'?<section className="panel package-request" aria-labelledby="package-request-heading">
      <h2 id="package-request-heading">Request package activation</h2>
      <p>You may select your preferred session dates now. Anna will review the dates, confirm availability and activate your package. You can also request activation without dates and choose them later from your profile.</p>
      {selectedProduct&&<><h3>{FORMATS.find(f=>f.id===selectedProduct.kind)?.label} · {productLabel(selectedProduct)}</h3><p>{money(selectedProduct.price)}</p></>}
      <h4>Preferred dates ({chosen.length})</h4>
      {chosen.length?<ul className="request-dates">{chosen.map(id=>{const s=slot(id);return <li key={id}><span>{s?`${prettyDate(s.starts_at)} at ${timeLabel(s.starts_at)}`:'Date no longer available'}</span><button type="button" className="text-action" disabled={busy} onClick={()=>setChosen(chosen.filter(value=>value!==id))}>Remove</button></li>;})}</ul>:<p className="status-note">No dates selected. You can choose all your dates after activation.</p>}
      {selectedProduct&&chosen.length>0&&<p className="foot">{selectedProduct.sessions-chosen.length} sessions can be scheduled later. Preferred dates do not hold a place until approved.</p>}
      {selectedPackage?.status==='pending'&&<div className="request-pending-note" role="status"><strong>Waiting for Anna’s confirmation</strong><p>Your package and submitted dates are awaiting approval. They are not confirmed reservations yet.</p>{requestChanged&&<p>You have unsent date changes. Click “Update activation request” to send them to Anna.</p>}<button type="button" className="text-action" disabled={busy} onClick={()=>document.getElementById('choose-dates')?.scrollIntoView({behavior:'smooth',block:'start'})}>Add more dates</button><a className="text-action" href="/my-bookings">View my bookings and requests</a></div>}
      <button type="button" className="btn primary" disabled={busy||!selectedProduct||(api.isLive&&!user)} onClick={submitPackageRequest}>{busy?'Sending…':selectedPackage?.status==='pending'?'Update activation request':'Request activation'}</button>
    </section>:view==='bookings'?<section className="panel my-bookings"><h2>My bookings</h2><p className="foot">Pending requests return their credit when cancelled. For confirmed sessions, cancel at least 24 hours in advance to return the credit. Anna’s cancellations always return it.</p>{pendingPackages.map(pkg=>{const p=product(pkg.product_id);return <article className="pending-package-booking" key={pkg.id}><div className="pending-package-heading"><h3>{FORMATS.find(f=>f.id===p?.kind)?.label} · {p?productLabel(p):'Package request'}</h3><span className="pending-request-badge">Waiting for Anna’s confirmation</span></div>{pkg.preferred_slot_ids?.length?<ul className="request-dates">{pkg.preferred_slot_ids.map(id=>{const s=slot(id);return <li key={id}><span>{s?`${prettyDate(s.starts_at)} · ${timeLabel(s.starts_at)}`:'Date no longer available'}</span><span className="pending-request-badge">Awaiting confirmation</span></li>;})}</ul>:<p>No dates selected yet. You can add dates now or after activation.</p>}<p className="foot">Requested dates are awaiting approval and are not confirmed reservations yet.</p><a className="btn" href={`/booking?package=${encodeURIComponent(pkg.id)}#choose-dates`}>Add or change dates</a></article>;})}{upcoming.length===0&&pendingPackages.length===0&&<p className="status-note empty-bookings">No upcoming bookings. <a href="/booking">Book a new package</a> to reserve your sessions.</p>}{upcoming.map(b=>{const s=slot(b.slot_id),pkg=data.packages.find(p=>p.id===b.package_id),p=product(pkg?.product_id);return <div className="booking-row" key={b.id}><div><strong>{prettyDate(s.starts_at)} · {timeLabel(s.starts_at)}</strong><p>{FORMATS.find(f=>f.id===(b.format||p?.kind))?.label} · {b.status==='pending'?'Awaiting confirmation':'Confirmed'}</p></div><div className="row"><button className="btn" disabled={busy} onClick={()=>setCancelTarget(b)}>Cancel booking</button></div></div>;})}</section>:null}
    {cancelTarget&&<div className="panel confirmation" role="region" aria-label="Confirm cancellation"><h3>Cancel this booking?</h3><p>{!cancelTarget.package_id?'This manual booking will be cancelled. There is no package credit to return.':cancelTarget.status==='pending'||Date.parse(slot(cancelTarget.slot_id).starts_at)-Date.now()>=86400000?'One session will return to the package.':'This is within 24 hours. The session will still be deducted from the package.'}</p><div className="row"><button className="btn" disabled={busy} onClick={()=>setCancelTarget(null)}>Keep booking</button><button className="btn primary" disabled={busy} onClick={()=>run(async()=>{const refund=await api.cancelBooking(cancelTarget.id,false);setCancelTarget(null);await refresh();setNotice(!cancelTarget.package_id?'Booking cancelled.':refund?'Booking cancelled. One credit returned.':'Booking cancelled. The session was used under the 24-hour policy.');})}>Confirm cancellation</button></div></div>}

    <section className="panel customer-contact"><h3>Questions? Contact Anna</h3><div className="row"><a className="btn primary" href="https://wa.me/41798636382" target="_blank" rel="noopener noreferrer">WhatsApp</a><a className="btn primary" href="mailto:a.rafailidou@yahoo.com">Email Anna</a><a className="btn primary" href="https://www.instagram.com/anna_rafailidou/" target="_blank" rel="noopener noreferrer">Instagram</a></div></section>
    </>}
  </div>;
}
function WeekNavigation({week,setWeek}){return <div className="calendar-toolbar week-navigation"><button className="btn" onClick={()=>setWeek(addDays(week,-7))}>Previous week</button><strong>{prettyDate(`${week}T12:00Z`)} – {prettyDate(`${addDays(week,6)}T12:00Z`)}</strong><button className="btn" onClick={()=>setWeek(addDays(week,7))}>Next week</button></div>;}
function AccountForm({onSubmit,busy}){
 const [signup,setSignup]=useState(false);
 return <section className="panel"><h2>{signup?'Create your account':'Sign in to book'}</h2><p>Your account keeps your packages and bookings together.</p><form onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));onSubmit({...values,signup});}}>{signup&&<label>Your name<input name="name" autoComplete="name" required maxLength={120}/></label>}<div className="formgrid"><label>Email<input name="email" type="email" autoComplete="email" required/></label><label>Password<input name="password" type="password" autoComplete={signup?'new-password':'current-password'} minLength={8} required/></label></div><div className="row"><button className="btn primary" disabled={busy}>{signup?'Create account':'Sign in'}</button><button className="text-action" type="button" disabled={busy} onClick={()=>setSignup(!signup)}>{signup?'Already have an account? Sign in':'Create an account'}</button></div></form></section>;
}
