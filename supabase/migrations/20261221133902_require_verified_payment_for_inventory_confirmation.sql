drop function if exists public.confirm_order_inventory(uuid);
drop function if exists app_private.confirm_order_inventory(uuid);

create or replace function app_private.confirm_order_inventory(
  p_reservation_id uuid,
  p_payment_intent_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res public.inventory_reservations%rowtype;
  v_payment public.payment_intents%rowtype;
  v_order_total numeric;
  v_order_currency character(3);
  v_expected integer;
  v_updated integer;
begin
  if p_reservation_id is null or p_payment_intent_id is null then
    raise exception 'payment_confirmation_arguments_required' using errcode = '22023';
  end if;

  select r.* into v_res
  from public.inventory_reservations r
  where r.id = p_reservation_id
  for update;

  if not found then raise exception 'reservation_not_found' using errcode = 'P0002'; end if;

  select pi.* into v_payment
  from public.payment_intents pi
  where pi.id = p_payment_intent_id
  for update;

  if not found
     or v_payment.status <> 'succeeded'
     or v_payment.order_id is distinct from v_res.order_id
     or v_payment.user_id is distinct from v_res.user_id then
    raise exception 'verified_payment_intent_required' using errcode = '55000';
  end if;

  select o.total, o.currency
    into v_order_total, v_order_currency
  from public.orders o
  where o.id = v_res.order_id;

  if v_payment.amount <> v_order_total or v_payment.currency <> v_order_currency then
    raise exception 'payment_amount_or_currency_mismatch' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.payment_events pe
    where pe.payment_intent_id = v_payment.id
      and pe.provider_code = v_payment.provider_code
      and pe.signature_verified = true
  ) then
    raise exception 'verified_provider_event_required' using errcode = '55000';
  end if;

  if v_res.status = 'confirmed' then return true; end if;
  if v_res.status <> 'active' or v_res.expires_at <= now() then
    raise exception 'reservation_not_active' using errcode = '55000';
  end if;

  select count(*) into v_expected
  from public.inventory_reservation_items ri
  where ri.reservation_id = v_res.id and ri.status = 'reserved';

  update public.gift_cards gc
    set status = 'sold', updated_at = now()
  from public.inventory_reservation_items ri
  where ri.reservation_id = v_res.id
    and ri.gift_card_id = gc.id
    and ri.status = 'reserved'
    and gc.status = 'reserved';

  get diagnostics v_updated = row_count;
  if v_updated <> v_expected then
    raise exception 'reservation_inventory_mismatch' using errcode = '40001';
  end if;

  update public.inventory_reservation_items
    set status = 'consumed', updated_at = now()
  where reservation_id = v_res.id and status = 'reserved';

  update public.inventory_reservations
    set status = 'confirmed', confirmed_at = now(), updated_at = now()
  where id = v_res.id;

  update public.orders
    set status = 'paid', updated_at = now()
  where id = v_res.order_id and status in ('pending','awaiting_payment');

  return true;
end;
$$;

create or replace function public.confirm_order_inventory(
  p_reservation_id uuid,
  p_payment_intent_id uuid
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.confirm_order_inventory(p_reservation_id, p_payment_intent_id);
$$;

revoke all on function app_private.confirm_order_inventory(uuid, uuid) from public, anon, authenticated;
grant execute on function app_private.confirm_order_inventory(uuid, uuid) to service_role;
revoke all on function public.confirm_order_inventory(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_order_inventory(uuid, uuid) to service_role;
