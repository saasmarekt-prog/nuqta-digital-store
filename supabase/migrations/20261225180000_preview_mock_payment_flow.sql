create or replace function app_private.process_mock_payment(
  p_payment_intent_id uuid,
  p_outcome text,
  p_event_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_pi public.payment_intents%rowtype;
  v_res public.inventory_reservations%rowtype;
  v_order_status text;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  if p_payment_intent_id is null
     or p_outcome not in ('succeeded', 'failed', 'cancelled')
     or p_event_id is null
     or length(p_event_id) < 8
     or length(p_event_id) > 200 then
    raise exception 'invalid_mock_payment_request' using errcode = '22023';
  end if;

  select * into v_pi
  from public.payment_intents
  where id = p_payment_intent_id
  for update;

  if not found or v_pi.provider_code <> 'mock' then
    raise exception 'mock_payment_intent_not_found' using errcode = 'P0002';
  end if;

  if v_pi.status in ('succeeded', 'failed', 'cancelled', 'refunded') then
    select o.status into v_order_status
    from public.orders o where o.id = v_pi.order_id;
    return jsonb_build_object('ok', true, 'status', v_pi.status, 'order_status', v_order_status, 'replayed', true);
  end if;

  insert into public.payment_events(
    payment_intent_id, provider_code, provider_event_id,
    signature_verified, event_type, payload
  )
  values (
    v_pi.id, 'mock', p_event_id, true, upper(p_outcome),
    jsonb_build_object('mode', 'preview_mock', 'outcome', p_outcome)
  )
  on conflict (provider_code, provider_event_id) do nothing;

  if p_outcome = 'succeeded' then
    update public.payment_intents
    set status = 'succeeded', updated_at = pg_catalog.now()
    where id = v_pi.id;

    select r.* into v_res
    from public.inventory_reservations r
    where r.order_id = v_pi.order_id
      and r.user_id = v_pi.user_id
      and r.status = 'active'
      and r.expires_at > pg_catalog.now()
    order by r.created_at desc
    limit 1
    for update;

    if not found then
      raise exception 'active_inventory_reservation_not_found' using errcode = '55000';
    end if;

    perform app_private.confirm_order_inventory(v_res.id, v_pi.id);

    return jsonb_build_object('ok', true, 'status', 'succeeded', 'order_id', v_pi.order_id);
  end if;

  update public.payment_intents
  set status = case when p_outcome = 'failed' then 'failed' else 'cancelled' end,
      updated_at = pg_catalog.now()
  where id = v_pi.id;

  select r.* into v_res
  from public.inventory_reservations r
  where r.order_id = v_pi.order_id
    and r.user_id = v_pi.user_id
    and r.status = 'active'
  order by r.created_at desc
  limit 1
  for update;

  if found then
    perform public.release_order_inventory(v_res.id, false);
  end if;

  update public.orders
  set status = case when p_outcome = 'failed' then 'failed' else 'cancelled' end,
      updated_at = pg_catalog.now()
  where id = v_pi.order_id
    and status in ('pending', 'awaiting_payment');

  return jsonb_build_object(
    'ok', true,
    'status', case when p_outcome = 'failed' then 'failed' else 'cancelled' end,
    'order_id', v_pi.order_id
  );
end;
$function$;

revoke all on function app_private.process_mock_payment(uuid, text, text) from public, anon, authenticated;
grant execute on function app_private.process_mock_payment(uuid, text, text) to service_role;
