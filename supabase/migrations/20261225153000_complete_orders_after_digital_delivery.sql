-- Complete an order only when every purchased unit has a completed delivery record.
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

  if v_delivery.status <> 'delivered' then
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
  end if;

  -- Fulfil only if every order line has exactly its purchased quantity delivered.
  if not exists (
    select 1 from public.gift_card_deliveries d
    where d.order_id = v_delivery.order_id and d.status <> 'delivered'
  ) and not exists (
    select 1
    from public.order_items oi
    left join (
      select d.order_item_id, count(*)::integer as delivered_count
      from public.gift_card_deliveries d
      where d.order_id = v_delivery.order_id and d.status = 'delivered'
      group by d.order_item_id
    ) delivered on delivered.order_item_id = oi.id
    where oi.order_id = v_delivery.order_id
      and coalesce(delivered.delivered_count, 0) <> oi.quantity
  ) and exists (
    select 1 from public.gift_card_deliveries d
    where d.order_id = v_delivery.order_id
  ) then
    update public.orders
    set status = 'fulfilled', updated_at = now()
    where id = v_delivery.order_id and status in ('paid','processing');
  end if;

  return true;
end;
$function$;

revoke all on function app_private.complete_order_gift_card_delivery(uuid, integer) from public, anon, authenticated;
grant execute on function app_private.complete_order_gift_card_delivery(uuid, integer) to service_role;

create or replace function public.complete_order_gift_card_delivery(
  p_delivery_id uuid,
  p_attempt_number integer
)
returns boolean
language sql
set search_path = ''
as $function$
  select app_private.complete_order_gift_card_delivery(p_delivery_id, p_attempt_number);
$function$;

revoke all on function public.complete_order_gift_card_delivery(uuid, integer) from public, anon, authenticated;
grant execute on function public.complete_order_gift_card_delivery(uuid, integer) to service_role;
