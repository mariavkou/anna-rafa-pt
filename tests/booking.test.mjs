import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS, createDemo, bookDemo, cancelDemo, expiryFor, zurichInstant, dayKey, availableCredits, saveAdminDemo, deleteAdminDemo, holdsSlot, seedAdminWeek, adminWeekCells, monday, addDays, timeLabel } from '../src/booking/model.js';
const now=Date.parse('2026-11-20T08:00:00Z');
function fixture(kind='online',sessions=10){
 const state=createDemo(new Date(now));
 const p=state.products.find(p=>p.kind===kind&&p.sessions===sessions);
 state.packages.push({id:'package',customer_id:'demo-customer',product_id:p.id,status:'active',remaining:p.sessions,expires_at:expiryFor(p,new Date(now))});
 const slot=state.slots.find(s=>Date.parse(s.starts_at)>now+86400000&&(kind==='group'?s.kind==='group':s.kind==='personal'));
 return {state,pkg:state.packages[0],slot};
}
test('all advertised format prices are represented',()=>{
 assert.equal(PRODUCTS.length,12);assert.equal(PRODUCTS.find(p=>p.id==='duo-10').price,1800);assert.equal(PRODUCTS.find(p=>p.id==='online-10-member').price,750);assert.equal(PRODUCTS.find(p=>p.id==='group-20').price,560);
});
test('Zurich times remain correct in winter and summer',()=>{
 assert.equal(zurichInstant('2026-11-20','12:00'),'2026-11-20T11:00:00.000Z');
 assert.equal(zurichInstant('2026-07-20','12:00'),'2026-07-20T10:00:00.000Z');
 assert.equal(dayKey('2026-11-20T23:30:00Z'),'2026-11-21');
});
test('nonexistent daylight-saving time is rejected',()=>{assert.throws(()=>zurichInstant('2027-03-28','02:30'),/clocks change/);});
test('package expiry clamps to the last day of the month',()=>{assert.equal(expiryFor({validity_months:3},new Date('2026-11-30T10:00Z')),'2027-02-28T10:00:00.000Z');});
test('personal reservation deducts exactly one credit',()=>{const {state,pkg,slot}=fixture();bookDemo(state,pkg.id,slot.id,undefined,now);assert.equal(pkg.remaining,9);assert.equal(state.bookings.length,1);});
test('personal and Duo compete for the same appointment',()=>{
 const {state,pkg,slot}=fixture();bookDemo(state,pkg.id,slot.id,undefined,now);
 state.packages.push({id:'duo',customer_id:'other',product_id:'duo-10',status:'active',remaining:10});
 assert.throws(()=>bookDemo(state,'duo',slot.id,'other',now),/fully booked/);assert.equal(state.packages[1].remaining,10);
});
test('Duo uses one credit and one slot for both people',()=>{const {state,pkg,slot}=fixture('duo');bookDemo(state,pkg.id,slot.id,undefined,now);assert.equal(pkg.remaining,9);assert.equal(state.bookings.length,1);});
test('group capacity is six and each customer can book only once',()=>{
 const {state,pkg,slot}=fixture('group');bookDemo(state,pkg.id,slot.id,undefined,now);
 assert.throws(()=>bookDemo(state,pkg.id,slot.id,undefined,now),/already booked/);
 for(let i=1;i<=6;i++){const user=`customer-${i}`;state.packages.push({id:user,customer_id:user,product_id:'group-10',status:'active',remaining:10});if(i<6)bookDemo(state,user,slot.id,user,now);else assert.throws(()=>bookDemo(state,user,slot.id,user,now),/fully booked/);}
 assert.equal(state.bookings.length,6);
});
test('wrong package, inactive package, expired package, foreign owner and blocked times are rejected',()=>{
 const {state,pkg,slot}=fixture();const group=state.slots.find(s=>s.kind==='group'&&Date.parse(s.starts_at)>now);
 assert.throws(()=>bookDemo(state,pkg.id,group.id,undefined,now),/no longer available/);
 assert.throws(()=>bookDemo(state,pkg.id,slot.id,'another-customer',now),/active package/);
 pkg.status='pending';assert.throws(()=>bookDemo(state,pkg.id,slot.id,undefined,now),/active package/);pkg.status='active';
 pkg.expires_at=new Date(now-1).toISOString();assert.equal(availableCredits(pkg,now),false);assert.throws(()=>bookDemo(state,pkg.id,slot.id,undefined,now),/active package/);
 pkg.expires_at=null;slot.is_open=false;assert.throws(()=>bookDemo(state,pkg.id,slot.id,undefined,now),/no longer available/);
});
test('reservations cannot be made after package expiry',()=>{const {state,pkg,slot}=fixture();pkg.expires_at=new Date(Date.parse(slot.starts_at)-1).toISOString();assert.throws(()=>bookDemo(state,pkg.id,slot.id,undefined,now),/before your package expires/);});
test('early cancellation returns credit once',()=>{const {state,pkg,slot}=fixture();const b=bookDemo(state,pkg.id,slot.id,undefined,now);assert.equal(cancelDemo(state,b.id,false,now),true);assert.equal(pkg.remaining,10);assert.throws(()=>cancelDemo(state,b.id,false,now),/already been cancelled/);});
test('late customer cancellation is blocked while admin cancellation returns the credit',()=>{
 const {state,pkg,slot}=fixture();const b=bookDemo(state,pkg.id,slot.id,undefined,now);b.status='confirmed';
 assert.throws(()=>cancelDemo(state,b.id,false,Date.parse(slot.starts_at)-3600000),/24 hours/);assert.equal(pkg.remaining,9);assert.equal(b.status,'confirmed');
 assert.equal(cancelDemo(state,b.id,true,Date.parse(slot.starts_at)-3600000),true);assert.equal(pkg.remaining,10);
});
test('example slots never overlap and past bookings are rejected',()=>{
 const s=createDemo(new Date(now)).slots.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
 for(let i=1;i<s.length;i++)assert.ok(Date.parse(s[i].starts_at)>=Date.parse(s[i-1].ends_at));
 const {state,pkg}=fixture();assert.throws(()=>bookDemo(state,pkg.id,state.slots[0].id,undefined,now),/no longer available/);
});
test('local API reuses a package and atomically rolls back multiple dates when one conflicts',async()=>{
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const api=await import('../src/booking/api.js');
 const id=await api.selectPackage('online-10');assert.equal(await api.selectPackage('online-10'),id);
 const data=await api.snapshot(),dates=data.slots.filter(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000);
 await api.reserveDates(id,[dates[0].id]);
 await assert.rejects(()=>api.reserveDates(id,[dates[1].id,dates[0].id]),/already booked/);
 const after=await api.snapshot();assert.equal(after.bookings.length,1);assert.equal(after.packages[0].remaining,9);
 await api.moveBooking(after.bookings[0].id,dates[2].id);const moved=await api.snapshot();assert.equal(moved.bookings[0].slot_id,dates[2].id);assert.equal(moved.packages[0].remaining,9);
 await api.cancelBooking(moved.bookings[0].id,true);assert.equal((await api.snapshot()).packages[0].remaining,10);
});

test('admin can create a named customer without an account and confirm without changing capacity',()=>{
 const {state,slot}=fixture();
 const id=saveAdminDemo(state,{slot_id:slot.id,format:'duo',status:'pending',name:'Maria & Alex',email:'maria@example.com'},now);
 const booking=state.bookings.find(b=>b.id===id);
 assert.equal(state.guest_customers[0].name,'Maria & Alex');assert.equal(booking.package_id,null);assert.equal(booking.credit_used,false);assert.equal(booking.customer_id,null);
 assert.equal(state.bookings.filter(b=>holdsSlot(b.status)).length,1);
 booking.status='confirmed';assert.equal(state.bookings.filter(b=>holdsSlot(b.status)).length,1);
});
test('pending manual bookings block customer reservations and editing does not duplicate guest records',()=>{
 const {state,pkg,slot}=fixture();const id=saveAdminDemo(state,{slot_id:slot.id,format:'person',status:'pending',name:'Maria'},now);
 assert.throws(()=>bookDemo(state,pkg.id,slot.id,undefined,now),/fully booked/);
 const b=state.bookings[0],target=state.slots.find(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.parse(slot.starts_at));
 saveAdminDemo(state,{...b,slot_id:target.id,name:'Maria Updated',status:'confirmed'},now);
 assert.equal(state.bookings.length,1);assert.equal(state.guest_customers.length,1);assert.equal(state.guest_customers[0].name,'Maria Updated');
 assert.equal(state.bookings[0].slot_id,target.id);deleteAdminDemo(state,id);assert.equal(state.bookings.length,0);
});
test('admin editing and deleting a package booking allocates and returns credit exactly once',()=>{
 const {state,pkg,slot}=fixture();
 const id=saveAdminDemo(state,{customer_id:'demo-customer',package_id:pkg.id,slot_id:slot.id,format:'online',status:'pending'},now);
 assert.equal(pkg.remaining,9);
 saveAdminDemo(state,{...state.bookings[0],status:'confirmed'},now);assert.equal(pkg.remaining,9);
 deleteAdminDemo(state,id);assert.equal(pkg.remaining,10);assert.throws(()=>deleteAdminDemo(state,id),/not found/);assert.equal(pkg.remaining,10);
});
test('failed admin edits leave credits, guests, and bookings unchanged',()=>{
 const {state,pkg,slot}=fixture();const b=bookDemo(state,pkg.id,slot.id,undefined,now),before=structuredClone(state);
 assert.throws(()=>saveAdminDemo(state,{...b,format:'group',status:'confirmed'},now),/training format/);
 assert.deepEqual(state,before);
 saveAdminDemo(state,{slot_id:slot.id,format:'person',status:'confirmed',name:'Second customer'},now);
 const full=structuredClone(state);
 assert.throws(()=>saveAdminDemo(state,{slot_id:slot.id,format:'person',status:'confirmed',name:'Third customer'},now),/fully booked/);
 assert.deepEqual(state,full);
});
test('pending booking cancellations obey the exact 24-hour cutoff',()=>{
 const {state,pkg,slot}=fixture();const b=bookDemo(state,pkg.id,slot.id,undefined,now);
 assert.throws(()=>cancelDemo(state,b.id,false,Date.parse(slot.starts_at)-86400000+1),/24 hours/);
 assert.equal(b.status,'pending');assert.equal(pkg.remaining,9);
 assert.equal(cancelDemo(state,b.id,false,Date.parse(slot.starts_at)-86400000),true);assert.equal(pkg.remaining,10);
});
test('group capacity includes manually entered and pending customers',()=>{
 const {state,pkg,slot}=fixture('group');
 for(let i=0;i<6;i++)saveAdminDemo(state,{slot_id:slot.id,format:'group',status:i%2?'confirmed':'pending',name:`Guest ${i}`},now);
 assert.throws(()=>saveAdminDemo(state,{slot_id:slot.id,format:'group',status:'confirmed',name:'Seventh guest'},now),/fully booked/);
 assert.throws(()=>bookDemo(state,pkg.id,slot.id,undefined,now),/fully booked/);assert.equal(state.guest_customers.length,6);
});
test('customer snapshots hide guest identities while admin snapshots expose the roster',async()=>{
 const api=await import('../src/booking/api.js');const before=await api.adminSnapshot();
 const free=before.slots.find(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000&&!before.bookings.some(b=>b.slot_id===s.id&&holdsSlot(b.status)));
 const id=await api.adminSaveBooking({slot_id:free.id,format:'person',status:'pending',name:'Private Guest'});
 const publicData=await api.snapshot(),adminData=await api.adminSnapshot();
 assert.equal(publicData.guest_customers,undefined);assert.ok(!publicData.bookings.some(b=>b.id===id));assert.equal(publicData.slots.find(s=>s.id===free.id).reserved,1);
 assert.ok(adminData.guest_customers.some(c=>c.name==='Private Guest'));
 await api.adminConfirmBooking(id);assert.equal((await api.adminSnapshot()).bookings.find(b=>b.id===id).status,'confirmed');
 await api.adminDeleteBooking(id);assert.ok(!(await api.adminSnapshot()).bookings.some(b=>b.id===id));
});

test('admin default week has 84 hourly starts from 09:00 to 20:00, including weekends',()=>{
 const week=addDays(monday(new Date(now)),7),state={slots:[]};seedAdminWeek(state,week,now);
 assert.equal(state.slots.length,84);
 for(let day=0;day<7;day++){
  const slots=state.slots.filter(s=>dayKey(s.starts_at)===addDays(week,day));
  assert.equal(slots.length,12);assert.equal(timeLabel(slots[0].starts_at),'09:00');assert.equal(timeLabel(slots.at(-1).starts_at),'20:00');assert.equal(timeLabel(slots.at(-1).ends_at),'21:00');
 }
 const before=structuredClone(state);seedAdminWeek(state,week,now);assert.deepEqual(state,before);
});
test('default hours preserve existing blocked slots, group classes and off-hour appointments',()=>{
 const week=addDays(monday(new Date(now)),7),starts=zurichInstant(week,'09:00');
 const blocked={id:'blocked',starts_at:starts,ends_at:new Date(Date.parse(starts)+3600000).toISOString(),kind:'personal',capacity:1,is_open:false};
 const group={id:'group',starts_at:zurichInstant(week,'12:00'),ends_at:zurichInstant(week,'13:00'),kind:'group',capacity:6,is_open:true};
 const custom={id:'custom',starts_at:zurichInstant(week,'16:30'),ends_at:zurichInstant(week,'17:30'),kind:'personal',capacity:1,is_open:true};
 const state={slots:[blocked,group,custom]};seedAdminWeek(state,week,now);
 assert.deepEqual(state.slots.find(s=>s.id==='blocked'),blocked);assert.deepEqual(state.slots.find(s=>s.id==='group'),group);
 assert.ok(!state.slots.some(s=>timeLabel(s.starts_at)==='16:00'&&dayKey(s.starts_at)===week));
 assert.ok(!state.slots.some(s=>timeLabel(s.starts_at)==='17:00'&&dayKey(s.starts_at)===week));
});
test('past admin hours are visible but never published as available',()=>{
 const week=monday(new Date(now)),state={slots:[]};seedAdminWeek(state,week,now);
 assert.ok(state.slots.every(s=>Date.parse(s.starts_at)>now));
 const cells=adminWeekCells(state.slots,week,now);assert.equal(cells.length,84);
 assert.ok(cells.filter(s=>s.placeholder).every(s=>s.past&&!s.is_open));
});

test('fixed group hours have six places and are not offered for personal appointments',()=>{
 const week=addDays(monday(new Date(now)),7),state={slots:[],bookings:[]};seedAdminWeek(state,week,now);
 const groups=state.slots.filter(s=>s.kind==='group');assert.equal(groups.length,5);
 assert.deepEqual(groups.map(s=>[dayKey(s.starts_at),timeLabel(s.starts_at),s.capacity]),[[week,'12:00',6],[week,'18:00',6],[addDays(week,2),'12:00',6],[addDays(week,4),'12:00',6],[addDays(week,4),'17:00',6]]);
});
test('old empty personal defaults become groups; booked and blocked slots stay intact',()=>{
 const week=addDays(monday(new Date(now)),7);
 const make=(id,day,hour,open=true)=>({id,starts_at:zurichInstant(addDays(week,day),hour),ends_at:new Date(Date.parse(zurichInstant(addDays(week,day),hour))+3600000).toISOString(),kind:'personal',capacity:1,is_open:open});
 const state={slots:[make('empty',0,'12:00'),make('booked',0,'18:00'),make('blocked',2,'12:00',false)],bookings:[{slot_id:'booked',status:'pending'}]};
 seedAdminWeek(state,week,now);assert.equal(state.slots.find(s=>s.id==='empty').kind,'group');assert.equal(state.slots.find(s=>s.id==='empty').capacity,6);
 assert.equal(state.slots.find(s=>s.id==='booked').kind,'personal');assert.equal(state.slots.find(s=>s.id==='blocked').kind,'personal');assert.equal(state.slots.find(s=>s.id==='blocked').is_open,false);
});

test('customer package summaries distinguish reservations, usable credits and history', async()=>{
 const {packageSummary}=await import('../src/booking/customerSummary.js');
 const future={id:'future',starts_at:new Date(now+86400000).toISOString()};
 const past={id:'past',starts_at:new Date(now-86400000).toISOString()};
 const pkg={id:'pkg',status:'active',remaining:0};
 const bookings=[{id:'a',package_id:'pkg',slot_id:'future',status:'pending'},{id:'b',package_id:'pkg',slot_id:'past',status:'confirmed'},{id:'c',package_id:'pkg',slot_id:'future',status:'cancelled'},{id:'other',package_id:'other',slot_id:'future',status:'confirmed'}];
 let summary=packageSummary(pkg,bookings,[future,past],now);
 assert.equal(summary.current,true);assert.equal(summary.upcoming.length,1);assert.equal(summary.available,0);assert.equal(summary.dates.length,3);assert.equal(summary.label,'Fully scheduled');
 summary=packageSummary(pkg,bookings.filter(b=>b.id!=='a'),[future,past],now);
 assert.equal(summary.current,false);assert.equal(summary.label,'Used up');
 summary=packageSummary({...pkg,remaining:5,expires_at:new Date(now-1).toISOString()},[],[],now);
 assert.equal(summary.expired,true);assert.equal(summary.current,false);assert.equal(summary.available,0);
 summary=packageSummary({...pkg,remaining:5,status:'pending'},[],[],now);
 assert.equal(summary.pending,true);assert.equal(summary.current,false);assert.equal(summary.available,0);
 summary=packageSummary({...pkg,remaining:5},[{package_id:'pkg',slot_id:'missing',status:'confirmed'}],[],now);
 assert.equal(summary.current,true);assert.equal(summary.upcoming.length,0);assert.equal(summary.available,5);
});

test('customer profile counts completed, scheduled and unscheduled sessions separately',async()=>{
 const {customerPackageProgress}=await import('../src/booking/customerProfile.js');
 const slots=[{id:'past',ends_at:new Date(now-1).toISOString()},{id:'future',ends_at:new Date(now+86400000).toISOString()}];
 const pkg={id:'p',status:'active',remaining:3};
 const bookings=[{package_id:'p',slot_id:'past',status:'confirmed'},{package_id:'p',slot_id:'past',status:'cancelled',credit_used:true},{package_id:'p',slot_id:'past',status:'pending'},{package_id:'p',slot_id:'future',status:'pending'},{package_id:'p',slot_id:'future',status:'confirmed'},{package_id:'other',slot_id:'past',status:'confirmed'}];
 assert.deepEqual(customerPackageProgress(pkg,bookings,slots,now),{completed:1,scheduled:2,unscheduled:3,remaining:5,expired:false});
 assert.equal(customerPackageProgress({...pkg,remaining:0},bookings,slots,now).remaining,2);
});

test('customer calendar shows own group and personal bookings above capacity and availability states',async()=>{
 const {customerSlotState,packageForSlot}=await import('../src/booking/customerProfile.js');
 const group={id:'g',starts_at:new Date(now+86400000).toISOString(),kind:'group',capacity:6,reserved:6,is_open:true};
 const personal={...group,id:'p',kind:'personal',capacity:1,reserved:1};
 const bookings=[{slot_id:'g',customer_id:'me',status:'pending'},{slot_id:'p',customer_id:'me',status:'confirmed'}];
 assert.equal(customerSlotState(group,bookings,'me',now),'own');assert.equal(customerSlotState(personal,bookings,'me',now),'own');
 assert.equal(customerSlotState(group,bookings,'other',now),'unavailable');
 assert.equal(customerSlotState({...group,reserved:5},bookings,'other',now),'available');
 assert.equal(customerSlotState({...group,reserved:0,is_open:false},[], 'me',now),'unavailable');
 assert.equal(customerSlotState({...group,reserved:0,starts_at:new Date(now-1).toISOString()},[], 'me',now),'unavailable');
 const packages=[{id:'online',product_id:'online-10',status:'active',remaining:2},{id:'group',product_id:'group-10',status:'active',remaining:3}];
 assert.equal(packageForSlot(group,packages,PRODUCTS,'online',now).id,'group');
 assert.equal(packageForSlot(personal,packages,PRODUCTS,'group',now).id,'online');
 assert.equal(packageForSlot(group,[{...packages[1],remaining:0}],PRODUCTS,'',now),undefined);
 assert.equal(packageForSlot(group,[{...packages[1],expires_at:new Date(now+1000).toISOString()}],PRODUCTS,'',now),undefined);
});

test('preferred package dates allow none and reject duplicate, excessive, full and incompatible dates',async()=>{
 const {validatePreferredDates}=await import('../src/booking/packageRequests.js');
 const product=PRODUCTS.find(p=>p.id==='online-5');
 const slot={id:'a',starts_at:new Date(now+86400000).toISOString(),kind:'personal',capacity:1,is_open:true};
 assert.doesNotThrow(()=>validatePreferredDates(product,[],[],[],'me',now));
 assert.doesNotThrow(()=>validatePreferredDates(product,['a'],[slot],[],'me',now));
 assert.throws(()=>validatePreferredDates(product,['a','a'],[slot],[],'me',now),/once/);
 assert.throws(()=>validatePreferredDates(product,Array.from({length:6},(_,i)=>String(i)),[],[],'me',now),/no more/);
 assert.throws(()=>validatePreferredDates(product,['a'],[{...slot,kind:'group'}],[],'me',now),/future date/);
 assert.throws(()=>validatePreferredDates(product,['a'],[{...slot,is_open:false}],[],'me',now),/future date/);
 assert.throws(()=>validatePreferredDates(product,['a'],[{...slot,reserved:1}],[],'me',now),/fully booked/);
 assert.throws(()=>validatePreferredDates(PRODUCTS.find(p=>p.kind==='group'),['a'],[{...slot,kind:'group',capacity:6}],[{slot_id:'a',customer_id:'me',status:'pending'}],'me',now),/already have/);
});

test('preview package requests remain pending until admin approves dates and credits atomically',async()=>{
 const previous=globalThis.localStorage;
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?package-request-test');
  const initial=await api.snapshot();
  const dates=initial.slots.filter(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000).slice(0,2);
  const id=await api.requestPackageWithDates('online-5',dates.map(s=>s.id));
  let state=await api.adminSnapshot(),pkg=state.packages.find(p=>p.id===id);
  assert.equal(pkg.status,'pending');assert.equal(pkg.remaining,5);assert.equal(state.bookings.length,0);
  assert.equal(await api.requestPackageWithDates('online-5',dates.map(s=>s.id)),id);
  await api.saveSlot({...dates[1],is_open:false});
  await assert.rejects(()=>api.activatePackage(id),/open future/);
  state=await api.adminSnapshot();assert.equal(state.packages.find(p=>p.id===id).status,'pending');assert.equal(state.bookings.length,0);
  await api.saveSlot({...dates[1],is_open:true});
  await api.activatePackage(id);await api.activatePackage(id);
  state=await api.adminSnapshot();pkg=state.packages.find(p=>p.id===id);
  assert.equal(pkg.status,'active');assert.equal(pkg.remaining,3);assert.equal(state.bookings.filter(b=>b.package_id===id&&b.status==='confirmed').length,2);
  const later=await api.requestPackageWithDates('online-20',[]);await api.activatePackage(later);
  assert.equal((await api.adminSnapshot()).packages.find(p=>p.id===later).remaining,20);
 }finally{globalThis.localStorage=previous;}
});

test('booking calendar enables only available slots matching the selected package format',async()=>{
 const {customerBookingSlotState}=await import('../src/booking/customerProfile.js');
 const groupProduct=PRODUCTS.find(p=>p.kind==='group'),personalProduct=PRODUCTS.find(p=>p.kind==='online');
 const personal={id:'p',starts_at:new Date(now+86400000).toISOString(),kind:'personal',capacity:1,is_open:true,reserved:0};
 const group={...personal,id:'g',kind:'group',capacity:6};
 for(const kind of ['online','person','duo']){
  const product=PRODUCTS.find(p=>p.kind===kind);
  assert.equal(customerBookingSlotState(personal,[],'me',product,now),'available');
  assert.equal(customerBookingSlotState(group,[],'me',product,now),'unavailable');
 }
 assert.equal(customerBookingSlotState(group,[],'me',groupProduct,now),'available');
 assert.equal(customerBookingSlotState(personal,[],'me',groupProduct,now),'unavailable');
 assert.equal(customerBookingSlotState({...group,reserved:5},[],'me',groupProduct,now),'available');
 assert.equal(customerBookingSlotState({...group,reserved:6},[],'me',groupProduct,now),'unavailable');
 assert.equal(customerBookingSlotState({...personal,starts_at:new Date(now-1).toISOString()},[],'me',personalProduct,now),'unavailable');
 assert.equal(customerBookingSlotState({...personal,reserved:1},[],'me',personalProduct,now),'unavailable');
 assert.equal(customerBookingSlotState(personal,[{slot_id:'p',customer_id:'me',status:'confirmed'}],'me',personalProduct,now),'unavailable');
});

test('calendar identifies saved package date requests only for the owning customer and pending packages',async()=>{
 const {pendingPackageForSlot}=await import('../src/booking/customerProfile.js');
 const pkg={id:'request',customer_id:'me',status:'pending',preferred_slot_ids:['date']};
 assert.equal(pendingPackageForSlot('date',[pkg],'me')?.id,'request');
 assert.equal(pendingPackageForSlot('date',[pkg],'other'),undefined);
 assert.equal(pendingPackageForSlot('other-date',[pkg],'me'),undefined);
 assert.equal(pendingPackageForSlot('date',[{...pkg,status:'active'}],'me'),undefined);
 assert.equal(pendingPackageForSlot('date',[{...pkg,preferred_slot_ids:undefined}],'me'),undefined);
});

test('admin calendar includes pending dates from all customers without adding held capacity',async()=>{
 const {pendingPackagesForSlot}=await import('../src/booking/customerProfile.js');
 const packages=[{id:'a',customer_id:'one',status:'pending',preferred_slot_ids:['date']},{id:'b',customer_id:'two',status:'pending',preferred_slot_ids:['date','other']},{id:'c',status:'active',preferred_slot_ids:['date']},{id:'d',status:'pending'}];
 assert.deepEqual(pendingPackagesForSlot('date',packages).map(p=>p.id),['a','b']);
 assert.deepEqual(pendingPackagesForSlot('other',packages).map(p=>p.id),['b']);
 assert.deepEqual(pendingPackagesForSlot('missing',packages),[]);
 assert.equal(packages[0].status,'pending');
});

test('separate activation keeps dates pending until each confirmation without charging twice',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
 try{
  const api=await import('../src/booking/api.js?separate-review-test');
  const state=await api.snapshot(),dates=state.slots.filter(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000).slice(0,2);
  const id=await api.requestPackageWithDates('online-5',dates.map(s=>s.id));
  await api.activatePackageForReview(id);await api.activatePackageForReview(id);
  let result=await api.adminSnapshot();
  assert.equal(result.packages.find(p=>p.id===id).remaining,3);
  assert.equal(result.bookings.length,2);assert.ok(result.bookings.every(b=>b.status==='pending'));
  await api.adminConfirmBooking(result.bookings[0].id);
  result=await api.adminSnapshot();assert.equal(result.bookings.filter(b=>b.status==='confirmed').length,1);assert.equal(result.packages.find(p=>p.id===id).remaining,3);
 }finally{globalThis.localStorage=previous;}
});

 test('admin personal and duo slots allow two customers and reject a third',()=>{
  const {state,slot,pkg}=fixture();
  saveAdminDemo(state,{slot_id:slot.id,customer_id:'demo-customer',package_id:pkg.id,format:'online',status:'pending'},now);
  const second=saveAdminDemo(state,{slot_id:slot.id,format:'duo',status:'confirmed',name:'Second customer'},now);
  assert.equal(state.bookings.filter(b=>holdsSlot(b.status)).length,2);
  assert.throws(()=>saveAdminDemo(state,{slot_id:slot.id,format:'person',status:'confirmed',name:'Third'},now),/fully booked/);
  cancelDemo(state,second,true,now);
  assert.doesNotThrow(()=>saveAdminDemo(state,{slot_id:slot.id,format:'person',status:'confirmed',name:'Replacement'},now));
 });

test('admin Duo pair saves two customers for one package credit and rolls back invalid pairs',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?duo-pair-test');
  const pkg=await api.selectPackage('duo-10'),state=await api.snapshot();
  const slot=state.slots.find(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000);
  const first={slot_id:slot.id,format:'duo',status:'confirmed',customer_id:'demo-customer',package_id:pkg};
  await assert.rejects(()=>api.adminSaveBooking({...first,second_customer:{customer_id:null,guest_customer_id:null,name:'',email:''}}),/customer name/);
  let after=await api.adminSnapshot();assert.equal(after.bookings.length,0);assert.equal(after.packages.find(p=>p.id===pkg).remaining,10);
  const ids=await api.adminSaveBooking({...first,second_customer:{customer_id:null,guest_customer_id:null,name:'Duo partner',email:''}});
  after=await api.adminSnapshot();assert.equal(ids.length,2);assert.equal(after.bookings.length,2);assert.equal(after.packages.find(p=>p.id===pkg).remaining,9);
  await assert.rejects(()=>api.adminSaveBooking({...first,customer_id:null,package_id:null,name:'Third customer'}),/fully booked/);
 }finally{globalThis.localStorage=previous;}
});

test('requested package counts separate proposed dates from available sessions',async()=>{
 const {customerPackageProgress,customerCalendarState}=await import('../src/booking/customerProfile.js');
 const pkg={id:'p',customer_id:'me',status:'pending',remaining:10,preferred_slot_ids:['a','b','a']};
 const progress=customerPackageProgress(pkg,[],[],now);
 assert.equal(progress.completed,0);assert.equal(progress.scheduled,2);assert.equal(progress.unscheduled,8);assert.equal(progress.remaining,10);
 const slot={id:'a',kind:'group',starts_at:new Date(now+86400000).toISOString(),is_open:true,capacity:6,reserved:6};
 assert.equal(customerCalendarState(slot,[],[pkg],'me',now),'own');
 assert.equal(customerCalendarState(slot,[],[{...pkg,product_id:'group-10',preferred_slot_ids:[]}],'me',now),'unavailable');
 assert.equal(customerCalendarState({...slot,reserved:5},[],[{...pkg,product_id:'group-10',preferred_slot_ids:[]}],'me',now),'available');
 assert.equal(customerCalendarState({...slot,is_open:false},[],[],'me',now),'unavailable');
 assert.equal(customerCalendarState({...slot,placeholder:true},[],[],'me',now),'unavailable');
 assert.equal(customerCalendarState({...slot,starts_at:new Date(now-1).toISOString()},[],[],'me',now),'unavailable');
});

test('customer rescheduling preserves credits and rejects late, foreign and full destinations',async()=>{
 const {rescheduleCustomerDemo}=await import('../src/booking/customerProfile.js');
 const {state,pkg,slot}=fixture();
 const booking=bookDemo(state,pkg.id,slot.id,undefined,now);
 const target=state.slots.find(s=>s.kind==='personal'&&s.id!==slot.id&&Date.parse(s.starts_at)>now+86400000);
 const credit=pkg.remaining;
 rescheduleCustomerDemo(state,booking.id,target.id,'demo-customer',now);
 assert.equal(booking.slot_id,target.id);assert.equal(booking.status,'pending');assert.equal(pkg.remaining,credit);
 assert.throws(()=>rescheduleCustomerDemo(state,booking.id,slot.id,'other',now),/another customer/);
 booking.status='confirmed';const late=Date.parse(target.starts_at)-3600000;
 assert.throws(()=>rescheduleCustomerDemo(state,booking.id,slot.id,'demo-customer',late),/24 hours/);
 state.bookings.push({id:'other',slot_id:slot.id,customer_id:'other',status:'confirmed'});
 const before=structuredClone(state);
 assert.throws(()=>rescheduleCustomerDemo(state,booking.id,slot.id,'demo-customer',now),/fully booked/);
 assert.deepEqual(state,before);
});

 test('customer calendar enables only owned package formats with unscheduled sessions',async()=>{
  const {customerCalendarState}=await import('../src/booking/customerProfile.js');
  const group={id:'group-slot',kind:'group',starts_at:new Date(now+86400000).toISOString(),is_open:true,capacity:6,reserved:0};
  const personal={...group,id:'personal-slot',kind:'personal',capacity:1};
  const pkg={id:'g',customer_id:'me',product_id:'group-10',status:'pending',remaining:10,preferred_slot_ids:[]};
  assert.equal(customerCalendarState(group,[],[pkg],'me',now),'available');
  assert.equal(customerCalendarState(personal,[],[pkg],'me',now),'unavailable');
  assert.equal(customerCalendarState(group,[],[{...pkg,preferred_slot_ids:Array.from({length:10},(_,i)=>`date-${i}`)}],'me',now),'unavailable');
  assert.equal(customerCalendarState(group,[],[{...pkg,preferred_slot_ids:['group-slot',...Array.from({length:9},(_,i)=>`date-${i}`)]}],'me',now),'own');
  assert.equal(customerCalendarState(group,[],[{...pkg,status:'active',remaining:0}],'me',now),'unavailable');
  assert.equal(customerCalendarState(group,[{slot_id:'group-slot',customer_id:'me',status:'confirmed'}],[{...pkg,status:'active',remaining:0}],'me',now),'own');
  const individual={...pkg,id:'p',product_id:'online-10',status:'active',remaining:1};
  assert.equal(customerCalendarState(personal,[],[individual],'me',now),'available');
  assert.equal(customerCalendarState(group,[],[individual],'me',now),'unavailable');
  assert.equal(customerCalendarState(group,[],[individual,pkg],'me',now),'available');
  assert.equal(customerCalendarState(personal,[],[individual,pkg],'me',now),'available');
  assert.equal(customerCalendarState(personal,[],[{...individual,expires_at:new Date(now-1).toISOString()}],'me',now),'unavailable');
  assert.equal(customerCalendarState(group,[],[{...pkg,customer_id:'other'}],'me',now),'unavailable');
  assert.equal(customerCalendarState(group,[],[],'me',now),'unavailable');
 });

test('guest contact validation normalizes email and rejects invalid input',async()=>{
 const {validateGuestContact}=await import('../src/booking/packageRequests.js');
 assert.deepEqual(validateGuestContact(' Guest Name ','Guest@Example.com '),{name:'Guest Name',email:'guest@example.com'});
 assert.throws(()=>validateGuestContact(' ','guest@example.com'),/full name/);
 assert.throws(()=>validateGuestContact('Guest','not-an-email'),/valid email/);
});

test('guest requests save without an account, deduplicate retries and remain private',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?guest-request-test');
  const state=await api.snapshot(),date=state.slots.find(s=>s.kind==='group'&&Date.parse(s.starts_at)>Date.now()+86400000);
  const request={token:crypto.randomUUID(),name:'Guest Name',email:'guest@example.com',productId:'group-10',slotIds:[date.id]};
  await api.requestGuestPackage(request);await api.requestGuestPackage(request);
  const admin=await api.adminSnapshot(),customer=await api.snapshot();
  assert.equal(admin.guest_package_requests.length,1);assert.equal(admin.guest_package_requests[0].email,'guest@example.com');
  assert.equal(admin.packages.length,0);assert.equal(admin.bookings.length,0);assert.equal(customer.guest_package_requests,undefined);assert.equal(api.currentUser(),null);
 }finally{globalThis.localStorage=previous;}
});

test('guest date selection grays out new slots at the package limit but allows removing selected dates',async()=>{
 const {customerBookingSlotState}=await import('../src/booking/customerProfile.js');
 const product=PRODUCTS.find(p=>p.id==='online-5');
 const slot={id:'new',kind:'personal',is_open:true,capacity:1,reserved:0,starts_at:new Date(now+86400000).toISOString()};
 const selected=['one','two','three','four','five'];
 assert.equal(customerBookingSlotState(slot,[],'guest',product,now,selected),'unavailable');
 assert.equal(customerBookingSlotState({...slot,id:'one'},[],'guest',product,now,selected),'available');
 assert.equal(customerBookingSlotState(slot,[],'guest',product,now,selected.slice(1)),'available');
});

test('guest activation creates pending dates, confirms separately and refunds cancellation once',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?guest-activation-test');
  const data=await api.snapshot(),slots=data.slots.filter(s=>s.kind==='group'&&Date.parse(s.starts_at)>Date.now()+86400000).slice(0,2);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Guest',email:'guest@example.com',productId:'group-10',slotIds:slots.map(s=>s.id)});
  const id=(await api.adminSnapshot()).guest_package_requests[0].id;
  await api.activateGuestPackage(id);await api.activateGuestPackage(id);
  let admin=await api.adminSnapshot(),request=admin.guest_package_requests[0];
  assert.equal(request.status,'active');assert.equal(request.remaining,8);assert.equal(admin.bookings.length,2);assert.ok(admin.bookings.every(b=>b.status==='pending'));assert.equal(admin.guest_customers.length,1);
  await api.adminConfirmBooking(admin.bookings[0].id);
  assert.equal((await api.adminSnapshot()).guest_package_requests[0].remaining,8);
  await api.cancelBooking(admin.bookings[0].id,true);
  admin=await api.adminSnapshot();assert.equal(admin.guest_package_requests[0].remaining,9);
  await assert.rejects(()=>api.cancelBooking(admin.bookings[0].id,true),/already been cancelled/);
  assert.equal((await api.adminSnapshot()).guest_package_requests[0].remaining,9);
 }finally{globalThis.localStorage=previous;}
});

test('admin counts persist until packages activate, dates confirm and customers are accepted',async()=>{
 const {adminNotificationItems,adminNotificationCounts}=await import('../src/booking/adminNotifications.js');
 const data={packages:[{id:'p',status:'pending',preferred_slot_ids:['s','s']}],guest_package_requests:[{id:'g',status:'pending',preferred_slot_ids:['t']}],profiles:[{id:'admin',role:'admin'},{id:'customer',role:'customer'}],guest_customers:[],bookings:[]};
 const counts=value=>adminNotificationCounts(adminNotificationItems(value));
 assert.deepEqual(counts(data),{packages:2,sessions:2,customers:2});
 assert.deepEqual(counts(data),{packages:2,sessions:2,customers:2});
 const activated={...data,packages:[{...data.packages[0],status:'active'}],guest_package_requests:[{...data.guest_package_requests[0],status:'active',guest_customer_id:'guest'}],guest_customers:[{id:'guest'}],bookings:[{id:'b',package_id:'p',slot_id:'s',status:'pending'},{id:'gb',guest_package_request_id:'g',slot_id:'t',status:'pending'}]};
 assert.deepEqual(counts(activated),{packages:0,sessions:2,customers:2});
 const accepted={...activated,profiles:activated.profiles.map(p=>({...p,accepted_at:'2026-12-04'})),guest_package_requests:activated.guest_package_requests.map(p=>({...p,accepted_at:'2026-12-04'}))};
 assert.deepEqual(counts(accepted),{packages:0,sessions:2,customers:0});
 assert.deepEqual(counts({...accepted,bookings:accepted.bookings.map(b=>({...b,status:'confirmed'}))}),{packages:0,sessions:0,customers:0});
});

test('customer acceptance persists without changing package or session statuses',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?acceptance-test');
  await api.acceptCustomer('account','demo-customer');
  let data=await api.adminSnapshot();assert.ok(data.profiles[0].accepted_at);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Guest',email:'guest@example.com',productId:'group-10',slotIds:[]});
  data=await api.adminSnapshot();const id=data.guest_package_requests[0].id;
  await api.acceptCustomer('request',id);data=await api.adminSnapshot();
  assert.ok(data.guest_package_requests[0].accepted_at);assert.equal(data.guest_package_requests[0].status,'pending');
  await api.activateGuestPackage(id);data=await api.adminSnapshot();
  assert.ok(data.guest_package_requests[0].accepted_at);assert.equal(data.bookings.length,0);
 }finally{globalThis.localStorage=previous;}
});

test('admin dates sort account and guest records together newest first with missing dates last',async()=>{
 const {newestFirst,adminTimestamp,sessionRequestedAt,updatePreferredRequestDates}=await import('../src/booking/adminDates.js');
 assert.deepEqual([{id:'old',created_at:'2026-12-01'},{id:'unknown'},{id:'guest',created_at:'2026-12-04'}].sort(newestFirst).map(p=>p.id),['guest','old','unknown']);
 assert.equal(adminTimestamp(undefined),'Not recorded');
 const pkg={preferred_slot_ids:['legacy','known'],preferred_slot_requested_at:{known:'2026-12-01T10:00Z'}};
 assert.equal(sessionRequestedAt(pkg,'legacy',{created_at:'2026-12-03T10:00Z'}),null);
 assert.equal(sessionRequestedAt(pkg,'known',{created_at:'2026-12-03T10:00Z'}),'2026-12-01T10:00Z');
 assert.deepEqual(updatePreferredRequestDates(pkg,['legacy','known','new'],'2026-12-04T10:00Z'),{known:'2026-12-01T10:00Z',new:'2026-12-04T10:00Z'});
});

test('customer Pending chip covers acceptance, package activation and session confirmation',async()=>{
 const {customerHasPendingApproval}=await import('../src/booking/adminNotifications.js');
 const customer={id:'c',accepted_at:'2026-12-04'},data={packages:[],bookings:[],guest_package_requests:[]};
 assert.equal(customerHasPendingApproval(customer,data),false);
 assert.equal(customerHasPendingApproval({...customer,accepted_at:null},data),true);
 assert.equal(customerHasPendingApproval(customer,{...data,packages:[{customer_id:'c',status:'pending'}]}),true);
 assert.equal(customerHasPendingApproval(customer,{...data,bookings:[{customer_id:'c',status:'pending'}]}),true);
 assert.equal(customerHasPendingApproval(customer,{...data,bookings:[{customer_id:'other',status:'pending'}]}),false);
 assert.equal(customerHasPendingApproval({...customer,guest:true,requestId:'r'},{...data,guest_package_requests:[{id:'r',status:'pending'}]}),true);
});

test('removing customers preserves history and removes them from acceptance counts',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?remove-customer-test');
  const pkg=await api.selectPackage('online-5'),before=await api.adminSnapshot();
  await api.removeCustomer('account','demo-customer');await api.removeCustomer('account','demo-customer');
  const after=await api.adminSnapshot();assert.ok(after.profiles.find(p=>p.id==='demo-customer').archived_at);assert.equal(after.packages.find(p=>p.id===pkg).remaining,5);assert.equal(after.profiles.length,before.profiles.length);
  const {adminNotificationItems}=await import('../src/booking/adminNotifications.js');assert.equal(adminNotificationItems(after).customers.length,0);
 }finally{globalThis.localStorage=previous;}
});

test('customer removal releases future guest places without affecting other group customers',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?release-removed-test');
  const state=await api.snapshot(),slot=state.slots.find(s=>s.kind==='group'&&Date.parse(s.starts_at)>Date.now()+86400000);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Removed Guest',email:'removed@example.com',productId:'group-10',slotIds:[slot.id]});
  const id=(await api.adminSnapshot()).guest_package_requests[0].id;await api.activateGuestPackage(id);
  const otherId=await api.adminSaveBooking({slot_id:slot.id,format:'group',status:'confirmed',name:'Other participant'});
  await api.removeCustomer('request',id);await api.removeCustomer('request',id);
  const after=await api.adminSnapshot();assert.equal(after.bookings.find(b=>b.id===otherId).status,'confirmed');assert.equal(after.bookings.find(b=>b.guest_package_request_id===id).status,'cancelled');assert.equal(after.guest_package_requests[0].remaining,10);assert.equal(after.guest_package_requests[0].name,'Removed Guest');
 }finally{globalThis.localStorage=previous;}
});

test('removing a customer clears pending date proposals but preserves package request history',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?remove-pending-dates-test');
  const data=await api.snapshot(),slot=data.slots.find(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000);
  const id=await api.requestPackageWithDates('online-5',[slot.id]);await api.removeCustomer('account','demo-customer');
  const after=await api.adminSnapshot(),pkg=after.packages.find(p=>p.id===id);
  assert.ok(pkg.requests_cancelled_at);assert.deepEqual(pkg.preferred_slot_ids,[slot.id]);
  const {pendingPackagesForSlot}=await import('../src/booking/customerProfile.js');assert.equal(pendingPackagesForSlot(slot.id,after.packages).length,0);
 }finally{globalThis.localStorage=previous;}
});

test('admin package sections distinguish pending, active, completed, expired and removed customers',async()=>{
 const {adminPackageStatus}=await import('../src/booking/adminPackageStatus.js');
 const pkg={id:'p',customer_id:'c',status:'active',remaining:2};
 const data={profiles:[{id:'c'}],slots:[{id:'s',ends_at:new Date(now+86400000).toISOString()}],bookings:[]};
 assert.equal(adminPackageStatus({...pkg,status:'pending'},data,now),'pending');
 assert.equal(adminPackageStatus(pkg,data,now),'active');
 assert.equal(adminPackageStatus({...pkg,remaining:0},data,now),'inactive');
 assert.equal(adminPackageStatus({...pkg,remaining:0},{...data,bookings:[{package_id:'p',slot_id:'s',status:'confirmed'}]},now),'active');
 assert.equal(adminPackageStatus({...pkg,expires_at:new Date(now-1).toISOString()},data,now),'inactive');
 assert.equal(adminPackageStatus({...pkg,status:'pending',requests_cancelled_at:'2026-12-04'},data,now),'inactive');
 assert.equal(adminPackageStatus(pkg,{...data,profiles:[{id:'c',archived_at:'2026-12-04'}]},now),'inactive');
 assert.equal(adminPackageStatus({...pkg,isGuest:true,status:'cancelled'},data,now),'inactive');
});

test('active packages with pending dates also appear in the Pending tab',async()=>{
 const {adminPackageMatchesTab}=await import('../src/booking/adminPackageStatus.js');
 const pkg={id:'p',status:'active',remaining:2},data={bookings:[{package_id:'p',status:'pending'}]};
 assert.equal(adminPackageMatchesTab(pkg,data,'pending'),true);
 assert.equal(adminPackageMatchesTab(pkg,data,'active'),true);
 assert.equal(adminPackageMatchesTab(pkg,{bookings:[{package_id:'p',status:'confirmed'}]},'pending'),false);
 assert.equal(adminPackageMatchesTab({...pkg,isGuest:true},{bookings:[{guest_package_request_id:'p',status:'pending'}]},'pending'),true);
});

test('submitted requests hold personal slots before activation and release when dates are removed',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?pending-hold-test');
  const initial=await api.snapshot(),slot=initial.slots.find(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000);
  const id=await api.requestPackageWithDates('online-5',[slot.id]);
  assert.equal((await api.snapshot()).slots.find(s=>s.id===slot.id).reserved,1);
  const guest={token:crypto.randomUUID(),name:'Other customer',email:'other@example.com',productId:'online-5',slotIds:[slot.id]};
  await assert.rejects(()=>api.requestGuestPackage(guest),/fully booked/);
  const active=await api.selectPackage('online-20');
  await assert.rejects(()=>api.reserveDates(active,[slot.id]),/fully booked/);
  await api.requestPackageWithDates('online-5',[slot.id]);
  assert.equal((await api.snapshot()).slots.find(s=>s.id===slot.id).reserved,1);
  await api.requestPackageWithDates('online-5',[]);
  assert.equal((await api.snapshot()).slots.find(s=>s.id===slot.id).reserved,0);
  await api.requestGuestPackage(guest);
  const request=(await api.adminSnapshot()).guest_package_requests[0];await api.activateGuestPackage(request.id);
  assert.equal((await api.snapshot()).slots.find(s=>s.id===slot.id).reserved,1);
  assert.equal((await api.adminSnapshot()).packages.find(p=>p.id===id).status,'pending');
 }finally{globalThis.localStorage=previous;}
});

test('six guest group requests hold all places and activation does not double-count capacity',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?group-hold-test');
  const data=await api.snapshot(),slot=data.slots.find(s=>s.kind==='group'&&Date.parse(s.starts_at)>Date.now()+86400000);
  for(let i=0;i<6;i++)await api.requestGuestPackage({token:crypto.randomUUID(),name:`Guest ${i}`,email:`guest${i}@example.com`,productId:'group-10',slotIds:[slot.id]});
  assert.equal((await api.snapshot()).slots.find(s=>s.id===slot.id).reserved,6);
  await assert.rejects(()=>api.requestGuestPackage({token:crypto.randomUUID(),name:'Seventh',email:'seventh@example.com',productId:'group-10',slotIds:[slot.id]}),/fully booked/);
  const id=(await api.adminSnapshot()).guest_package_requests[0].id;await api.activateGuestPackage(id);
  assert.equal((await api.snapshot()).slots.find(s=>s.id===slot.id).reserved,6);
  await api.removeCustomer('request',id);
  assert.equal((await api.snapshot()).slots.find(s=>s.id===slot.id).reserved,5);
 }finally{globalThis.localStorage=previous;}
});

test('rejecting account and guest package requests preserves history, releases holds and removes pending counts',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?reject-package-test');
  const {adminNotificationItems}=await import('../src/booking/adminNotifications.js');
  const {adminPackageMatchesTab}=await import('../src/booking/adminPackageStatus.js');
  const data=await api.snapshot(),slot=data.slots.find(s=>s.kind==='personal'&&Date.parse(s.starts_at)>Date.now()+86400000);
  const id=await api.requestPackageWithDates('online-5',[slot.id]);
  await api.rejectPackage(id);await api.rejectPackage(id);
  let state=await api.adminSnapshot(),pkg=state.packages.find(p=>p.id===id);
  assert.equal(pkg.status,'rejected');assert.ok(pkg.rejected_at);assert.deepEqual(pkg.preferred_slot_ids,[slot.id]);
  assert.equal(pkg.remaining,5);assert.equal(state.bookings.length,0);
  assert.equal(adminNotificationItems(state).packages.length,0);
  assert.equal(adminPackageMatchesTab(pkg,state,'inactive'),true);
  const replacement=await api.requestPackageWithDates('online-5',[slot.id]);assert.notEqual(replacement,id);
  await api.rejectPackage(replacement);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Guest',email:'guest@example.com',productId:'online-5',slotIds:[slot.id]});
  state=await api.adminSnapshot();const guest=state.guest_package_requests[0];
  await api.rejectPackage(guest.id,true);await api.rejectPackage(guest.id,true);
  state=await api.adminSnapshot();assert.equal(state.guest_package_requests[0].status,'rejected');
  assert.equal(adminNotificationItems(state).packages.length,0);
  await assert.rejects(()=>api.activateGuestPackage(guest.id),/no longer pending/);
  const active=await api.selectPackage('online-10');
  await assert.rejects(()=>api.rejectPackage(active),/Only pending/);
 }finally{globalThis.localStorage=previous;}
});

test('customer directory includes signed-in package requesters and guests before activation',async()=>{
 const {customerDirectory}=await import('../src/booking/customerDirectory.js');
 const data={profiles:[
  {id:'customer',role:'customer',name:'Customer'},
  {id:'admin-requester',role:'admin',name:'Admin testing a package'},
  {id:'admin-only',role:'admin',name:'Admin only'},
  {id:'removed',role:'customer',archived_at:'2026-01-01'},
 ],packages:[{id:'p',customer_id:'admin-requester',status:'pending'}],guest_customers:[],
 guest_package_requests:[{id:'guest-request',name:'Guest',email:'guest@example.com',status:'pending'}]};
 const list=customerDirectory(data);
 assert.deepEqual(new Set(list.map(c=>c.key)),new Set(['account:customer','account:admin-requester','request:guest-request']));
 assert.equal(list.find(c=>c.id==='admin-requester').role,'admin');
 assert.equal(list.find(c=>c.id==='guest-request').requestId,'guest-request');
});

test('admin can save a customer without an account and reuse them for a manual booking',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?manual-customer-test');
  await assert.rejects(()=>api.adminAddCustomer(' ',''),/customer name/);
  await assert.rejects(()=>api.adminAddCustomer('Manual','bad'),/valid email/);
  const id=await api.adminAddCustomer(' Manual Customer ','');
  let state=await api.adminSnapshot();const customer=state.guest_customers.find(c=>c.id===id);
  assert.equal(customer.name,'Manual Customer');assert.equal(customer.email,null);assert.ok(customer.accepted_at);
  assert.ok(!state.profiles.some(p=>p.id===id));assert.equal(state.bookings.length,0);
  const slot=state.slots.find(s=>s.kind==='personal'&&s.is_open&&Date.parse(s.starts_at)>Date.now()+86400000);
  await api.adminSaveBooking({slot_id:slot.id,guest_customer_id:id,name:customer.name,format:'person',status:'confirmed'});
  state=await api.adminSnapshot();assert.equal(state.guest_customers.length,1);
  assert.equal(state.bookings[0].guest_customer_id,id);assert.equal(state.bookings[0].package_id,null);
 }finally{globalThis.localStorage=previous;}
});


test('customer directory distinguishes registered, manually added and guest mode accounts',async()=>{
 const {customerDirectory}=await import('../src/booking/customerDirectory.js');
 const list=customerDirectory({profiles:[{id:'registered',role:'customer'}],packages:[],
  guest_customers:[{id:'manual'},{id:'activated-guest'}],
  guest_package_requests:[{id:'pending-guest',status:'pending'},{id:'active-request',guest_customer_id:'activated-guest',status:'active'}]});
 assert.equal(list.find(c=>c.id==='registered').accountType,'Registered account');
 assert.equal(list.find(c=>c.id==='manual').accountType,'Manually added account');
 assert.equal(list.find(c=>c.id==='activated-guest').accountType,'Guest mode account');
 assert.equal(list.find(c=>c.id==='pending-guest').accountType,'Guest mode account');
});

test('booking selector matches the customer directory and resolves pending guests without duplicates',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?directory-booking-test');
  const {bookingCustomerOptions,customerDirectory}=await import('../src/booking/customerDirectory.js');
  const manual=await api.adminAddCustomer('Manual','');
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Pending Guest',email:'pending@example.com',productId:'online-5',slotIds:[]});
  let state=await api.adminSnapshot();
  const options=bookingCustomerOptions(state),request=state.guest_package_requests[0];
  assert.deepEqual(options.map(c=>c.key),customerDirectory(state).map(c=>c.key));
  assert.equal(options.find(c=>c.id===manual).value,`guest:${manual}`);
  assert.equal(options.find(c=>c.id===request.id).value,`request:${request.id}`);
  const slots=state.slots.filter(s=>s.kind==='personal'&&s.is_open&&Date.parse(s.starts_at)>Date.now()+86400000);
  for(const slot of slots.slice(0,2))await api.adminSaveBooking({slot_id:slot.id,guest_request_id:request.id,name:request.name,email:request.email,format:'person',status:'confirmed'});
  state=await api.adminSnapshot();const guestId=state.guest_package_requests[0].guest_customer_id;
  assert.ok(guestId);assert.equal(state.guest_customers.filter(c=>c.email==='pending@example.com').length,1);
  assert.equal(state.bookings.filter(b=>b.guest_customer_id===guestId).length,2);
  await api.activateGuestPackage(request.id);
  state=await api.adminSnapshot();assert.equal(state.guest_package_requests[0].guest_customer_id,guestId);
  assert.equal(state.guest_customers.filter(c=>c.email==='pending@example.com').length,1);
  assert.equal(bookingCustomerOptions(state).find(c=>c.id===guestId).accountType,'Guest mode account');
 }finally{globalThis.localStorage=previous;}
});

test('package deletion frees dates, keeps customers and does not delete unrelated manual bookings',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?delete-package-test');
  const {customerDirectory}=await import('../src/booking/customerDirectory.js');
  const state=await api.snapshot(),slots=state.slots.filter(s=>s.kind==='personal'&&s.is_open&&Date.parse(s.starts_at)>Date.now()+86400000);
  const account=await api.requestPackageWithDates('online-5',[slots[0].id]);
  await api.activatePackageForReview(account);await api.deletePackage(account);await api.deletePackage(account);
  let next=await api.adminSnapshot();assert.ok(!next.packages.some(p=>p.id===account));assert.equal(next.bookings.length,0);assert.ok(next.profiles.length);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Guest Keep','email':'keep@example.com',productId:'online-5',slotIds:[slots[0].id]});
  next=await api.adminSnapshot();const guest=next.guest_package_requests[0];
  await api.activateGuestPackage(guest.id);next=await api.adminSnapshot();const guestId=next.guest_package_requests[0].guest_customer_id;
  await api.adminSaveBooking({slot_id:slots[1].id,guest_customer_id:guestId,name:'Guest Keep',email:'keep@example.com',format:'person',status:'confirmed'});
  await api.deletePackage(guest.id,true);next=await api.adminSnapshot();
  assert.equal(next.guest_package_requests.length,0);assert.equal(next.bookings.length,1);assert.equal(next.bookings[0].slot_id,slots[1].id);
  assert.equal(customerDirectory(next).find(c=>c.id===guestId).accountType,'Guest mode account');
 }finally{globalThis.localStorage=previous;}
});

test('viewing customers clears only new-customer notifications while package/session requests remain pending',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?customers-seen-test');
  const {adminNotificationItems,customerIsNew}=await import('../src/booking/adminNotifications.js');
  const initial=await api.snapshot(),slot=initial.slots.find(s=>s.kind==='personal'&&s.is_open&&Date.parse(s.starts_at)>Date.now()+86400000);
  const id=await api.requestPackageWithDates('online-5',[slot.id]);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'New Guest',email:'new-guest@example.com',productId:'online-5',slotIds:[]});
  const before=adminNotificationItems(await api.adminSnapshot());assert.ok(before.customers.length>0);
  await api.markCustomersSeen();await api.markCustomersSeen();
  let state=await api.adminSnapshot(),after=adminNotificationItems(state);
  assert.equal(after.customers.length,0);assert.deepEqual(after.packages,before.packages);assert.deepEqual(after.sessions,before.sessions);
  assert.equal(state.packages.find(p=>p.id===id).status,'pending');
  assert.equal(customerIsNew(state.profiles.find(p=>p.id==='demo-customer'),state),false);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Known Guest Again',email:'new-guest@example.com',productId:'online-10',slotIds:[]});
  assert.equal(adminNotificationItems(await api.adminSnapshot()).customers.length,0);
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Another Customer',email:'another@example.com',productId:'online-5',slotIds:[]});
  state=await api.adminSnapshot();assert.equal(adminNotificationItems(state).customers.length,1);
 }finally{globalThis.localStorage=previous;}
});

test('admin package choices belong to the selected customer and match slot, validity and remaining credits',async()=>{
 const {adminBookingPackages}=await import('../src/booking/adminBookingPackages.js');
 const future=new Date(now+86400000).toISOString();
 const data={products:[{id:'individual',kind:'online'},{id:'group',kind:'group'}],packages:[
  {id:'own',customer_id:'me',product_id:'individual',status:'active',remaining:2},
  {id:'foreign',customer_id:'other',product_id:'individual',status:'active',remaining:2},
  {id:'group',customer_id:'me',product_id:'group',status:'active',remaining:2},
  {id:'empty',customer_id:'me',product_id:'individual',status:'active',remaining:0},
  {id:'pending',customer_id:'me',product_id:'individual',status:'pending',remaining:5},
 ],guest_package_requests:[{id:'guest-pkg',guest_customer_id:'guest',product_id:'individual',status:'active',remaining:1}]};
 assert.deepEqual(adminBookingPackages(data,'account:me',{kind:'personal',starts_at:future},{},now).map(p=>p.id),['own']);
 assert.deepEqual(adminBookingPackages(data,'account:me',{kind:'personal',starts_at:future},{package_id:'empty'},now).map(p=>p.id),['own','empty']);
 assert.deepEqual(adminBookingPackages(data,'guest:guest',{kind:'personal',starts_at:future},{},now).map(p=>p.value),['guest:guest-pkg']);
});

test('guest package admin booking deducts one credit and edits do not charge twice',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?guest-package-booking-test');
  await api.requestGuestPackage({token:crypto.randomUUID(),name:'Package Guest',email:'credit@example.com',productId:'online-5',slotIds:[]});
  let state=await api.adminSnapshot();const id=state.guest_package_requests[0].id;
  await api.activateGuestPackage(id);state=await api.adminSnapshot();const pkg=state.guest_package_requests[0];
  const slot=state.slots.find(s=>s.kind==='personal'&&s.is_open&&Date.parse(s.starts_at)>Date.now()+86400000);
  const values={slot_id:slot.id,guest_customer_id:pkg.guest_customer_id,name:'Package Guest',email:'credit@example.com',format:'online',status:'confirmed',guest_package_request_id:id};
  const bookingId=await api.adminSaveBooking(values);
  state=await api.adminSnapshot();assert.equal(state.guest_package_requests[0].remaining,4);assert.equal(state.bookings[0].status,'confirmed');
  await api.adminSaveBooking({...values,id:bookingId,previous_guest_package_request_id:id});
  assert.equal((await api.adminSnapshot()).guest_package_requests[0].remaining,4);
  await assert.rejects(()=>api.adminSaveBooking({...values,id:bookingId,format:'duo',previous_guest_package_request_id:id}),/format must match/);
  state=await api.adminSnapshot();assert.equal(state.guest_package_requests[0].remaining,4);assert.equal(state.bookings[0].format,'online');
  await api.adminSaveBooking({...values,id:bookingId,guest_package_request_id:null,previous_guest_package_request_id:id});
  state=await api.adminSnapshot();assert.equal(state.guest_package_requests[0].remaining,5);assert.equal(state.bookings[0].guest_package_request_id,null);
 }finally{globalThis.localStorage=previous;}
});

test('session resizing trims neighbouring availability, restores freed time and rejects booked conflicts',async()=>{
 const {resizeSessionDemo}=await import('../src/booking/sessionTimes.js');
 const date='2030-04-08',at=time=>zurichInstant(date,time);
 const slots=[['source','10:00','11:00'],['next','11:00','12:00'],['later','12:00','13:00']].map(([id,a,b])=>({id,starts_at:at(a),ends_at:at(b),kind:'personal',capacity:1,is_open:true}));
 const s={slots,bookings:[],packages:[],guest_package_requests:[]};
 resizeSessionDemo(s,'source',at('10:00'),at('11:30'),Date.parse(at('09:00')));
 assert.equal(s.slots.find(x=>x.id==='source').ends_at,at('11:30'));
 assert.ok(s.slots.some(x=>x.starts_at===at('11:30')&&x.ends_at===at('12:00')));
 resizeSessionDemo(s,'source',at('10:15'),at('10:45'),Date.parse(at('09:00')));
 assert.ok(s.slots.some(x=>x.starts_at===at('10:00')&&x.ends_at===at('10:15')));
 assert.ok(s.slots.some(x=>x.starts_at===at('10:45')&&x.ends_at===at('11:30')));
 s.bookings.push({slot_id:'later',status:'confirmed'});const snapshot=structuredClone(s);
 assert.throws(()=>resizeSessionDemo(s,'source',at('10:15'),at('12:30'),Date.parse(at('09:00'))),/overlaps/);
 assert.deepEqual(s,snapshot);
 for(const a of s.slots)for(const b of s.slots)if(a.id!==b.id)assert.ok(Date.parse(a.ends_at)<=Date.parse(b.starts_at)||Date.parse(b.ends_at)<=Date.parse(a.starts_at));
});

test('time change and booking save roll back together if the booking is invalid',async()=>{
 const previous=globalThis.localStorage,storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 try{
  const api=await import('../src/booking/api.js?timed-booking-test');
  const state=await api.adminSnapshot(),source=state.slots.find(s=>s.kind==='personal'&&s.is_open&&Date.parse(s.starts_at)>Date.now()+86400000);
  const original=structuredClone(state.slots);
  await assert.rejects(()=>api.adminSaveBooking({slot_id:source.id,starts_at:source.starts_at,ends_at:new Date(Date.parse(source.starts_at)+30*60000).toISOString(),name:'',format:'person',status:'confirmed'}),/name/);
  assert.deepEqual((await api.adminSnapshot()).slots,original);
  const id=await api.adminSaveBooking({slot_id:source.id,starts_at:source.starts_at,ends_at:new Date(Date.parse(source.starts_at)+30*60000).toISOString(),name:'Timed Guest',format:'person',status:'confirmed'});
  let next=await api.adminSnapshot();assert.equal(next.slots.find(s=>s.id===source.id).ends_at,new Date(Date.parse(source.starts_at)+30*60000).toISOString());
  const resized=next.slots.find(s=>s.id===source.id);await api.saveSlot({...resized,is_open:false});
  next=await api.adminSnapshot();assert.equal(next.slots.find(s=>s.id===source.id).ends_at,resized.ends_at);assert.ok(next.bookings.find(b=>b.id===id));
 }finally{globalThis.localStorage=previous;}
});

test('cancelling a resized booking restores the initial layout after multiple edits and preserves shared bookings',async()=>{
 const {resizeSessionDemo,restoreSessionLayoutsDemo}=await import('../src/booking/sessionTimes.js');
 const at=time=>zurichInstant('2030-04-08',time),testNow=Date.parse(at('09:00'));
 const slots=[['source','10:00','11:00'],['next','11:00','12:00']].map(([id,a,b])=>({id,starts_at:at(a),ends_at:at(b),kind:'personal',capacity:1,is_open:true}));
 const s={slots:structuredClone(slots),bookings:[{id:'a',slot_id:'source',status:'confirmed'},{id:'b',slot_id:'source',status:'confirmed'}],packages:[],guest_package_requests:[]};
 resizeSessionDemo(s,'source',at('10:00'),at('11:30'),testNow);
 resizeSessionDemo(s,'source',at('10:15'),at('10:45'),testNow);
 s.bookings[0].status='cancelled';restoreSessionLayoutsDemo(s);
 assert.equal(s.slots.find(x=>x.id==='source').ends_at,at('10:45'));
 s.bookings[1].status='cancelled';restoreSessionLayoutsDemo(s);
 assert.deepEqual(s.slots.sort((a,b)=>a.id.localeCompare(b.id)),slots.sort((a,b)=>a.id.localeCompare(b.id)));
 assert.equal(s.bookings.length,2);
});
