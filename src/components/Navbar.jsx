import { useEffect, useState } from "react";
import * as api from "../booking/api";
import { handleSectionNavigation } from "../sectionNavigation";

export default function Navbar({ homePage = "/", adminNavigation }) {
  const path=window.location.pathname.replace(/\/$/,'');
  const customerPage=['/profile','/booking','/my-bookings','/bookings.html'].includes(path);
  const [isOpen, setIsOpen] = useState(false);
  const [user,setUser]=useState(api.currentUser());
  const [signingOut,setSigningOut]=useState(false);
  useEffect(()=>{const sync=()=>setUser(api.currentUser());window.addEventListener('anna-auth-change',sync);return()=>window.removeEventListener('anna-auth-change',sync);},[]);
  async function signOut(){setSigningOut(true);try{await api.signOut();}finally{window.location.replace('/');}}
  return (
    <header onClick={user?undefined:handleSectionNavigation}>
      <a className="brand" href={adminNavigation?"/admin.html#calendar":user?"/profile":`${homePage}#top`} onClick={(event) => {setIsOpen(false);if(adminNavigation?.onSelect){event.preventDefault();adminNavigation.onSelect('calendar');}}}>
        ANNA RAFAILIDOU<small>PERSONAL TRAINER - NASM CORRECTIVE EXERCISE SPECIALIST</small>
      </a>
      <button className="menu" type="button" aria-label={isOpen ? "Close navigation" : "Open navigation"}
        aria-controls="main-navigation" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        {isOpen ? "×" : "☰"}
      </button>
      <nav id="main-navigation" className={isOpen ? "open" : ""} aria-label="Main navigation"
        onClick={() => setIsOpen(false)} onKeyDown={(event) => { if (event.key === "Escape") setIsOpen(false); }}>
        {adminNavigation?<>
          {adminNavigation.authorized&&<>
            {['calendar','packages','customers'].map(value=><a key={value} href={`/admin.html#${value}`} aria-current={adminNavigation.tab===value?'page':undefined} onClick={event=>{event.preventDefault();adminNavigation.onSelect(value);}}><span>{value[0].toUpperCase()+value.slice(1)}</span>{value==='packages'&&<>{adminNavigation.counts?.packages>0&&<span className="admin-nav-badge badge-packages" aria-label={`${adminNavigation.counts.packages} new package requests`}>{adminNavigation.counts.packages}</span>}</>}{value==='customers'&&adminNavigation.counts?.customers>0&&<span className="admin-nav-badge badge-customers" aria-label={`${adminNavigation.counts.customers} new customers`}>{adminNavigation.counts.customers}</span>}</a>)}
            <button type="button" className="nav-action" disabled={adminNavigation.busy} onClick={adminNavigation.onSignOut}>Sign out</button>
          </>}
        </>:user?<>
          <a href="/profile" aria-current={path==='/profile'?'page':undefined}>My calendar</a>
          <a href="/booking" aria-current={path==='/booking'?'page':undefined}>Book a new package</a>
          <a href="/my-bookings" aria-current={path==='/my-bookings'?'page':undefined}>My bookings</a>
          <button type="button" className="nav-action" disabled={signingOut} onClick={()=>{signOut().catch(()=>{/* Local session is cleared and navigation happens in finally. */});}}>{signingOut?'Signing out…':'Sign out'}</button>
        </>:<>
        <a href={`${homePage}#top`}>Home</a><a href={`${homePage}#about`}>About</a><a href={`${homePage}#services`}>Services</a>
        <a href={`${homePage}#pricing`}>Pricing</a>
        {!customerPage&&<a href="https://www.instagram.com/anna_rafailidou/" rel="noopener noreferrer" target="_blank">Get in Touch</a>}
        {customerPage&&<a href="/profile">Sign in</a>}
        </>}
      </nav>
    </header>
  );
}
