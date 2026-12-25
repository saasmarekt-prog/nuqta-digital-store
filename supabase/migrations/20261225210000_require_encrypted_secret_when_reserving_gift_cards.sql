create or replace function app_private.reserve_order_inventory(
  p_order_id uuid,
  p_ttl_minutes integer default 15,
  p_user_id uuid default null
)
returns table(reservation_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_auth_uid uuid := auth.uid();
  v_uid uuid := coalesce(auth.uid(), p_user_id);
  v_order_user uuid;
  v_order_status text;
  v_existing public.inventory_reservations%rowtype;
  v_reservation_id uuid;
  v_expires_at timestamptz;
  v_item record;
  v_card record;
  v_reserved integer;
begin
  if v_auth_uid is null and coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  if v_auth_uid is not null and p_user_id is not null and v_auth_uid <> p_user_id then
    raise exception 'user_mismatch' using errcode='42501';
  end if;
  if v_uid is null or p_order_id is null or p_ttl_minutes is null or p_ttl_minutes < 5 or p_ttl_minutes > 30 then
    raise exception 'invalid_reservation_request' using errcode='22023';
  end if;

  select o.user_id,o.status into v_order_user,v_order_status
  from public.orders o where o.id=p_order_id for update;
  if not found or v_order_user <> v_uid then raise exception 'order_not_found' using errcode='P0002'; end if;
  if v_order_status not in ('pending','awaiting_payment') then raise exception 'order_not_reservable' using errcode='55000'; end if;

  select r.* into v_existing from public.inventory_reservations r
  where r.order_id=p_order_id and r.status='active' for update;
  if found and v_existing.expires_at > now() then
    return query select v_existing.id,v_existing.expires_at; return;
  elsif found then
    update public.gift_cards gc set status='available',updated_at=now()
    from public.inventory_reservation_items ri
    where ri.reservation_id=v_existing.id and ri.gift_card_id=gc.id
      and ri.status='reserved' and gc.status='reserved';
    update public.inventory_reservation_items set status='released',updated_at=now()
    where reservation_id=v_existing.id and status='reserved';
    update public.inventory_reservations set status='expired',released_at=now(),updated_at=now()
    where id=v_existing.id;
  end if;

  if not exists(select 1 from public.order_items oi where oi.order_id=p_order_id) then
    raise exception 'order_has_no_items' using errcode='22023';
  end if;
  if exists(select 1 from public.order_items oi where oi.order_id=p_order_id and oi.variant_id is null) then
    raise exception 'order_item_missing_variant' using errcode='22023';
  end if;

  v_expires_at := now()+make_interval(mins=>p_ttl_minutes);
  insert into public.inventory_reservations(order_id,user_id,status,expires_at)
  values(p_order_id,v_uid,'active',v_expires_at) returning id into v_reservation_id;

  for v_item in
    select oi.id,oi.variant_id,oi.quantity from public.order_items oi
    where oi.order_id=p_order_id order by oi.id
  loop
    v_reserved := 0;
    for v_card in
      select gc.id
      from public.gift_cards gc
      join public.gift_card_batches gb on gb.id=gc.batch_id
      join app_private.gift_card_secrets secret on secret.gift_card_id=gc.id
      where gc.variant_id=v_item.variant_id and gc.status='available'
        and (gc.expires_at is null or gc.expires_at>now())
        and gb.status in ('approved','active')
        and (gb.supplier_id is null or exists (
          select 1 from public.suppliers s
          join public.supplier_products sp on sp.supplier_id=s.id
            and sp.variant_id=v_item.variant_id and sp.status='active'
          where s.id=gb.supplier_id and s.status='active'
        ))
      order by gc.created_at,gc.id limit v_item.quantity for update of gc skip locked
    loop
      insert into public.inventory_reservation_items(reservation_id,order_item_id,gift_card_id,status)
      values(v_reservation_id,v_item.id,v_card.id,'reserved');
      update public.gift_cards set status='reserved',updated_at=now()
      where id=v_card.id and status='available';
      if not found then raise exception 'inventory_race_detected' using errcode='40001'; end if;
      v_reserved := v_reserved+1;
    end loop;
    if v_reserved <> v_item.quantity then
      raise exception 'insufficient_inventory_for_variant:%',v_item.variant_id using errcode='P0001';
    end if;
  end loop;

  update public.orders set status='awaiting_payment',updated_at=now()
  where id=p_order_id and status='pending';
  return query select v_reservation_id,v_expires_at;
end;
$function$;
