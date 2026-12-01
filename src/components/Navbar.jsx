import { useEffect, useState } from "react";
import * as api from "../booking/api";
import { handleSectionNavigation } from "../sectionNavigation";

export default function Navbar({ homePage = "/" }) {
  const [isOpen, setIsOpen] = useState(false);
  const [user,setUser]=useState(api.currentUser());
  const [signingOut,setSigningOut]=useState(false);
  useEffect(()=>{const sync=()=>setUser(api.currentUser());window.addEventListener('anna-auth-change',sync);return()=>window.removeEventListener('anna-auth-change',sync);},[]);
  async function signOut(){setSigningOut(true);try{await api.signOut();}finally{window.location.replace('/');}}
  return (
    <header onClick={user?undefined:handleSectionNavigation}>
      <a className="brand" href={user?"/profile":`${homePage}#top`} onClick={() => setIsOpen(false)}>
        ANNA RAFAILIDOU<small>PERSONAL TRAINING · CORRECTIVE EXERCISE NASM</small>
      </a>
      <button className="menu" type="button" aria-label={isOpen ? "Close navigation" : "Open navigation"}
        aria-controls="main-navigation" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        {isOpen ? "×" : "☰"}
      </button>
      <nav id="main-navigation" className={isOpen ? "open" : ""} aria-label="Main navigation"
        onClick={() => setIsOpen(false)} onKeyDown={(event) => { if (event.key === "Escape") setIsOpen(false); }}>
        {user?<>
          <a href="/profile">Profile</a>
          <a href="/booking">Book new package</a>
          <button type="button" className="nav-action" disabled={signingOut} onClick={()=>{signOut().catch(()=>{/* Local session is cleared and navigation happens in finally. */});}}>{signingOut?'Signing out…':'Sign out'}</button>
        </>:<>
        <a href={`${homePage}#top`}>Home</a><a href={`${homePage}#about`}>About</a><a href={`${homePage}#services`}>Services</a>
        <a href={`${homePage}#pricing`}>Pricing</a>
        <a href="https://www.instagram.com/anna_rafailidou/" rel="noopener noreferrer" target="_blank">Get in Touch</a>
        <a href="/profile">Sign in</a>
        </>}
      </nav>
    </header>
  );
}
