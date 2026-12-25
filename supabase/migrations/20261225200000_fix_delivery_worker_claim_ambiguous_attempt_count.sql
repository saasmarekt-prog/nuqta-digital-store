create or replace function app_private.claim_digital_delivery_jobs(
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns table(order_id uuid, user_id uuid, attempt_count integer)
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

  update app_private.digital_delivery_jobs as j
  set status='failed', locked_until=null, last_error_code='worker_error', updated_at=now()
  where j.status='processing' and j.locked_until < now() and j.attempt_count >= 8;

  return query
  with candidates as (
    select j.order_id
    from app_private.digital_delivery_jobs as j
    where j.attempt_count < 8
      and j.available_at <= now()
      and (j.status in ('pending','failed') or (j.status='processing' and j.locked_until < now()))
    order by j.available_at, j.created_at
    limit p_limit
    for update skip locked
  )
  update app_private.digital_delivery_jobs as j
  set status='processing',
      attempt_count=j.attempt_count+1,
      locked_until=now()+make_interval(secs=>p_lease_seconds),
      updated_at=now()
  from candidates as c
  where j.order_id=c.order_id
  returning j.order_id,j.user_id,j.attempt_count;
end;
$function$;
