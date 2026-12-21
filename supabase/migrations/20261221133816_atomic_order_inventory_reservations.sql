create table if not exists public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  user_id uuid not null,
  status text not null default 'active'
    check (status in ('active','confirmed','released','expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  released_at timestamptz
);

create unique index if not exists inventory_reservations_one_active_per_order
  on public.inventory_reservations(order_id) where status = 'active';
create index if not exists inventory_reservations_expiry_idx
  on public.inventory_reservations(expires_at) where status = 'active';
create index if not exists inventory_reservations_user_created_idx
  on public.inventory_reservations(user_id, created_at desc);

create table if not exists public.inventory_reservation_items (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.inventory_reservations(id) on delete restrict,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  gift_card_id uuid not null references public.gift_cards(id) on delete restrict,
  status text not null default 'reserved'
    check (status in ('reserved','consumed','released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (reservation_id, gift_card_id)
);

create unique index if not exists inventory_reservation_items_card_active
  on public.inventory_reservation_items(gift_card_id) where status = 'reserved';
create index if not exists inventory_reservation_items_reservation_idx
  on public.inventory_reservation_items(reservation_id);
create index if not exists inventory_reservation_items_order_item_idx
  on public.inventory_reservation_items(order_item_id);

alter table public.inventory_reservations enable row level security;
alter table public.inventory_reservation_items enable row level security;
revoke all on public.inventory_reservations from anon, authenticated;
revoke all on public.inventory_reservation_items from anon, authenticated;
grant select, insert, update, delete on public.inventory_reservations to service_role;
grant select, insert, update, delete on public.inventory_reservation_items to service_role;

create or replace function app_private.reserve_order_inventory(
  p_order_id uuid,
  p_ttl_minutes integer default 15
)
returns table (reservation_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_order_user uuid;
  v_order_status text;
  v_existing public.inventory_reservations%rowtype;
  v_reservation_id uuid;
  v_expires_at timestamptz;
  v_item record;
  v_card record;
  v_reserved integer;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;
  if p_order_id is null or p_ttl_minutes is null or p_ttl_minutes < 5 or p_ttl_minutes > 30 then
    raise exception 'invalid_reservation_request' using errcode = '22023';
  end if;

  select o.user_id, o.status
    into v_order_user, v_order_status
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found or v_order_user <> v_uid then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if v_order_status not in ('pending','awaiting_payment') then
    raise exception 'order_not_reservable' using errcode = '55000';
  end if;

  select r.* into v_existing
  from public.inventory_reservations r
  where r.order_id = p_order_id and r.status = 'active'
  for update;

  if found and v_existing.expires_at > now() then
    return query select v_existing.id, v_existing.expires_at;
    return;
  elsif found then
    update public.gift_cards gc
      set status = 'available', updated_at = now()
    from public.inventory_reservation_items ri
    where ri.reservation_id = v_existing.id
      and ri.gift_card_id = gc.id
      and ri.status = 'reserved'
      and gc.status = 'reserved';
    update public.inventory_reservation_items
      set status = 'released', updated_at = now()
    where reservation_id = v_existing.id and status = 'reserved';
    update public.inventory_reservations
      set status = 'expired', released_at = now(), updated_at = now()
    where id = v_existing.id;
  end if;

  if not exists (select 1 from public.order_items oi where oi.order_id = p_order_id) then
    raise exception 'order_has_no_items' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.order_items oi
    where oi.order_id = p_order_id and oi.variant_id is null
  ) then
    raise exception 'order_item_missing_variant' using errcode = '22023';
  end if;

  v_expires_at := now() + make_interval(mins => p_ttl_minutes);
  insert into public.inventory_reservations(order_id, user_id, status, expires_at)
  values (p_order_id, v_uid, 'active', v_expires_at)
  returning id into v_reservation_id;

  for v_item in
    select oi.id, oi.variant_id, oi.quantity
    from public.order_items oi
    where oi.order_id = p_order_id
    order by oi.id
  loop
    v_reserved := 0;
    for v_card in
      select gc.id
      from public.gift_cards gc
      join public.gift_card_batches gb on gb.id = gc.batch_id
      where gc.variant_id = v_item.variant_id
        and gc.status = 'available'
        and (gc.expires_at is null or gc.expires_at > now())
        and gb.status in ('approved','active')
      order by gc.created_at, gc.id
      limit v_item.quantity
      for update of gc skip locked
    loop
      insert into public.inventory_reservation_items(
        reservation_id, order_item_id, gift_card_id, status
      ) values (
        v_reservation_id, v_item.id, v_card.id, 'reserved'
      );

      update public.gift_cards
        set status = 'reserved', updated_at = now()
      where id = v_card.id and status = 'available';

      if not found then
        raise exception 'inventory_race_detected' using errcode = '40001';
      end if;
      v_reserved := v_reserved + 1;
    end loop;

    if v_reserved <> v_item.quantity then
      raise exception 'insufficient_inventory_for_variant:%', v_item.variant_id
        using errcode = 'P0001';
    end if;
  end loop;

  update public.orders
    set status = 'awaiting_payment', updated_at = now()
  where id = p_order_id and status = 'pending';

  return query select v_reservation_id, v_expires_at;
end;
$$;

create or replace function public.reserve_order_inventory(
  p_order_id uuid,
  p_ttl_minutes integer default 15
)
returns table (reservation_id uuid, expires_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select * from app_private.reserve_order_inventory(p_order_id, p_ttl_minutes);
$$;

revoke all on function app_private.reserve_order_inventory(uuid, integer) from public, anon, authenticated;
grant execute on function app_private.reserve_order_inventory(uuid, integer) to authenticated;
revoke all on function public.reserve_order_inventory(uuid, integer) from public, anon;
grant execute on function public.reserve_order_inventory(uuid, integer) to authenticated;

create or replace function app_private.release_order_inventory(
  p_reservation_id uuid,
  p_expired boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res public.inventory_reservations%rowtype;
begin
  select r.* into v_res
  from public.inventory_reservations r
  where r.id = p_reservation_id
  for update;

  if not found then return false; end if;
  if v_res.status <> 'active' then return false; end if;

  update public.gift_cards gc
    set status = 'available', updated_at = now()
  from public.inventory_reservation_items ri
  where ri.reservation_id = v_res.id
    and ri.gift_card_id = gc.id
    and ri.status = 'reserved'
    and gc.status = 'reserved';

  update public.inventory_reservation_items
    set status = 'released', updated_at = now()
  where reservation_id = v_res.id and status = 'reserved';

  update public.inventory_reservations
    set status = case when p_expired then 'expired' else 'released' end,
        released_at = now(), updated_at = now()
  where id = v_res.id;

  return true;
end;
$$;

create or replace function public.release_order_inventory(
  p_reservation_id uuid,
  p_expired boolean default false
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.release_order_inventory(p_reservation_id, p_expired);
$$;

revoke all on function app_private.release_order_inventory(uuid, boolean) from public, anon, authenticated;
grant execute on function app_private.release_order_inventory(uuid, boolean) to service_role;
revoke all on function public.release_order_inventory(uuid, boolean) from public, anon, authenticated;
grant execute on function public.release_order_inventory(uuid, boolean) to service_role;

create or replace function app_private.confirm_order_inventory(p_reservation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res public.inventory_reservations%rowtype;
  v_expected integer;
  v_updated integer;
begin
  select r.* into v_res
  from public.inventory_reservations r
  where r.id = p_reservation_id
  for update;

  if not found then raise exception 'reservation_not_found' using errcode = 'P0002'; end if;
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

create or replace function public.confirm_order_inventory(p_reservation_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.confirm_order_inventory(p_reservation_id);
$$;

revoke all on function app_private.confirm_order_inventory(uuid) from public, anon, authenticated;
grant execute on function app_private.confirm_order_inventory(uuid) to service_role;
revoke all on function public.confirm_order_inventory(uuid) from public, anon, authenticated;
grant execute on function public.confirm_order_inventory(uuid) to service_role;
