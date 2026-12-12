import { useEffect, useState } from 'react';
import * as api from '../booking/api';
import PasswordField from './PasswordField';
import './BookingCalendar.css';
import '../booking/calendar.css';

export default function AccountSetup() {
  const [loading,setLoading]=useState(true),[verified,setVerified]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{
    let alive=true;
    api.completeAccountLink().then(ok=>{if(alive)setVerified(ok);})
      .catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[]);
  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    const values=Object.fromEntries(new FormData(event.currentTarget));
    try {
      if(verified){
        await api.setAccountPassword(values.password,values.confirmation);
        window.location.replace('/profile?signin=1');
      }else{
        await api.sendAccountSetupEmail(values.name,values.email);
        setNotice('Check your email for a new password setup link.');
      }
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <div className="booking-calendar calendar-app customer-app"><section className="panel account-setup">
    <h2>{verified?'Set your password':'Finish setting up your account'}</h2>
    {loading?<p>Checking your email link…</p>:<>
      <p>{verified?'Choose a password, then sign in to see your package and requested dates.':'Open the link in your email, or enter your details below to request a new link.'}</p>
      {error&&<p className="message warn" role="alert">{error}</p>}
      {notice&&<p className="message" role="status">{notice}</p>}
      <form onSubmit={submit}>
        <div className="formgrid">{verified?<>
          <PasswordField name="password" autoComplete="new-password" minLength={8} required disabled={busy}/>
          <PasswordField label="Confirm password" name="confirmation" autoComplete="new-password" minLength={8} required disabled={busy}/>
        </>:<>
          <label>Full name<input name="name" autoComplete="name" maxLength={150} required disabled={busy}/></label>
          <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required disabled={busy}/></label>
        </>}</div>
        <div className="row"><button className="btn primary" disabled={busy}>{busy?'Please wait…':verified?'Save password and sign in':'Send a new link'}</button><a className="btn" href="/profile?signin=1">Back to sign in</a></div>
      </form>
    </>}
  </section></div>;
}
