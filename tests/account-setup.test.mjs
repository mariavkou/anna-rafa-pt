import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Run the live HTTP adapter against a fake Auth/REST server; never send emails
// or use local environment credentials during tests.
async function adapter(handler,link='https://training.example/profile?setup=password') {
  const location=new URL(link),storage=new Map(),calls=[];
  globalThis.window={location,history:{replaceState(_state,_title,path){location.href=new URL(path,location).href;}},dispatchEvent(){}};
  globalThis.sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  globalThis.fetch=async(url,options={})=>{
    const call={url:new URL(url),...options,body:options.body?JSON.parse(options.body):null};calls.push(call);
    const result=await handler(call);
    return {ok:result.status<400,status:result.status,json:async()=>result.data};
  };
  let source=await readFile(new URL('../src/booking/api.js',import.meta.url),'utf8');
  source=source.replace("import.meta.env || {}","{VITE_SUPABASE_URL:'https://auth.example',VITE_SUPABASE_PUBLISHABLE_KEY:'test-public-key'}");
  source=source.replaceAll(/from '(\.\/[^']+)'/g,(_match,path)=>`from '${new URL('../src/booking/'+path,import.meta.url).href}'`);
  // Unique module per case, just as separate page visits have separate state.
  const api=await import(`data:text/javascript;base64,${Buffer.from(source+'\n// '+crypto.randomUUID()).toString('base64')}`);
  return {api,calls,location};
}
const ok=data=>({status:200,data});

test('guest request requires contact, saves once on email failure/retry and never logs the guest in',async()=>{
  const saved=new Set();let rejectEmail=true;
  const {api,calls}=await adapter(call=>{
    if(call.url.pathname.endsWith('/request_guest_package')){saved.add(call.body.p_token);return ok(null);}
    if(call.url.pathname==='/auth/v1/otp')return rejectEmail?{status:429,data:{message:'Email rate limit reached.'}}:ok({});
    throw new Error('Unexpected request');
  });
  const input={token:crypto.randomUUID(),name:' Customer ',email:' CUSTOMER@example.com ',productId:'online-5',slotIds:['slot']};
  await assert.rejects(()=>api.requestGuestPackage({...input,name:' '}),/full name/);
  await assert.rejects(()=>api.requestGuestPackage({...input,email:'bad'}),/email/);
  assert.equal(calls.length,0);
  await assert.rejects(()=>api.requestGuestPackage(input),/request is saved.*email could not be sent/);
  rejectEmail=false;await api.requestGuestPackage(input);
  assert.equal(saved.size,1);assert.equal(api.currentUser(),null);
  const email=calls.at(-1);assert.equal(email.body.email,'customer@example.com');
  assert.equal(email.body.create_user,true);assert.equal(email.body.data.name,'Customer');
  assert.equal(email.url.searchParams.get('redirect_to'),'https://training.example/profile?setup=password');
});

test('email link verifies with Auth, clears tokens, sets password and preserves requests before sign-out',async()=>{
  const {api,calls,location}=await adapter(call=>{
    if(call.url.pathname==='/auth/v1/user')return ok({id:'verified-customer',email:'customer@example.com'});
    if(call.url.pathname.endsWith('/claim_guest_packages'))return ok(1);
    if(call.url.pathname==='/auth/v1/logout')return ok({});
    throw new Error('Unexpected request');
  },'https://training.example/profile?setup=password#access_token=valid-token&refresh_token=valid-refresh&expires_in=3600&type=magiclink');
  assert.equal(await api.completeAccountLink(),true);assert.equal(api.currentUser().id,'verified-customer');
  assert.equal(location.hash,'');
  await api.completeAccountLink();assert.equal(calls.length,1); // StrictMode retry
  await assert.rejects(()=>api.setAccountPassword('short','short'),/8 characters/);
  await assert.rejects(()=>api.setAccountPassword('long-password','different'),/do not match/);
  assert.equal(calls.length,1);
  await api.setAccountPassword('long-password','long-password');
  assert.deepEqual(calls.map(c=>[c.method||'GET',c.url.pathname]),[
    ['GET','/auth/v1/user'],['PUT','/auth/v1/user'],['POST','/rest/v1/rpc/claim_guest_packages'],['POST','/auth/v1/logout'],
  ]);
  assert.equal(api.currentUser(),null);
});

test('invalid and expired email links cannot create a session or change a password',async()=>{
  for(const fragment of ['#error=access_denied&error_code=otp_expired','#access_token=bad&refresh_token=bad']){
    const {api,location}=await adapter(()=>({status:401,data:{}}),'https://training.example/profile?setup=password'+fragment);
    await assert.rejects(()=>api.completeAccountLink(),/expired or is invalid/);
    assert.equal(location.hash,'');assert.equal(api.currentUser(),null);
    await assert.rejects(()=>api.setAccountPassword('long-password','long-password'),/email first/);
  }
});
