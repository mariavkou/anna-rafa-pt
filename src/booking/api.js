import { resizeSessionDemo, restoreSessionLayoutsDemo } from './sessionTimes.js';
import { updatePreferredRequestDates } from './adminDates.js';
import { rescheduleCustomerDemo } from './customerProfile.js';
import { validatePreferredDates, validateGuestContact } from './packageRequests.js';
import { PRODUCTS, createDemo, bookDemo, cancelDemo, expiryFor, holdsSlot, saveAdminDemo, deleteAdminDemo, seedAdminWeek, requestedSlotOccupancy } from './model.js';
const env=import.meta.env || {};
const url=env.VITE_SUPABASE_URL?.replace(/\/$/,''), key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const isLive=Boolean(url && key);
const sessionKey='anna-booking-session-v1',demoKey='anna-booking-preview-v1';
let session=null;
try { session=JSON.parse(sessionStorage.getItem(sessionKey)||'null'); } catch { /* Storage can be disabled. */ }
export const currentUser=()=>session?.user || null;
function saveSession(value) { session=value;try{value?sessionStorage.setItem(sessionKey,JSON.stringify(value)):sessionStorage.removeItem(sessionKey);}catch{/* In-memory session remains usable. */} window.dispatchEvent(new Event('anna-auth-change')); }
async function request(path,method='GET',body,authenticated=true) {
  if(authenticated && session && session.expires_at*1000<Date.now()+60000) {
    const refreshed=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token},false);
    saveSession({...refreshed,expires_at:Math.floor(Date.now()/1000)+refreshed.expires_in});
  }
  const headers={apikey:key,'Content-Type':'application/json'};
  if(authenticated && session) headers.Authorization=`Bearer ${session.access_token}`;
  const response=await fetch(url+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>null);
  if(!response.ok){const error=new Error(data?.message||data?.msg||data?.error_description||'The booking service could not complete this request.');error.code=data?.code;error.status=response.status;throw error;}
  return data;
}
const rpc=(name,body)=>request(`/rest/v1/rpc/${name}`,'POST',body);
export async function authenticate(email,password,signup,name) {
  const data=await request(signup?'/auth/v1/signup':'/auth/v1/token?grant_type=password','POST',{email,password,...(signup?{data:{name}}:{})},false);
  if(data.access_token)saveSession({...data,expires_at:Math.floor(Date.now()/1000)+data.expires_in});
  return Boolean(data.access_token);
}
export async function signOut(){try{if(session)await request('/auth/v1/logout','POST');}finally{saveSession(null);}}
// Email links create/verify the account; no session is granted before verification.
export async function sendAccountSetupEmail(name,email) {
  const contact=validateGuestContact(name,email);
  if(!isLive)return;
  const redirect=new URL('/profile?setup=password',window.location.origin).href;
  await request(`/auth/v1/otp?redirect_to=${encodeURIComponent(redirect)}`,'POST',{
    email:contact.email,create_user:true,data:{name:contact.name},
  },false);
}
let accountLinkPromise;
export function completeAccountLink() {
  return accountLinkPromise ||= (async()=>{
    const hash=new URLSearchParams(window.location.hash.slice(1));
    const params=new URLSearchParams(window.location.search);
    const hasLink=hash.has('access_token')||hash.has('error')||params.has('token_hash');
    if(!hasLink)return Boolean(currentUser());
    // Remove credentials even when verification fails. Never leave them in history.
    window.history.replaceState(null,'','/profile?setup=password');
    saveSession(null);
    if(hash.has('error'))throw new Error('This email link has expired or is invalid. Request a new link below.');
    let data;
    if(params.has('token_hash')) {
      const type=params.get('type');
      if(!['signup','invite','magiclink','recovery','email'].includes(type))throw new Error('This email link is invalid. Request a new link below.');
      data=await request('/auth/v1/verify','POST',{token_hash:params.get('token_hash'),type},false);
    }else{
      const access_token=hash.get('access_token'),refresh_token=hash.get('refresh_token');
      if(!access_token||!refresh_token)throw new Error('This email link is incomplete. Request a new link below.');
      const response=await fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:`Bearer ${access_token}`}});
      if(!response.ok)throw new Error('This email link has expired or is invalid. Request a new link below.');
      data={access_token,refresh_token,user:await response.json(),expires_in:Number(hash.get('expires_in'))||3600};
    }
    saveSession({...data,expires_at:Math.floor(Date.now()/1000)+(data.expires_in||3600)});
    return true;
  })();
}
export async function setAccountPassword(password,confirmation) {
  if(password.length<8)throw new Error('Choose a password with at least 8 characters.');
  if(password!==confirmation)throw new Error('The passwords do not match.');
  if(!currentUser())throw new Error('Open the link in your email first.');
  await request('/auth/v1/user','PUT',{password});
  await rpc('claim_guest_packages',{});
  await signOut();
}
let demo;
function demoState(){
  try{const saved=localStorage.getItem(demoKey);if(saved)demo=JSON.parse(saved);}catch{/* Use the in-memory preview if storage is unavailable. */}
  demo ||= createDemo();demo.products=structuredClone(PRODUCTS);demo.guest_customers ||= [];demo.guest_package_requests ||= [];return demo;
}
function persist(){try{localStorage.setItem(demoKey,JSON.stringify(demo));}catch{/* Usable for this session. */}}
export async function snapshot(){
  if(!isLive){const s=structuredClone(demoState());s.slots.forEach(slot=>slot.reserved=requestedSlotOccupancy(s,slot.id));s.bookings=s.bookings.filter(b=>b.customer_id==='demo-customer');s.packages=s.packages.filter(p=>p.customer_id==='demo-customer');s.profiles=s.profiles.filter(p=>p.id==='demo-customer');delete s.guest_customers;delete s.guest_package_requests;return s;}
  if(session){
    try{await request('/auth/v1/user');}catch(error){
      if([401,403,404].includes(error.status)){saveSession(null);window.location.replace('/profile');}
      throw error;
    }
  }
  if(session)await rpc('claim_guest_packages',{});
  const [products,slots,packages,bookings,profiles]=await Promise.all([
    request('/rest/v1/products?select=*&order=kind,sessions'),rpc('calendar_slots',{}),
    session?request('/rest/v1/customer_packages?select=*&order=created_at.desc'):[],
    session?request('/rest/v1/bookings?select=*&order=created_at.desc'):[],
    session?request('/rest/v1/profiles?select=*'):[],
  ]);
  return {products,slots,packages,bookings,profiles};
}
export async function selectPackage(productId){
  if(isLive)return rpc('request_package',{p_product:productId});
  const s=demoState(),p=s.products.find(p=>p.id===productId);
  const existing=s.packages.find(x=>x.product_id===productId && x.status==='active' && x.remaining>0 && (!x.expires_at||Date.parse(x.expires_at)>Date.now()));
  if(existing)return existing.id;
  const pkg={id:crypto.randomUUID(),customer_id:'demo-customer',product_id:productId,status:'active',remaining:p.sessions,expires_at:expiryFor(p),created_at:new Date().toISOString()};
  s.packages.push(pkg);persist();return pkg.id;
}
export async function requestPackageWithDates(productId,slotIds){
  if(isLive)return rpc('request_package_with_dates',{p_product:productId,p_slots:slotIds});
  const s=demoState(),p=s.products.find(p=>p.id===productId);
  const pending=s.packages.find(pkg=>pkg.customer_id==='demo-customer'&&pkg.product_id===productId&&pkg.status==='pending');
  validatePreferredDates(p,slotIds,s.slots.map(slot=>({...slot,reserved:requestedSlotOccupancy(s,slot.id,{skipPackageId:pending?.id})})),s.bookings,'demo-customer');
  if(s.packages.some(pkg=>pkg.customer_id==='demo-customer'&&pkg.product_id===productId&&pkg.status==='active'&&pkg.remaining>0&&(!pkg.expires_at||Date.parse(pkg.expires_at)>Date.now())))throw new Error('You already have an active package of this type. Choose its remaining dates from your profile.');
  let pkg=s.packages.find(pkg=>pkg.customer_id==='demo-customer'&&pkg.product_id===productId&&pkg.status==='pending');
  if(!pkg){pkg={id:crypto.randomUUID(),customer_id:'demo-customer',product_id:productId,status:'pending',remaining:p.sessions,expires_at:null,created_at:new Date().toISOString()};s.packages.push(pkg);}
  pkg.preferred_slot_requested_at=updatePreferredRequestDates(pkg,slotIds);pkg.preferred_slot_ids=[...slotIds];persist();return pkg.id;
}
export async function reserve(packageId,slotId){if(isLive)return rpc('reserve_slot',{p_package:packageId,p_slot:slotId});const result=bookDemo(demoState(),packageId,slotId);persist();return result.id;}
export async function cancelBooking(id,admin){if(isLive)return rpc('cancel_booking',{p_booking:id});const s=demoState(),booking=s.bookings.find(b=>b.id===id),guest=s.guest_package_requests.find(p=>p.id===booking?.guest_package_request_id);const refunded=cancelDemo(s,id,admin);if(guest)guest.remaining++;restoreSessionLayoutsDemo(s);persist();return refunded||Boolean(guest);}
export async function activatePackage(id){
  if(isLive)return rpc('approve_package_request',{p_package:id});
  const s=demoState(),backup=structuredClone(s),pkg=s.packages.find(p=>p.id===id);
  if(!pkg||pkg.status!=='pending')return;
  try{
    const p=s.products.find(p=>p.id===pkg.product_id);
    pkg.status='active';pkg.expires_at=expiryFor(p);
    for(const slotId of pkg.preferred_slot_ids||[])saveAdminDemo(s,{slot_id:slotId,customer_id:pkg.customer_id,format:p.kind,status:'confirmed',package_id:pkg.id});
    persist();
  }catch(error){demo=backup;throw error;}
}
export async function activatePackageForReview(id){
  if(isLive)return rpc('activate_package_for_review',{p_package:id});
  const s=demoState(),backup=structuredClone(s),pkg=s.packages.find(p=>p.id===id);
  if(!pkg||pkg.status!=='pending')return;
  try{
    const p=s.products.find(p=>p.id===pkg.product_id);
    pkg.status='active';pkg.expires_at=expiryFor(p);
    for(const slotId of pkg.preferred_slot_ids||[]){
      const slot=s.slots.find(item=>item.id===slotId);
      if(!slot?.is_open||Date.parse(slot.starts_at)<=Date.now()||(slot.kind==='group')!==(p.kind==='group'))continue;
      saveAdminDemo(s,{slot_id:slotId,customer_id:pkg.customer_id,format:p.kind,status:'pending',package_id:pkg.id});
    }
    persist();
  }catch(error){demo=backup;throw error;}
}
export async function saveSlot(slot){
  if(isLive)return rpc('save_calendar_slot',{p_id:slot.id||null,p_start:slot.starts_at,p_kind:slot.kind,p_open:slot.is_open});
  const s=demoState(),start=Date.parse(slot.starts_at),previous=s.slots.find(x=>x.id===slot.id),end=start+(previous?Date.parse(previous.ends_at)-Date.parse(previous.starts_at):3600000);
  if(start<=Date.now())throw new Error('Choose a future date and time.');
  if(s.slots.some(x=>x.id!==slot.id && Date.parse(x.starts_at)<end && Date.parse(x.ends_at)>start))throw new Error('This overlaps another calendar slot.');
  const existing=s.slots.find(x=>x.id===slot.id);
  if(existing&&s.bookings.some(b=>b.slot_id===existing.id && holdsSlot(b.status))&&(existing.starts_at!==slot.starts_at||existing.kind!==slot.kind))throw new Error('Move or cancel existing bookings before changing the time or format.');
  const next={...slot,id:slot.id||crypto.randomUUID(),ends_at:new Date(end).toISOString(),capacity:slot.kind==='group'?6:1};
  if(existing)Object.assign(existing,next);else s.slots.push(next);persist();
}
export async function moveBooking(id,target){
  if(isLive)return rpc('move_booking',{p_booking:id,p_target:target});
  const s=demoState(),b=s.bookings.find(x=>x.id===id);
  if(!b||!holdsSlot(b.status))throw new Error('Booking is no longer active.');
  const backup=structuredClone(s),originalStatus=b.status;
  try{cancelDemo(s,id,true);const moved=bookDemo(s,b.package_id,target,b.customer_id);s.bookings=s.bookings.filter(x=>x.id!==moved.id);b.slot_id=target;b.status=originalStatus;b.credit_used=moved.credit_used;persist();}catch(error){demo=backup;throw error;}
}
export async function reserveDates(packageId,slotIds){
  if(isLive)return rpc('reserve_dates',{p_package:packageId,p_slots:slotIds});
  const s=demoState(),backup=structuredClone(s);
  try{for(const id of slotIds)bookDemo(s,packageId,id);persist();}catch(error){demo=backup;throw error;}
}

export async function adminSnapshot(){
  if(!isLive)return structuredClone(demoState());
  const slots=await rpc('admin_calendar_slots',{}); // Authorize before reading admin data.
  const [products,packages,bookings,profiles,guest_customers,guest_package_requests]=await Promise.all([
    request('/rest/v1/products?select=*&order=kind,sessions'),request('/rest/v1/customer_packages?select=*&order=created_at.desc'),
    request('/rest/v1/bookings?select=*&order=created_at.desc'),request('/rest/v1/profiles?select=*'),request('/rest/v1/guest_customers?select=*&order=name'),
    request('/rest/v1/guest_package_requests?select=*&order=created_at.desc').catch(error=>{if(['PGRST205','42P01'].includes(error.code))return [];throw error;}),
  ]);
  return {products,slots,packages,bookings,profiles,guest_customers,guest_package_requests};
}
export async function adminAddCustomer(name,email){
  const cleanName=name?.trim(),cleanEmail=email?.trim().toLowerCase()||null;
  if(!cleanName||cleanName.length>150)throw new Error('Enter the customer name.');
  if(cleanEmail)validateGuestContact(cleanName,cleanEmail);
  if(isLive)return rpc('admin_add_customer',{p_name:cleanName,p_email:cleanEmail});
  const s=demoState(),id=crypto.randomUUID(),now=new Date().toISOString();
  s.guest_customers.push({id,name:cleanName,email:cleanEmail,created_at:now,accepted_at:now});persist();return id;
}

async function resolveGuestRequestCustomer(values){
  if(!values?.guest_request_id)return values;
  let id;
  if(isLive)id=await rpc('admin_guest_request_customer',{p_request:values.guest_request_id});
  else{
    const s=demoState(),request=s.guest_package_requests.find(p=>p.id===values.guest_request_id&&!p.archived_at);
    if(!request)throw new Error('Guest request not found.');
    id=request.guest_customer_id;
    if(!id){id=crypto.randomUUID();s.guest_customers.push({id,name:request.name,email:request.email,created_at:new Date().toISOString(),accepted_at:request.accepted_at});request.guest_customer_id=id;persist();}
  }
  return {...values,guest_customer_id:id,guest_request_id:undefined};
}

export async function adminSaveBooking(values){
  values=await resolveGuestRequestCustomer(values);
  if(values.second_customer)values={...values,second_customer:await resolveGuestRequestCustomer(values.second_customer)};
  if(values.starts_at&&values.ends_at){
    if(isLive)return rpc('admin_save_timed_booking',{p_booking:values,p_start:values.starts_at,p_end:values.ends_at});
    const backup=structuredClone(demoState());
    try{
      resizeSessionDemo(demoState(),values.slot_id,values.starts_at,values.ends_at);persist();
      return await adminSaveBooking({...values,starts_at:null,ends_at:null});
    }catch(error){demo=backup;persist();throw error;}
  }
  if(values.guest_package_request_id||values.previous_guest_package_request_id){
    if(isLive)return rpc('admin_save_package_booking',{p_booking:values});
    const backup=structuredClone(demoState());
    try{
      let s=demoState();
      const old=s.bookings.find(b=>b.id===values.id),previous=s.guest_package_requests.find(p=>p.id===old?.guest_package_request_id);
      if(old?.guest_package_request_id){if(previous&&holdsSlot(old.status))previous.remaining++;old.guest_package_request_id=null;persist();}
      const result=await adminSaveBooking({...values,guest_package_request_id:null,previous_guest_package_request_id:null});
      s=demoState();
      if(values.guest_package_request_id){
        const pkg=s.guest_package_requests.find(p=>p.id===values.guest_package_request_id),product=s.products.find(p=>p.id===pkg?.product_id),slot=s.slots.find(p=>p.id===values.slot_id);
        if(!pkg||pkg.archived_at||pkg.status!=='active'||pkg.guest_customer_id!==values.guest_customer_id||values.customer_id||values.package_id)throw new Error('Choose an active package belonging to this customer.');
        if(product.kind!==values.format)throw new Error('Training format must match the selected package.');
        if(pkg.expires_at&&Date.parse(slot.starts_at)>=Date.parse(pkg.expires_at))throw new Error('Choose a date before the package expires.');
        if(pkg.remaining<1)throw new Error('This guest package has no sessions left.');
        const booking=s.bookings.find(b=>b.id===(Array.isArray(result)?result[0]:result));
        booking.guest_package_request_id=pkg.id;pkg.remaining--;persist();
      }
      return result;
    }catch(error){demo=backup;persist();throw error;}
  }
  if(values.second_customer){
    if(values.id||values.format!=='duo')throw new Error('Two customers can be added together only for a new Duo booking.');
    if(isLive)return rpc('admin_save_duo_booking',{p_slot:values.slot_id,p_first:{customer_id:values.customer_id,guest_customer_id:values.guest_customer_id,name:values.name,email:values.email},p_second:values.second_customer,p_status:values.status,p_package:values.package_id||null});
    const s=demoState(),backup=structuredClone(s);
    try{
      const first=saveAdminDemo(s,values);
      const second=saveAdminDemo(s,{...values,...values.second_customer,id:undefined,package_id:null,second_customer:undefined});
      persist();return [first,second];
    }catch(error){demo=backup;throw error;}
  }
  if(isLive)return rpc('admin_save_booking',{p_booking:values.id||null,p_slot:values.slot_id,p_customer:values.customer_id||null,p_guest:values.guest_customer_id||null,p_name:values.name||'',p_email:values.email||null,p_format:values.format,p_status:values.status,p_package:values.package_id||null});
  const id=saveAdminDemo(demoState(),values);persist();return id;
}
export async function adminConfirmBooking(id){
  if(isLive)return rpc('admin_confirm_booking',{p_booking:id});
  const b=demoState().bookings.find(b=>b.id===id);if(b?.status!=='pending')throw new Error('Only a pending booking can be confirmed.');b.status='confirmed';persist();
}
export async function adminDeleteBooking(id){if(isLive)return rpc('admin_delete_booking',{p_booking:id});const s=demoState(),b=s.bookings.find(b=>b.id===id),guest=s.guest_package_requests.find(p=>p.id===b?.guest_package_request_id);if(guest&&holdsSlot(b.status))guest.remaining++;deleteAdminDemo(s,id);restoreSessionLayoutsDemo(s);persist();}
export async function ensureAdminWeek(week){
  if(isLive){try{return await rpc('ensure_admin_week',{p_monday:week});}catch(error){if(/ensure_admin_week|schema cache/i.test(error.message))throw new Error('Apply 202611200004_hourly_availability.sql in the Supabase SQL Editor, then refresh to enable the full hourly calendar.');throw error;}}
  seedAdminWeek(demoState(),week);persist();
}

export async function rescheduleCustomerBooking(bookingId,targetId){
  if(isLive)return rpc('customer_reschedule_booking',{p_booking:bookingId,p_target:targetId});
  rescheduleCustomerDemo(demoState(),bookingId,targetId);persist();
}

export async function requestGuestPackage({token,name,email,productId,slotIds}){
  const contact=validateGuestContact(name,email);
  if(isLive){
    await request('/rest/v1/rpc/request_guest_package','POST',{p_token:token,p_name:contact.name,p_email:contact.email,p_product:productId,p_slots:slotIds},false);
    try{await sendAccountSetupEmail(contact.name,contact.email);}
    catch(error){error.message=`Your package request is saved, but the account email could not be sent. ${error.message} Please retry with the same details; your request will not be duplicated.`;throw error;}
    return;
  }
  const s=demoState();
  if(s.guest_package_requests.some(r=>r.request_token===token))return;
  validatePreferredDates(s.products.find(p=>p.id===productId),slotIds,s.slots.map(slot=>({...slot,reserved:requestedSlotOccupancy(s,slot.id)})),s.bookings,'guest-request');
  s.guest_package_requests.push({id:crypto.randomUUID(),request_token:token,...contact,product_id:productId,preferred_slot_ids:[...slotIds],preferred_slot_requested_at:Object.fromEntries(slotIds.map(id=>[id,new Date().toISOString()])),status:'pending',created_at:new Date().toISOString()});persist();
}

export async function deletePackage(id,isGuest=false){
  if(isLive)return rpc('admin_delete_package',{p_package:id,p_guest:isGuest});
  const s=demoState();
  if(isGuest){
    const pkg=s.guest_package_requests.find(p=>p.id===id);
    if(!pkg)return;
    if(!pkg.guest_customer_id&&!pkg.archived_at){pkg.guest_customer_id=crypto.randomUUID();s.guest_customers.push({id:pkg.guest_customer_id,name:pkg.name,email:pkg.email,accepted_at:pkg.accepted_at,origin:'guest',created_at:pkg.created_at});}
    const guest=s.guest_customers.find(c=>c.id===pkg.guest_customer_id);if(guest)guest.origin='guest';
    s.bookings=s.bookings.filter(b=>b.guest_package_request_id!==id);
    s.guest_package_requests=s.guest_package_requests.filter(p=>p.id!==id);
  }else{s.bookings=s.bookings.filter(b=>b.package_id!==id);s.packages=s.packages.filter(p=>p.id!==id);}
  restoreSessionLayoutsDemo(s);persist();
}

export async function rejectPackage(id,isGuest=false){
  if(isLive)return rpc('admin_reject_package',{p_package:id,p_guest:isGuest});
  const s=demoState(),pkg=(isGuest?s.guest_package_requests:s.packages).find(p=>p.id===id);
  if(!pkg)throw new Error('Package request not found.');
  if(pkg.status==='rejected')return;
  if(pkg.status!=='pending')throw new Error('Only pending package requests can be rejected.');
  pkg.status='rejected';pkg.rejected_at=new Date().toISOString();persist();
}

export async function activateGuestPackage(id){
  if(isLive)return rpc('activate_guest_package',{p_request:id});
  const s=demoState(),backup=structuredClone(s),request=s.guest_package_requests.find(p=>p.id===id);
  if(!request)throw new Error('Guest request not found.');
  if(request.status==='active')return;
  if(request.status!=='pending')throw new Error('This request is no longer pending.');
  try{
    const p=s.products.find(p=>p.id===request.product_id),guestId=request.guest_customer_id||crypto.randomUUID();
    if(!request.guest_customer_id)s.guest_customers.push({id:guestId,name:request.name,email:request.email,created_at:new Date().toISOString()});
    Object.assign(request,{status:'active',guest_customer_id:guestId,remaining:p.sessions,expires_at:expiryFor(p)});
    for(const slotId of request.preferred_slot_ids||[]){
      const slot=s.slots.find(item=>item.id===slotId);
      if(!slot?.is_open||Date.parse(slot.starts_at)<=Date.now()||(slot.kind==='group')!==(p.kind==='group'))continue;
      const bookingId=saveAdminDemo(s,{slot_id:slotId,guest_customer_id:guestId,name:request.name,email:request.email,format:p.kind,status:'pending'});
      s.bookings.find(b=>b.id===bookingId).guest_package_request_id=id;request.remaining--;
      if(request.remaining<0)throw new Error('This guest package has no sessions left.');
    }
    persist();
  }catch(error){demo=backup;throw error;}
}

export async function markCustomersSeen(){
  if(isLive)return rpc('admin_mark_customers_seen',{});
  const s=demoState(),now=new Date().toISOString();
  for(const customer of [...s.profiles,...s.guest_customers,...s.guest_package_requests]){
    if(customer.role!=='admin'&&!customer.archived_at&&!customer.accepted_at)customer.accepted_at=now;
  }
  persist();
}

export async function acceptCustomer(type,id){
  if(isLive)return rpc('admin_accept_customer',{p_type:type,p_id:id});
  const s=demoState(),list=type==='account'?s.profiles:type==='request'?s.guest_package_requests:type==='guest'?s.guest_customers:null;
  const customer=list?.find(c=>c.id===id);
  if(!customer||customer.role==='admin')throw new Error('Customer not found.');
  customer.accepted_at ||= new Date().toISOString();
  if(type==='request'){
    const linked=s.guest_customers.find(c=>c.id===customer.guest_customer_id);if(linked)linked.accepted_at=customer.accepted_at;
  }else if(type==='guest')for(const request of s.guest_package_requests.filter(p=>p.guest_customer_id===id))request.accepted_at=customer.accepted_at;
  persist();
}

export async function removeCustomer(type,id){
  if(isLive)return rpc('admin_remove_customer',{p_type:type,p_id:id});
  const s=demoState(),list=type==='account'?s.profiles:type==='guest'?s.guest_customers:type==='request'?s.guest_package_requests:null;
  const customer=list?.find(p=>p.id===id);
  if(!customer||customer.role==='admin')throw new Error('Customer not found.');
  const at=new Date().toISOString();customer.archived_at ||= at;
  if(type==='account'){customer.auth_user_id=null;customer.login_deleted_at ||= at;}
  const guestId=type==='guest'?id:type==='request'?customer.guest_customer_id:null;
  if(guestId){const guest=s.guest_customers.find(p=>p.id===guestId);if(guest)guest.archived_at ||= at;for(const request of s.guest_package_requests.filter(p=>p.guest_customer_id===guestId))request.archived_at ||= at;}
  if(type==='account')for(const pkg of s.packages.filter(p=>p.customer_id===id&&p.status==='pending'))pkg.requests_cancelled_at ||= at;
  else for(const request of s.guest_package_requests.filter(p=>p.status==='pending'&&(p.id===(type==='request'?id:null)||guestId&&p.guest_customer_id===guestId)))request.status='cancelled';
  for(const booking of s.bookings.filter(b=>holdsSlot(b.status)&&(type==='account'?b.customer_id===id:guestId&&b.guest_customer_id===guestId)&&Date.parse(s.slots.find(slot=>slot.id===b.slot_id)?.starts_at)>Date.now())){
    const guestPackage=s.guest_package_requests.find(p=>p.id===booking.guest_package_request_id);
    cancelDemo(s,booking.id,true);if(guestPackage)guestPackage.remaining++;
  }
  persist();
}
