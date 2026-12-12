import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { currentUser } from "./booking/api";
import Navbar from "./components/Navbar";
import AccountSetup from "./components/AccountSetup";
import BookingCalendar from "./components/BookingCalendar";
import "./index.css";
import "./App.css";
import "./bookings.css";

const trainingType = new URLSearchParams(window.location.search).get("type") === "in-person" ? "in-person" : "online";

const accountSetup=new URLSearchParams(window.location.search).get('setup')==='password'
  ||new URLSearchParams(window.location.search).has('token_hash')
  ||new URLSearchParams(window.location.hash.slice(1)).has('access_token')
  ||new URLSearchParams(window.location.hash.slice(1)).has('error');

function BookingsPage(){
  const path=window.location.pathname.replace(/\/$/,'');
  const view=path==='/profile'?'profile':path==='/my-bookings'?'bookings':'booking';
  useEffect(()=>{
    if(window.location.pathname==='/bookings.html'){
      window.location.replace(`${currentUser()?'/profile':'/booking'}${window.location.search}`);
    }else if(window.location.pathname.endsWith('/')){
      window.history.replaceState(null,'',window.location.pathname.slice(0,-1)+window.location.search+window.location.hash);
    }
    document.title=`${accountSetup?'Set your password':view==='profile'?'My Calendar':view==='bookings'?'My Bookings':'Book a New Package'} | Anna Rafailidou`;
  },[view]);
  const [user,setUser]=useState(currentUser());
  const [customerName,setCustomerName]=useState(currentUser()?.user_metadata?.name||'');
  useEffect(()=>{const sync=()=>setUser(currentUser());window.addEventListener('anna-auth-change',sync);return()=>window.removeEventListener('anna-auth-change',sync);},[]);
  return <>
    <Navbar homePage="/" />
    <main className="booking-page" style={{ minHeight: "calc(100vh - 80px)" }}>
      <div className="booking-inner">
        <div className="eyebrow" style={{ marginTop: 28 }}>{user?"Your training space":"Let’s train together"}</div>
        <h1 style={{ fontFamily: "Georgia, serif", fontSize: "clamp(35px, 5vw, 58px)", fontWeight: 400, margin: "12px 0 24px" }}>{accountSetup?"Set up your account":view==="profile"?(user?(customerName||user.user_metadata?.name||"My calendar"):"Book a new package"):view==="bookings"?"My bookings":"Book a new package"}</h1>
        {accountSetup?<AccountSetup/>:<BookingCalendar onProfileNameChange={setCustomerName} view={view==='profile'&&!user?'booking':view} trainingType={trainingType} initialTab={new URLSearchParams(window.location.search).get("tab") === "group" ? "group" : "personal"} />}
      </div>
    </main>
  </>;
}

createRoot(document.getElementById("root")).render(<StrictMode><BookingsPage/></StrictMode>);
