import { useEffect, useRef } from 'react';

export default function AdminModal({open,label,busy,onClose,children,className='admin-modal',showClose=true}) {
  const dialog=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const element=dialog.current;
    const previousFocus=document.activeElement;
    const previousOverflow=document.body.style.overflow;
    element.showModal();
    element.focus({preventScroll:true});
    document.body.style.overflow='hidden';
    return()=>{
      element.close();
      document.body.style.overflow=previousOverflow;
      if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
    };
  },[open]);
  useEffect(()=>{if(open)dialog.current?.focus({preventScroll:true});},[open,label]);
  return <dialog ref={dialog} className={className} aria-label={label} tabIndex={-1}
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}
    onClick={event=>{
      if(busy||event.target!==event.currentTarget)return;
      const bounds=event.currentTarget.getBoundingClientRect();
      if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)onClose();
    }}>
    <div className="admin-modal-content">
      {children}
      {showClose&&<div className="admin-modal-footer"><button type="button" className="btn" disabled={busy} onClick={onClose}>Close</button></div>}
    </div>
  </dialog>;
}
