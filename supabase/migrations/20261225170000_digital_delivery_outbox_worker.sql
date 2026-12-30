-- Durable outbox for paid digital orders. No plaintext card data is stored here.
create table if not exists app_private.digital_delivery_jobs (
  order_id uuid primary key references public.orders(id) on delete cascade,
  user_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending','processing','completed','failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  available_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists digital_delivery_jobs_ready_idx
  on app_private.digital_delivery_jobs(status, available_at, locked_until);

alter table app_private.digital_delivery_jobs enable row level security;
revoke all on app_private.digital_delivery_jobs from public, anon, authenticated, service_role;

create or replace function app_private.enqueue_paid_digital_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    insert into app_private.digital_delivery_jobs(order_id,user_id)
    values(new.id,new.user_id)
    on conflict(order_id) do update
      set user_id = excluded.user_id,
          status = case
            when app_private.digital_delivery_jobs.status = 'completed' then 'completed'
            else 'pending'
          end,
          available_at = least(app_private.digital_delivery_jobs.available_at, now()),
          updated_at = now();
  end if;
  return new;
end;
$function$;

drop trigger if exists enqueue_paid_digital_order on public.orders;
create trigger enqueue_paid_digital_order
after update of status on public.orders
for each row execute function app_private.enqueue_paid_digital_order();

create or replace function app_private.claim_digital_delivery_jobs(
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns table(order_id uuid,user_id uuid,attempt_count integer)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 25
     or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 600 then
    raise exception 'invalid_worker_claim' using errcode='22023';
  end if;

  return query
  with candidates as (
    select j.order_id
    from app_private.digital_delivery_jobs j
    where j.attempt_count < 8
      and j.available_at <= now()
      and (j.status in ('pending','failed')
        or (j.status='processing' and j.locked_until < now()))
    order by j.available_at,j.created_at
    for update skip locked
    limit p_limit
  )
  update app_private.digital_delivery_jobs j
  set status='processing',
      attempt_count=j.attempt_count+1,
      locked_until=now()+make_interval(secs=>p_lease_seconds),
      updated_at=now()
  from candidates c
  where j.order_id=c.order_id
  returning j.order_id,j.user_id,j.attempt_count;
end;
$function$;

create or replace function app_private.finish_digital_delivery_job(
  p_order_id uuid,
  p_success boolean,
  p_error_code text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_job app_private.digital_delivery_jobs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode='42501';
  end if;
  if p_order_id is null or p_success is null
     or (not p_success and p_error_code not in ('delivery_not_ready','decryption_failed','completion_failed','worker_error')) then
    raise exception 'invalid_worker_completion' using errcode='22023';
  end if;

  select * into v_job
  from app_private.digital_delivery_jobs
  where order_id=p_order_id
  for update;
  if not found then return false; end if;
  if v_job.status <> 'processing' then return false; end if;

  if p_success then
    update app_private.digital_delivery_jobs
    set status='completed',locked_until=null,last_error_code=null,
        completed_at=now(),updated_at=now()
    where order_id=p_order_id;
  elsif v_job.attempt_count >= 8 then
    update app_private.digital_delivery_jobs
    set status='failed',locked_until=null,last_error_code=p_error_code,updated_at=now()
    where order_id=p_order_id;
  else
    update app_private.digital_delivery_jobs
    set status='pending',locked_until=null,last_error_code=p_error_code,
        available_at=now()+make_interval(secs=>least(900,(power(2,v_job.attempt_count)::integer)*15)),
        updated_at=now()
    where order_id=p_order_id;
  end if;
  return true;
end;
$function$;

create or replace function public.claim_digital_delivery_jobs(
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns table(order_id uuid,user_id uuid,attempt_count integer)
language sql
security definer
set search_path = ''
as $function$
  select * from app_private.claim_digital_delivery_jobs(p_limit,p_lease_seconds);
$function$;

create or replace function public.finish_digital_delivery_job(
  p_order_id uuid,p_success boolean,p_error_code text default null
)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select app_private.finish_digital_delivery_job(p_order_id,p_success,p_error_code);
$function$;

revoke all on function app_private.claim_digital_delivery_jobs(integer,integer) from public,anon,authenticated;
revoke all on function app_private.finish_digital_delivery_job(uuid,boolean,text) from public,anon,authenticated;
revoke all on function public.claim_digital_delivery_jobs(integer,integer) from public,anon,authenticated;
revoke all on function public.finish_digital_delivery_job(uuid,boolean,text) from public,anon,authenticated;
grant execute on function app_private.claim_digital_delivery_jobs(integer,integer) to service_role;
grant execute on function app_private.finish_digital_delivery_job(uuid,boolean,text) to service_role;
grant execute on function public.claim_digital_delivery_jobs(integer,integer) to service_role;
grant execute on function public.finish_digital_delivery_job(uuid,boolean,text) to service_role;
