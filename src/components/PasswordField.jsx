import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordField({label='Password',disabled=false,...inputProps}) {
  const id=useId();
  const [visible,setVisible]=useState(false);
  return <div className="password-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-input">
      <input {...inputProps} id={id} type={visible?'text':'password'} disabled={disabled}/>
      <button type="button" className="password-toggle" disabled={disabled}
        aria-label={`${visible?<EyeOff size={19} aria-hidden="true"/>:<Eye size={19} aria-hidden="true"/>} ${label.toLowerCase()}`}
        aria-controls={id} aria-pressed={visible} onClick={()=>setVisible(value=>!value)}>
        {visible?<EyeOff size={19} aria-hidden="true"/>:<Eye size={19} aria-hidden="true"/>}
      </button>
    </div>
  </div>;
}
