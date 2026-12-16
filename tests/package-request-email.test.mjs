import test from 'node:test';
import assert from 'node:assert/strict';
import {createPackageEmailHandler} from '../supabase/functions/package-request-email/handler.js';

const event={request_id:'request-1',lease_token:'lease-1',payload:{name:'Test Customer',email:'customer@example.com',kind:'online',sessions:5}};
const settings={PACKAGE_EMAIL_JOB_SECRET:'test-private-job-secret',SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'test-service-key',RESEND_API_KEY:'test-email-key',PACKAGE_EMAIL_FROM:'Anna Website <notifications@training.example>',PACKAGE_SITE_URL:'https://training.example'};
const invoke=(secret=settings.PACKAGE_EMAIL_JOB_SECRET)=>new Request('https://project.example/functions/v1/package-request-email',{method:'POST',headers:{'x-package-email-secret':secret},body:JSON.stringify({to:'attacker@example.com',payload:{name:'untrusted'}})});
const json=value=>Response.json(value);

test('new package worker sends one simple email to the temporary test recipient and acknowledges only accepted mail',async()=>{
 const calls=[];
 const handler=createPackageEmailHandler({env:key=>settings[key],fetch:async(url,options)=>{
  calls.push({url,options,body:JSON.parse(options.body)});
  if(url.endsWith('/claim_package_request_emails'))return json([event]);
  if(url==='https://api.resend.com/emails')return json({id:'email-1'});
  if(url.endsWith('/finish_package_request_email'))return new Response(null,{status:204});
  throw new Error('Unexpected request');
 }});
 const response=await handler(invoke());assert.equal(response.status,200);assert.deepEqual(await response.json(),{sent:1,retry:0});
 const mail=calls.find(c=>c.url==='https://api.resend.com/emails');
 assert.deepEqual(mail.body.to,['mariavkourouni@gmail.com']);assert.equal(mail.body.subject,'New package request');
 assert.match(mail.body.text,/Test Customer/);assert.match(mail.body.text,/Online Personal Training · 5 sessions/);assert.match(mail.body.text,/https:\/\/training.example\/admin.html#packages/);
 assert.equal(mail.options.headers['Idempotency-Key'],'package-request/request-1');
 assert.equal(calls.at(-1).body.p_provider,'email-1');assert.equal(calls.at(-1).body.p_lease,'lease-1');
});

test('email job rejects unauthorized callers and missing configuration before touching queue',async()=>{
 let count=0;
 const handler=createPackageEmailHandler({env:key=>settings[key],fetch:async()=>{count++;throw new Error('Must not be called');}});
 assert.equal((await handler(invoke('wrong'))).status,401);
 assert.equal((await handler(new Request('https://project.example',{method:'GET'}))).status,405);
 const unconfigured=createPackageEmailHandler({env:key=>key==='RESEND_API_KEY'?undefined:settings[key],fetch:async()=>{count++;}});
 assert.equal((await unconfigured(invoke())).status,503);assert.equal(count,0);
});

test('provider failure queues a retry without acknowledging sent or exposing customer data',async()=>{
 const calls=[];
 const handler=createPackageEmailHandler({env:key=>settings[key],fetch:async(url,options)=>{
  calls.push({url,body:JSON.parse(options.body)});
  if(url.endsWith('/claim_package_request_emails'))return json([event]);
  if(url==='https://api.resend.com/emails')return new Response('provider body with private data',{status:503});
  if(url.endsWith('/retry_package_request_email'))return new Response(null,{status:204});
  throw new Error('Unexpected request');
 }});
 const response=await handler(invoke());assert.deepEqual(await response.json(),{sent:0,retry:1});
 assert.equal(calls.at(-1).body.p_error,'Email provider returned HTTP 503.');
 assert.ok(!calls.some(c=>c.url.endsWith('/finish_package_request_email')));
});

test('retry after queue acknowledgement failure uses identical provider payload and idempotency key',async()=>{
 const sent=[];let first=true;
 const handler=createPackageEmailHandler({env:key=>settings[key],fetch:async(url,options)=>{
  if(url.endsWith('/claim_package_request_emails'))return json([{...event,lease_token:first?'lease-1':'lease-2'}]);
  if(url==='https://api.resend.com/emails'){sent.push({headers:options.headers,body:options.body});return json({id:'same-email-id'});}
  if(url.endsWith('/finish_package_request_email')){if(first){first=false;return new Response('queue failure',{status:503});}return new Response(null,{status:204});}
  throw new Error('Unexpected request');
 }});
 assert.equal((await handler(invoke())).status,503);assert.equal((await handler(invoke())).status,200);
 assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);
});


test('production recipient is controlled only by the server setting',async()=>{
 const mail=[];
 const handler=createPackageEmailHandler({env:key=>key==='PACKAGE_EMAIL_TO'?'a.rafailidou@yahoo.com':settings[key],fetch:async(url,options)=>{
  if(url.endsWith('/claim_package_request_emails'))return json([event]);
  if(url==='https://api.resend.com/emails'){mail.push(JSON.parse(options.body));return json({id:'production-email'});}
  if(url.endsWith('/finish_package_request_email'))return new Response(null,{status:204});
  throw new Error('Unexpected request');
 }});
 assert.equal((await handler(invoke())).status,200);
 assert.deepEqual(mail[0].to,['a.rafailidou@yahoo.com']);
});
