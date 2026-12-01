import { useEffect, useRef } from 'react';

export default function AdminModal({open,label,busy,onClose,children}) {
  const dialog=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const element=dialog.current;
    const previousFocus=document.activeElement;
    const previousOverflow=document.body.style.overflow;
    element.showModal();
    document.body.style.overflow='hidden';
    return()=>{
      element.close();
      document.body.style.overflow=previousOverflow;
      if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
    };
  },[open]);
  return <dialog ref={dialog} className="admin-modal" aria-label={label}
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}
    onClick={event=>{
      if(busy||event.target!==event.currentTarget)return;
      const bounds=event.currentTarget.getBoundingClientRect();
      if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)onClose();
    }}>
    <div className="admin-modal-content">
      <div className="admin-modal-toolbar"><button type="button" className="btn" disabled={busy} onClick={onClose} autoFocus>Close</button></div>
      {children}
    </div>
  </dialog>;
}
