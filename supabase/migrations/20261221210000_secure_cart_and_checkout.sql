-- Secure customer cart, order creation and inventory reservation.
-- Applied to the production Supabase project on 2026-12-21.

create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity integer not null default 1 check (quantity between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cart_items_user_variant_key unique (user_id, variant_id)
);

create index if not exists cart_items_user_updated_idx on public.cart_items (user_id, updated_at desc);
create index if not exists cart_items_variant_id_idx on public.cart_items (variant_id);
alter table public.cart_items enable row level security;
drop policy if exists "Users manage their own cart items" on public.cart_items;
create policy "Users manage their own cart items" on public.cart_items
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.cart_items from anon, public;
grant select, insert, update, delete on public.cart_items to authenticated;

create or replace function app_private.add_to_cart(
  p_variant_id uuid, p_quantity integer default 1,
  p_market_code text default 'SA', p_currency text default 'SAR'
)
returns table (cart_item_id uuid, quantity integer)
language plpgsql security definer set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_cart_item_id uuid;
  v_quantity integer;
begin
  if v_uid is null then raise exception 'authentication_required' using errcode = '28000'; end if;
  if p_variant_id is null or p_quantity is null or p_quantity < 1 or p_quantity > 20
     or p_market_code !~ '^[A-Z0-9_-]{2,12}$' or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_cart_request' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.product_variants v
    join public.products p on p.id=v.product_id and p.status='active'
    join lateral (
      select x.id from public.product_variant_prices x
      where x.variant_id=v.id and x.status='active' and x.currency=upper(p_currency)
        and x.market_code in (upper(p_market_code),'GLOBAL')
        and (x.valid_from is null or x.valid_from<=now())
        and (x.valid_until is null or x.valid_until>now())
      order by case when x.market_code=upper(p_market_code) then 0 else 1 end limit 1
    ) price on true
    where v.id=p_variant_id and v.status='active'
      and exists (
        select 1 from public.gift_cards gc
        join public.gift_card_batches gb on gb.id=gc.batch_id
        where gc.variant_id=v.id and gc.status='available'
          and (gc.expires_at is null or gc.expires_at>now())
          and gb.status in ('approved','active')
          and (gb.supplier_id is null or exists (
            select 1 from public.suppliers s
            join public.supplier_products sp on sp.supplier_id=s.id
              and sp.variant_id=v.id and sp.status='active'
            where s.id=gb.supplier_id and s.status='active'
          ))
      )
  ) then raise exception 'variant_not_sellable' using errcode='P0001'; end if;

  insert into public.cart_items(user_id,variant_id,quantity)
  values(v_uid,p_variant_id,p_quantity)
  on conflict(user_id,variant_id)
  do update set quantity=public.cart_items.quantity+excluded.quantity,updated_at=now()
  where public.cart_items.quantity+excluded.quantity<=20
  returning id,public.cart_items.quantity into v_cart_item_id,v_quantity;
  if v_cart_item_id is null then raise exception 'cart_quantity_limit_exceeded' using errcode='22023'; end if;
  return query select v_cart_item_id,v_quantity;
end;
$function$;

create or replace function app_private.get_my_cart(
  p_market_code text default 'SA', p_currency text default 'SAR'
)
returns table (
  cart_item_id uuid, variant_id uuid, quantity integer, product_slug text,
  product_name jsonb, variant_name jsonb, denomination numeric,
  denomination_currency character, sale_price numeric, sale_currency character,
  available_quantity bigint
)
language plpgsql security definer set search_path = ''
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_market_code !~ '^[A-Z0-9_-]{2,12}$' or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_market_or_currency' using errcode='22023';
  end if;
  return query
  select ci.id,ci.variant_id,ci.quantity,p.slug,p.name,v.name,v.denomination,v.currency,
    price.sale_price,price.currency,coalesce(stock.available_quantity,0)::bigint
  from public.cart_items ci
  left join public.product_variants v on v.id=ci.variant_id and v.status='active'
  left join public.products p on p.id=v.product_id and p.status='active'
  left join lateral (
    select x.sale_price,x.currency from public.product_variant_prices x
    where x.variant_id=v.id and x.status='active' and x.currency=upper(p_currency)
      and x.market_code in (upper(p_market_code),'GLOBAL')
      and (x.valid_from is null or x.valid_from<=now())
      and (x.valid_until is null or x.valid_until>now())
    order by case when x.market_code=upper(p_market_code) then 0 else 1 end limit 1
  ) price on true
  left join lateral (
    select count(*)::bigint as available_quantity from public.gift_cards gc
    join public.gift_card_batches gb on gb.id=gc.batch_id
    where gc.variant_id=ci.variant_id and gc.status='available'
      and (gc.expires_at is null or gc.expires_at>now())
      and gb.status in ('approved','active')
      and (gb.supplier_id is null or exists (
        select 1 from public.suppliers s
        join public.supplier_products sp on sp.supplier_id=s.id
          and sp.variant_id=ci.variant_id and sp.status='active'
        where s.id=gb.supplier_id and s.status='active'
      ))
  ) stock on true
  where ci.user_id=v_uid order by ci.created_at asc;
end;
$function$;

revoke all on function app_private.add_to_cart(uuid,integer,text,text) from public,anon;
revoke all on function app_private.get_my_cart(text,text) from public,anon;
grant usage on schema app_private to authenticated;
grant execute on function app_private.add_to_cart(uuid,integer,text,text) to authenticated;
grant execute on function app_private.get_my_cart(text,text) to authenticated;

create or replace function public.add_to_cart(
  p_variant_id uuid, p_quantity integer default 1,
  p_market_code text default 'SA', p_currency text default 'SAR'
)
returns table(cart_item_id uuid,quantity integer)
language sql security invoker set search_path=''
as $function$ select * from app_private.add_to_cart(p_variant_id,p_quantity,p_market_code,p_currency); $function$;
create or replace function public.get_my_cart(p_market_code text default 'SA',p_currency text default 'SAR')
returns table (
  cart_item_id uuid,variant_id uuid,quantity integer,product_slug text,
  product_name jsonb,variant_name jsonb,denomination numeric,
  denomination_currency character,sale_price numeric,sale_currency character,available_quantity bigint
)
language sql stable security invoker set search_path=''
as $function$ select * from app_private.get_my_cart(p_market_code,p_currency); $function$;
revoke all on function public.add_to_cart(uuid,integer,text,text) from public,anon;
revoke all on function public.get_my_cart(text,text) from public,anon;
grant execute on function public.add_to_cart(uuid,integer,text,text) to authenticated;
grant execute on function public.get_my_cart(text,text) to authenticated;

create or replace function app_private.reserve_order_inventory(p_order_id uuid,p_ttl_minutes integer default 15)
returns table(reservation_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=''
as $function$
declare
  v_uid uuid:=auth.uid();
  v_order_user uuid;
  v_order_status text;
  v_existing public.inventory_reservations%rowtype;
  v_reservation_id uuid;
  v_expires_at timestamptz;
  v_item record;
  v_card record;
  v_reserved integer;
begin
  if v_uid is null then raise exception 'authentication_required' using errcode='28000'; end if;
  if p_order_id is null or p_ttl_minutes is null or p_ttl_minutes<5 or p_ttl_minutes>30 then
    raise exception 'invalid_reservation_request' using errcode='22023';
  end if;
  select o.user_id,o.status into v_order_user,v_order_status
  from public.orders o where o.id=p_order_id for update;
  if not found or v_order_user<>v_uid then raise exception 'order_not_found' using errcode='P0002'; end if;
  if v_order_status not in ('pending','awaiting_payment') then raise exception 'order_not_reservable' using errcode='55000'; end if;
  select r.* into v_existing from public.inventory_reservations r
  where r.order_id=p_order_id and r.status='active' for update;
  if found and v_existing.expires_at>now() then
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
  v_expires_at:=now()+make_interval(mins=>p_ttl_minutes);
  insert into public.inventory_reservations(order_id,user_id,status,expires_at)
  values(p_order_id,v_uid,'active',v_expires_at) returning id into v_reservation_id;
  for v_item in select oi.id,oi.variant_id,oi.quantity from public.order_items oi
    where oi.order_id=p_order_id order by oi.id
  loop
    v_reserved:=0;
    for v_card in
      select gc.id from public.gift_cards gc
      join public.gift_card_batches gb on gb.id=gc.batch_id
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
      v_reserved:=v_reserved+1;
    end loop;
    if v_reserved<>v_item.quantity then
      raise exception 'insufficient_inventory_for_variant:%',v_item.variant_id using errcode='P0001';
    end if;
  end loop;
  update public.orders set status='awaiting_payment',updated_at=now()
  where id=p_order_id and status='pending';
  return query select v_reservation_id,v_expires_at;
end;
$function$;

drop function if exists public.create_order_from_cart(uuid,text,text,text);
create function public.create_order_from_cart(
  p_user_id uuid,p_idempotency_key text,p_market_code text default 'SA',p_currency text default 'SAR'
)
returns table(order_id uuid,order_number text,total numeric,currency text,reservation_id uuid,reservation_expires_at timestamptz)
language plpgsql security definer set search_path=''
as $function$
declare
  v_uid uuid:=p_user_id;
  v_existing public.orders%rowtype;
  v_cart record;
  v_product_name jsonb;
  v_variant_name jsonb;
  v_sku text;
  v_price numeric(18,2);
  v_price_currency character(3);
  v_subtotal numeric(18,2):=0;
  v_order_id uuid;
  v_order_number text;
  v_reservation_id uuid;
  v_expires_at timestamptz;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if v_uid is null or p_idempotency_key is null
    or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,100}$'
    or p_market_code !~ '^[A-Z0-9_-]{2,12}$' or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_order_request' using errcode='22023';
  end if;
  select o.* into v_existing from public.orders o
  where o.user_id=v_uid and o.idempotency_key=p_idempotency_key;
  if found then
    select r.id,r.expires_at into v_reservation_id,v_expires_at
    from public.inventory_reservations r where r.order_id=v_existing.id
    order by r.created_at desc limit 1;
    return query select v_existing.id,v_existing.order_number,v_existing.total,v_existing.currency::text,v_reservation_id,v_expires_at;
    return;
  end if;
  perform 1 from public.cart_items ci where ci.user_id=v_uid for update;
  if not found then raise exception 'cart_empty' using errcode='22023'; end if;
  v_order_number:='NQ-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  insert into public.orders(user_id,order_number,status,currency,subtotal,discount_total,tax_total,total,idempotency_key,metadata)
  values(v_uid,v_order_number,'pending',upper(p_currency),0,0,0,0,p_idempotency_key,jsonb_build_object('market_code',upper(p_market_code)))
  returning id into v_order_id;
  for v_cart in select ci.variant_id,ci.quantity from public.cart_items ci
    where ci.user_id=v_uid order by ci.variant_id
  loop
    select p.name,v.name,v.sku,price.sale_price,price.currency
      into v_product_name,v_variant_name,v_sku,v_price,v_price_currency
    from public.product_variants v
    join public.products p on p.id=v.product_id and p.status='active'
    join lateral (
      select x.sale_price,x.currency from public.product_variant_prices x
      where x.variant_id=v.id and x.status='active' and x.currency=upper(p_currency)
        and x.market_code in (upper(p_market_code),'GLOBAL')
        and (x.valid_from is null or x.valid_from<=now())
        and (x.valid_until is null or x.valid_until>now())
      order by case when x.market_code=upper(p_market_code) then 0 else 1 end limit 1
    ) price on true
    where v.id=v_cart.variant_id and v.status='active';
    if not found then raise exception 'cart_item_unavailable:%',v_cart.variant_id using errcode='P0001'; end if;
    if v_price_currency<>upper(p_currency) then raise exception 'cart_currency_mismatch' using errcode='22023'; end if;
    insert into public.order_items(order_id,variant_id,product_name_snapshot,sku_snapshot,quantity,unit_price,currency,line_total)
    values(v_order_id,v_cart.variant_id,jsonb_build_object('product',v_product_name,'variant',v_variant_name),
      v_sku,v_cart.quantity,v_price,upper(p_currency),v_price*v_cart.quantity);
    v_subtotal:=v_subtotal+(v_price*v_cart.quantity);
  end loop;
  if v_subtotal<=0 then raise exception 'invalid_order_total' using errcode='22023'; end if;
  update public.orders set subtotal=v_subtotal,total=v_subtotal,updated_at=now() where id=v_order_id;
  select r.reservation_id,r.expires_at into v_reservation_id,v_expires_at
  from app_private.reserve_order_inventory(v_order_id,15) r;
  delete from public.cart_items where user_id=v_uid;
  return query select v_order_id,v_order_number,v_subtotal,upper(p_currency)::text,v_reservation_id,v_expires_at;
end;
$function$;
revoke all on function public.create_order_from_cart(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.create_order_from_cart(uuid,text,text,text) to service_role;
