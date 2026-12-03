import { handleSectionNavigation } from "./sectionNavigation";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { currentUser } from "./booking/api";
import Navbar from "./components/Navbar";
import BookingCalendar from "./components/BookingCalendar";
import "./index.css";
import "./App.css";
import "./bookings.css";

const trainingType = new URLSearchParams(window.location.search).get("type") === "in-person" ? "in-person" : "online";

function BookingsPage(){
  const path=window.location.pathname.replace(/\/$/,'');
  const view=path==='/profile'?'profile':path==='/my-bookings'?'bookings':'booking';
  useEffect(()=>{
    if(window.location.pathname==='/bookings.html'){
      window.location.replace(`${currentUser()?'/profile':'/booking'}${window.location.search}`);
    }else if(window.location.pathname.endsWith('/')){
      window.history.replaceState(null,'',window.location.pathname.slice(0,-1)+window.location.search+window.location.hash);
    }
    document.title=`${view==='profile'?'My Calendar':view==='bookings'?'My Bookings':'Book a New Package'} | Anna Rafailidou`;
  },[view]);
  const [user,setUser]=useState(currentUser());
  const [customerName,setCustomerName]=useState(currentUser()?.user_metadata?.name||'');
  useEffect(()=>{const sync=()=>setUser(currentUser());window.addEventListener('anna-auth-change',sync);return()=>window.removeEventListener('anna-auth-change',sync);},[]);
  return <>
    <Navbar homePage="/" />
    <main className="booking-page" style={{ minHeight: "calc(100vh - 80px)" }}>
      <div className="booking-inner">
        {!user&&<a className="price-chip" href="/#pricing" onClick={handleSectionNavigation}>Back to training &amp; pricing</a>}
        <div className="eyebrow" style={{ marginTop: 28 }}>{user?"Your training space":"Let’s train together"}</div>
        <h1 style={{ fontFamily: "Georgia, serif", fontSize: "clamp(35px, 5vw, 58px)", fontWeight: 400, margin: "12px 0 24px" }}>{view==="profile"?(user?(customerName||user.user_metadata?.name||"My calendar"):"My calendar"):view==="bookings"?"My bookings":"Book a new package"}</h1>
        <BookingCalendar onProfileNameChange={setCustomerName} view={view} trainingType={trainingType} initialTab={new URLSearchParams(window.location.search).get("tab") === "group" ? "group" : "personal"} />
      </div>
    </main>
  </>;
}

createRoot(document.getElementById("root")).render(<StrictMode><BookingsPage/></StrictMode>);
