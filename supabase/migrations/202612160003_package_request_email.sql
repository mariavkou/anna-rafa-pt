-- Queue one private email event per newly submitted package. No historical backfill.
create table public.package_request_emails (
 request_id uuid primary key,
 payload jsonb not null,
 state text not null default 'pending' check(state in ('pending','processing','sent','failed')),
 attempts integer not null default 0,
 first_attempt_at timestamptz,
 next_attempt_at timestamptz not null default now(),
 lease_token uuid,
 lease_until timestamptz,
 provider_id text,
 sent_at timestamptz,
 last_error text,
 created_at timestamptz not null default now()
);
alter table public.package_request_emails enable row level security;
revoke all on public.package_request_emails from public,anon,authenticated;
create index package_email_pending on public.package_request_emails(next_attempt_at) where state in ('pending','processing');

create function public.queue_package_request_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_name text; v_email text; v_product public.products;
begin
 if NEW.status<>'pending' then return NEW; end if;
 if TG_TABLE_NAME='customer_packages' then
  -- Claiming a guest's package is an ownership transfer, not a new request.
  if exists(select 1 from public.guest_package_requests where id=NEW.id) then return NEW; end if;
  select name,email into v_name,v_email from public.profiles where id=NEW.customer_id;
 else
  v_name:=NEW.name;v_email:=NEW.email;
 end if;
 select * into strict v_product from public.products where id=NEW.product_id;
 insert into public.package_request_emails(request_id,payload)
 values(NEW.id,jsonb_build_object('name',coalesce(nullif(trim(v_name),''),v_email,'Customer'),
  'email',v_email,'kind',v_product.kind,'sessions',v_product.sessions,'requested_at',NEW.created_at))
 on conflict(request_id) do nothing;
 return NEW;
end $$;
revoke execute on function public.queue_package_request_email() from public,anon,authenticated;
create trigger email_new_account_package after insert on public.customer_packages for each row execute function public.queue_package_request_email();
create trigger email_new_guest_package after insert on public.guest_package_requests for each row execute function public.queue_package_request_email();

-- A short lease prevents two workers from sending the same queued message.
create function public.claim_package_request_emails() returns table(request_id uuid,payload jsonb,lease_token uuid)
language plpgsql security definer set search_path='' as $$
begin
 -- Resend retains idempotency keys for 24h. Stop uncertain retries before expiry.
 update public.package_request_emails e set state='failed',last_error='Automatic retry window expired; review provider delivery before retrying.'
 where e.state in ('pending','processing') and e.first_attempt_at<now()-interval '23 hours' and coalesce(e.lease_until,now())<=now();
 update public.package_request_emails e set state='failed',last_error='Retry limit reached; review provider delivery before retrying.' where e.state='processing' and e.attempts>=6 and e.lease_until<=now();
 return query
 with ready as (
  select e.request_id from public.package_request_emails e
  where e.attempts<6 and e.next_attempt_at<=now() and (e.state='pending' or e.state='processing' and e.lease_until<=now())
   and (e.first_attempt_at is null or e.first_attempt_at>=now()-interval '23 hours')
  order by e.created_at for update skip locked limit 5
 )
 update public.package_request_emails e set state='processing',attempts=e.attempts+1,
  first_attempt_at=coalesce(e.first_attempt_at,now()),lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes'
 from ready where e.request_id=ready.request_id
 returning e.request_id,e.payload,e.lease_token;
end $$;

create function public.finish_package_request_email(p_request uuid,p_lease uuid,p_provider text) returns void
language plpgsql security definer set search_path='' as $$
begin
 update public.package_request_emails set state='sent',provider_id=p_provider,sent_at=now(),lease_until=null,last_error=null
 where request_id=p_request and lease_token=p_lease and state='processing';
 if not found then raise exception 'Email delivery lease is no longer valid.'; end if;
end $$;

create function public.retry_package_request_email(p_request uuid,p_lease uuid,p_error text) returns void
language plpgsql security definer set search_path='' as $$
begin
 update public.package_request_emails set state=case when attempts>=6 then 'failed' else 'pending' end,
  next_attempt_at=now()+make_interval(mins=>least(60,power(2,attempts-1)::integer)),lease_until=null,last_error=left(p_error,300)
 where request_id=p_request and lease_token=p_lease and state='processing';
end $$;
revoke execute on function public.claim_package_request_emails(),public.finish_package_request_email(uuid,uuid,text),public.retry_package_request_email(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_package_request_emails(),public.finish_package_request_email(uuid,uuid,text),public.retry_package_request_email(uuid,uuid,text) to service_role;
