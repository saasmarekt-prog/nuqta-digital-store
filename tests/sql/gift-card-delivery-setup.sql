-- Disposable PostgreSQL fixture for gift-card delivery integration tests.
-- This file is used only by the GitHub Actions postgres service.
create schema if not exists auth;
create schema if not exists app_private;

do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end;
$$;

grant usage on schema app_private to service_role;

create or replace function auth.jwt()
returns jsonb
language plpgsql
stable
as $function$
begin
  return coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb,
    '{}'::jsonb
  );
end;
$function$;

create table public.orders (
  id uuid primary key,
  user_id uuid not null,
  status text not null,
  unique (id, user_id)
);
create table public.order_items (
  id uuid primary key,
  order_id uuid not null references public.orders(id),
  variant_id uuid not null,
  quantity integer not null check (quantity > 0),
  unique (id, order_id, variant_id)
);
create table public.gift_card_batches (
  id uuid primary key,
  variant_id uuid not null,
  status text not null
);
create table public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.gift_card_batches(id),
  variant_id uuid not null,
  code_hmac text not null unique,
  code_last4 text not null,
  status text not null,
  unique (id, variant_id)
);
create table app_private.gift_card_secrets (
  gift_card_id uuid primary key references public.gift_cards(id),
  ciphertext bytea not null,
  nonce bytea not null,
  key_version text not null
);
create table public.inventory_reservations (
  id uuid primary key,
  order_id uuid not null references public.orders(id),
  user_id uuid not null,
  status text not null,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
create table public.inventory_reservation_items (
  id uuid primary key,
  reservation_id uuid not null references public.inventory_reservations(id),
  order_item_id uuid not null references public.order_items(id),
  gift_card_id uuid not null references public.gift_cards(id),
  status text not null
);
