-- Expose a deliberately limited public catalog projection.
-- Only active products with active variants, valid active prices and available approved stock are returned.
create or replace function app_private.get_public_store_catalog(
  p_market_code text default 'SA',
  p_currency text default 'SAR'
)
returns table (
  product_id uuid,
  product_slug text,
  product_name jsonb,
  product_description jsonb,
  product_type text,
  category_name jsonb,
  variant_id uuid,
  variant_name jsonb,
  denomination numeric,
  denomination_currency char(3),
  sale_price numeric,
  sale_currency char(3),
  available_quantity bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id, p.slug, p.name, p.description, p.product_type, c.name,
    v.id, v.name, v.denomination, v.currency,
    price.sale_price, price.currency, stock.available_quantity
  from public.products p
  join public.product_variants v on v.product_id = p.id and v.status = 'active'
  left join public.categories c on c.id = p.category_id and c.status = 'active'
  join lateral (
    select x.sale_price, x.currency
    from public.product_variant_prices x
    where x.variant_id = v.id
      and x.status = 'active'
      and x.currency = upper(p_currency)
      and x.market_code in (upper(p_market_code), 'GLOBAL')
      and (x.valid_from is null or x.valid_from <= pg_catalog.now())
      and (x.valid_until is null or x.valid_until > pg_catalog.now())
    order by case when x.market_code = upper(p_market_code) then 0 else 1 end
    limit 1
  ) price on true
  join lateral (
    select pg_catalog.count(*)::bigint as available_quantity
    from public.gift_cards gc
    join public.gift_card_batches b on b.id = gc.batch_id
    where gc.variant_id = v.id
      and gc.status = 'available'
      and b.status in ('approved','active')
      and (
        b.supplier_id is null
        or exists (
          select 1
          from public.suppliers s
          join public.supplier_products sp
            on sp.supplier_id = s.id and sp.variant_id = v.id and sp.status = 'active'
          where s.id = b.supplier_id and s.status = 'active'
        )
      )
  ) stock on stock.available_quantity > 0
  where p.status = 'active'
    and p_market_code ~ '^[A-Z0-9_-]{2,12}$'
    and p_currency ~ '^[A-Z]{3}$';
$$;
revoke all on function app_private.get_public_store_catalog(text,text) from public, anon, authenticated;
grant usage on schema app_private to anon, authenticated;
grant execute on function app_private.get_public_store_catalog(text,text) to anon, authenticated;

create or replace function public.get_public_store_catalog(
  p_market_code text default 'SA',
  p_currency text default 'SAR'
)
returns table (
  product_id uuid,
  product_slug text,
  product_name jsonb,
  product_description jsonb,
  product_type text,
  category_name jsonb,
  variant_id uuid,
  variant_name jsonb,
  denomination numeric,
  denomination_currency char(3),
  sale_price numeric,
  sale_currency char(3),
  available_quantity bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from app_private.get_public_store_catalog(p_market_code,p_currency);
$$;
revoke all on function public.get_public_store_catalog(text,text) from public;
grant execute on function public.get_public_store_catalog(text,text) to anon, authenticated;
