-- Separate retail sale prices from face value and supplier cost.
create table if not exists public.product_variant_prices (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  market_code text not null default 'GLOBAL',
  currency char(3) not null,
  sale_price numeric(18,2) not null,
  compare_at_price numeric(18,2),
  status text not null default 'draft',
  valid_from timestamptz,
  valid_until timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_variant_prices_market_check check (market_code ~ '^[A-Z0-9_-]{2,12}$'),
  constraint product_variant_prices_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint product_variant_prices_sale_check check (sale_price > 0),
  constraint product_variant_prices_compare_check check (compare_at_price is null or compare_at_price >= sale_price),
  constraint product_variant_prices_status_check check (status in ('draft','active','paused','archived')),
  constraint product_variant_prices_validity_check check (valid_until is null or valid_from is null or valid_until > valid_from),
  constraint product_variant_prices_variant_market_currency_key unique (variant_id, market_code, currency)
);
create index if not exists product_variant_prices_active_lookup_idx
  on public.product_variant_prices (variant_id, market_code, currency, status);
alter table public.product_variant_prices enable row level security;
revoke all on public.product_variant_prices from anon, authenticated;
grant select, insert, update, delete on public.product_variant_prices to authenticated;
drop policy if exists "Admins manage variant prices" on public.product_variant_prices;
create policy "Admins manage variant prices"
  on public.product_variant_prices
  for all to authenticated
  using ((select public.current_user_is_admin()))
  with check ((select public.current_user_is_admin()));