-- Run AFTER deploying package-request-email and configuring its secrets.
-- Replace these two placeholders; the job secret must match the function secret.
-- Supabase Vault keeps the job credential out of the scheduled SQL text.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

do $$
declare
 v_url text:='https://YOUR_PROJECT.supabase.co/functions/v1/package-request-email';
 v_secret text:='REPLACE_WITH_THE_SAME_PACKAGE_EMAIL_JOB_SECRET';
 v_id uuid;
begin
 if position('YOUR_PROJECT' in v_url)>0 or position('REPLACE_WITH' in v_secret)>0 or length(v_secret)<32 then
  raise exception 'Set your deployed function URL and a job secret of at least 32 characters first.';
 end if;
 select id into v_id from vault.secrets where name='package_email_function_url';
 if v_id is null then perform vault.create_secret(v_url,'package_email_function_url');
 else perform vault.update_secret(v_id,v_url,'package_email_function_url'); end if;
 select id into v_id from vault.secrets where name='package_email_job_secret';
 if v_id is null then perform vault.create_secret(v_secret,'package_email_job_secret');
 else perform vault.update_secret(v_id,v_secret,'package_email_job_secret'); end if;
end $$;

select cron.schedule('package-request-email','* * * * *',$job$
 select net.http_post(
  url:=(select decrypted_secret from vault.decrypted_secrets where name='package_email_function_url'),
  headers:=jsonb_build_object('Content-Type','application/json','x-package-email-secret',(select decrypted_secret from vault.decrypted_secrets where name='package_email_job_secret')),
  body:='{}'::jsonb,timeout_milliseconds:=60000
 );
$job$);
