const TEST_RECIPIENT='mariavkourouni@gmail.com';
const FORMATS={online:'Online Personal Training',person:'In-Person Personal Training',duo:'In-Person Duo',group:'Semi-Personal Group Training'};

export function packageRequestMessage(event,siteUrl,from,recipient=TEST_RECIPIENT) {
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))throw new Error('Invalid notification recipient.');
  const admin=new URL('/admin.html#packages',siteUrl);
  if(!['https:','http:'].includes(admin.protocol))throw new Error('Invalid site URL.');
  const {name,email,kind,sessions}=event.payload;
  return {from,to:[recipient],subject:'New package request',
    text:`New package request\n\nCustomer: ${name}\n${email?`Email: ${email}\n`:''}Package: ${FORMATS[kind]||'Training'} · ${sessions} session${sessions===1?'':'s'}\n\nReview the request: ${admin.href}`};
}

export function createPackageEmailHandler({env,fetch:send=globalThis.fetch}) {
  return async request=>{
    if(request.method!=='POST')return new Response('Method not allowed',{status:405,headers:{Allow:'POST'}});
    const secret=env('PACKAGE_EMAIL_JOB_SECRET');
    if(!secret)return new Response('Email notifications are not configured',{status:503});
    if(request.headers.get('x-package-email-secret')!==secret)return new Response('Unauthorized',{status:401});
    const url=env('SUPABASE_URL'),serviceKey=env('SUPABASE_SERVICE_ROLE_KEY'),apiKey=env('RESEND_API_KEY'),from=env('PACKAGE_EMAIL_FROM'),site=env('PACKAGE_SITE_URL'),recipient=env('PACKAGE_EMAIL_TO')||TEST_RECIPIENT;
    if(!url||!serviceKey||!apiKey||!from||!site)return new Response('Email notifications are not configured',{status:503});
    async function rpc(name,body={}) {
      const result=await send(`${url.replace(/\/$/,'')}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
      if(!result.ok)throw new Error('Notification queue is unavailable.');
      return result.status===204?null:result.json();
    }
    try{
      // Validate configuration before claiming anything; never accept recipients
      // or message content from the caller's request body.
      packageRequestMessage({payload:{}},site,from,recipient);
      const events=await rpc('claim_package_request_emails');
      const outcomes=await Promise.all(events.map(async event=>{
        let providerId;
        try{
          const response=await send('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':`package-request/${event.request_id}`},body:JSON.stringify(packageRequestMessage(event,site,from,recipient)),signal:AbortSignal.timeout(15000)});
          if(!response.ok)throw new Error(`Email provider returned HTTP ${response.status}.`);
          providerId=(await response.json()).id;
          if(!providerId)throw new Error('Email provider did not acknowledge delivery.');
        }catch(error){
          // Keep errors free of customer data, credentials and provider response bodies.
          await rpc('retry_package_request_email',{p_request:event.request_id,p_lease:event.lease_token,p_error:/^Email provider /.test(error.message)?error.message:'Email provider request failed or timed out.'});
          return false;
        }
        // If acknowledgment fails, leave the lease to expire. A subsequent send
        // uses the same immutable payload/key, so the provider deduplicates it.
        await rpc('finish_package_request_email',{p_request:event.request_id,p_lease:event.lease_token,p_provider:providerId});
        return true;
      }));
      return Response.json({sent:outcomes.filter(Boolean).length,retry:outcomes.filter(x=>!x).length});
    }catch{
      return new Response('Email processing failed; queued requests are retained',{status:503});
    }
  };
}
