-- Atomic, owner-bound gift-card delivery after verified payment.
-- This migration is source-only until explicitly applied in an approved environment.

create or replace function app_private.prepare_order_gift_card_deliveries(
  p_order_id uuid,
  p_user_id uuid
)
returns table (
  delivery_id uuid,
  order_item_id uuid,
  gift_card_id uuid,
  code_last4 text,
  ciphertext bytea,
  nonce bytea,
  key_version text,
  attempt_number integer,
  already_delivered boolean
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_delivery public.gift_card_deliveries%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_order_id is null or p_user_id is null then
    raise exception 'delivery_arguments_required' using errcode = '22023';
  end if;

  select o.* into v_order
  from public.orders o
  where o.id = p_order_id and o.user_id = p_user_id
  for update;

  if not found then raise exception 'order_not_found' using errcode = 'P0002'; end if;
  if v_order.status not in ('paid','processing','fulfilled') then
    raise exception 'order_not_paid' using errcode = '55000';
  end if;

  -- Every order line must have exactly its purchased quantity reserved and consumed.
  if exists (
    select 1
    from public.order_items oi
    left join (
      select ri.order_item_id, count(*)::integer as consumed_count
      from public.inventory_reservation_items ri
      join public.inventory_reservations r on r.id = ri.reservation_id
      join public.gift_cards gc on gc.id = ri.gift_card_id
      join app_private.gift_card_secrets s on s.gift_card_id = gc.id
      where r.order_id = p_order_id
        and r.user_id = p_user_id
        and r.status = 'confirmed'
        and ri.status = 'consumed'
        and gc.status = 'sold'
      group by ri.order_item_id
    ) consumed on consumed.order_item_id = oi.id
    where oi.order_id = p_order_id
      and coalesce(consumed.consumed_count, 0) <> oi.quantity
  ) then
    raise exception 'paid_order_inventory_mismatch' using errcode = '40001';
  end if;

  if not exists (
    select 1
    from public.inventory_reservation_items ri
    join public.inventory_reservations r on r.id = ri.reservation_id
    join public.gift_cards gc on gc.id = ri.gift_card_id
    join app_private.gift_card_secrets s on s.gift_card_id = gc.id
    where r.order_id = p_order_id
      and r.user_id = p_user_id
      and r.status = 'confirmed'
      and ri.status = 'consumed'
      and gc.status = 'sold'
  ) then
    raise exception 'paid_order_has_no_deliverable_cards' using errcode = '55000';
  end if;

  insert into public.gift_card_deliveries(
    order_id, order_item_id, gift_card_id, variant_id, user_id,
    status, idempotency_key
  )
  select p_order_id, ri.order_item_id, gc.id, gc.variant_id, p_user_id,
         'pending', p_order_id::text || ':' || gc.id::text
  from public.inventory_reservation_items ri
  join public.inventory_reservations r on r.id = ri.reservation_id
  join public.gift_cards gc on gc.id = ri.gift_card_id
  join app_private.gift_card_secrets s on s.gift_card_id = gc.id
  where r.order_id = p_order_id
    and r.user_id = p_user_id
    and r.status = 'confirmed'
    and ri.status = 'consumed'
    and gc.status = 'sold'
  on conflict on constraint gift_card_deliveries_order_card_unique do nothing;

  -- Rate-limit repeat reveals at the order level. The order row is already
  -- locked above, so concurrent requests for this order serialize here.
  -- The check runs before any replay counters or audit rows are changed.
  if exists (
    select 1
    from public.gift_card_deliveries d
    where d.order_id = p_order_id
      and d.user_id = p_user_id
      and d.status = 'delivered'
      and d.last_attempt_at > now() - interval '10 seconds'
  ) and not exists (
    select 1
    from public.gift_card_deliveries d
    where d.order_id = p_order_id
      and d.user_id = p_user_id
      and d.status <> 'delivered'
  ) then
    raise exception 'delivery_replay_rate_limited' using errcode = '55P03';
  end if;

  for v_delivery in
    select d.*
    from public.gift_card_deliveries d
    where d.order_id = p_order_id and d.user_id = p_user_id
    order by d.created_at, d.id
    for update
  loop
    if v_delivery.status = 'delivered' then
      update public.gift_card_deliveries d
      set attempt_count = d.attempt_count + 1,
          last_attempt_at = now(),
          updated_at = now()
      where d.id = v_delivery.id
      returning d.* into v_delivery;

      insert into public.gift_card_delivery_attempts(
        delivery_id, order_id, user_id, attempt_number, outcome
      ) values (
        v_delivery.id, p_order_id, p_user_id, v_delivery.attempt_count, 'replayed'
      );
    elsif v_delivery.status = 'processing'
       and v_delivery.last_attempt_at > now() - interval '2 minutes' then
      raise exception 'delivery_attempt_in_progress' using errcode = '55P03';
    else
      update public.gift_card_deliveries d
      set status = 'processing',
          attempt_count = d.attempt_count + 1,
          last_attempt_at = now(),
          last_error_code = null,
          updated_at = now()
      where d.id = v_delivery.id
      returning d.* into v_delivery;
    end if;
  end loop;

  return query
  select d.id, d.order_item_id, d.gift_card_id, gc.code_last4,
         s.ciphertext, s.nonce, s.key_version, d.attempt_count,
         (d.status = 'delivered')
  from public.gift_card_deliveries d
  join public.gift_cards gc on gc.id = d.gift_card_id
  join app_private.gift_card_secrets s on s.gift_card_id = gc.id
  where d.order_id = p_order_id and d.user_id = p_user_id
  order by d.created_at, d.id;
end;
$function$;

create or replace function app_private.complete_order_gift_card_delivery(
  p_delivery_id uuid,
  p_attempt_number integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_delivery public.gift_card_deliveries%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_delivery_id is null or p_attempt_number is null or p_attempt_number < 1 then
    raise exception 'invalid_delivery_completion' using errcode = '22023';
  end if;

  select d.* into v_delivery
  from public.gift_card_deliveries d
  where d.id = p_delivery_id
  for update;
  if not found then raise exception 'delivery_not_found' using errcode = 'P0002'; end if;

  if v_delivery.status = 'delivered' then return true; end if;
  if v_delivery.status <> 'processing' or v_delivery.attempt_count <> p_attempt_number then
    raise exception 'delivery_attempt_stale' using errcode = '40001';
  end if;

  update public.gift_card_deliveries
  set status = 'delivered', delivered_at = now(), last_attempt_at = now(),
      last_error_code = null, updated_at = now()
  where id = p_delivery_id;

  insert into public.gift_card_delivery_attempts(
    delivery_id, order_id, user_id, attempt_number, outcome
  ) values (
    v_delivery.id, v_delivery.order_id, v_delivery.user_id,
    p_attempt_number, 'delivered'
  );

  return true;
end;
$function$;

create or replace function app_private.fail_order_gift_card_delivery(
  p_delivery_id uuid,
  p_attempt_number integer,
  p_error_code text default 'decryption_failed'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_delivery public.gift_card_deliveries%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_delivery_id is null or p_attempt_number is null or p_attempt_number < 1
     or p_error_code is null
     or p_error_code not in ('decryption_failed', 'completion_failed') then
    raise exception 'invalid_delivery_failure' using errcode = '22023';
  end if;

  select d.* into v_delivery
  from public.gift_card_deliveries d
  where d.id = p_delivery_id
  for update;
  if not found then raise exception 'delivery_not_found' using errcode = 'P0002'; end if;
  if v_delivery.status <> 'processing' or v_delivery.attempt_count <> p_attempt_number then
    raise exception 'delivery_attempt_stale' using errcode = '40001';
  end if;

  update public.gift_card_deliveries
  set status = 'failed', last_error_code = p_error_code, updated_at = now()
  where id = p_delivery_id;

  insert into public.gift_card_delivery_attempts(
    delivery_id, order_id, user_id, attempt_number, outcome, error_code
  ) values (
    v_delivery.id, v_delivery.order_id, v_delivery.user_id,
    p_attempt_number, 'failed', p_error_code
  );

  return true;
end;
$function$;

revoke all on function app_private.prepare_order_gift_card_deliveries(uuid,uuid) from public, anon, authenticated;
revoke all on function app_private.complete_order_gift_card_delivery(uuid,integer) from public, anon, authenticated;
revoke all on function app_private.fail_order_gift_card_delivery(uuid,integer,text) from public, anon, authenticated;
grant execute on function app_private.prepare_order_gift_card_deliveries(uuid,uuid) to service_role;
grant execute on function app_private.complete_order_gift_card_delivery(uuid,integer) to service_role;
grant execute on function app_private.fail_order_gift_card_delivery(uuid,integer,text) to service_role;

create or replace function public.prepare_order_gift_card_deliveries(p_order_id uuid, p_user_id uuid)
returns table (
  delivery_id uuid, order_item_id uuid, gift_card_id uuid, code_last4 text,
  ciphertext bytea, nonce bytea, key_version text, attempt_number integer,
  already_delivered boolean
)
language sql
security invoker
set search_path = ''
as $function$
  select * from app_private.prepare_order_gift_card_deliveries(p_order_id, p_user_id);
$function$;

create or replace function public.complete_order_gift_card_delivery(p_delivery_id uuid, p_attempt_number integer)
returns boolean
language sql
security invoker
set search_path = ''
as $function$
  select app_private.complete_order_gift_card_delivery(p_delivery_id, p_attempt_number);
$function$;

create or replace function public.fail_order_gift_card_delivery(
  p_delivery_id uuid,
  p_attempt_number integer,
  p_error_code text default 'decryption_failed'
)
returns boolean
language sql
security invoker
set search_path = ''
as $function$
  select app_private.fail_order_gift_card_delivery(p_delivery_id, p_attempt_number, p_error_code);
$function$;

revoke all on function public.prepare_order_gift_card_deliveries(uuid,uuid) from public, anon, authenticated;
revoke all on function public.complete_order_gift_card_delivery(uuid,integer) from public, anon, authenticated;
revoke all on function public.fail_order_gift_card_delivery(uuid,integer,text) from public, anon, authenticated;
grant execute on function public.prepare_order_gift_card_deliveries(uuid,uuid) to service_role;
grant execute on function public.complete_order_gift_card_delivery(uuid,integer) to service_role;
grant execute on function public.fail_order_gift_card_delivery(uuid,integer,text) to service_role;
