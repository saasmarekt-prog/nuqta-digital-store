-- Supplier mapping and durable purchase attempts for server-only Wasmou fulfilment.
-- This migration is intentionally additive; do not run it against Production until
-- the integration has passed Preview Sandbox end-to-end tests.

alter table public.supplier_products
  add column if not exists provider text,
  add column if not exists provider_product_id text,
  add column if not exists provider_variant_id text,
  add column if not exists delivery_mode text not null default 'gift_card'
    check (delivery_mode in ('gift_card','topup','message')),
  add column if not exists input_schema jsonb not null default '{}'::jsonb,
  add column if not exists provider_metadata jsonb not null default '{}'::jsonb;

create unique index if not exists supplier_products_provider_variant_uidx
  on public.supplier_products(provider, provider_variant_id)
  where provider is not null and provider_variant_id is not null;

create unique index if not exists supplier_products_id_variant_uidx
  on public.supplier_products(id, variant_id);

-- PostgreSQL requires an exact unique key for the composite order-item FK below.
-- The primary key on id already guarantees uniqueness; this matching index makes
-- the referenced (id, order_id, variant_id) tuple eligible as an FK target.
create unique index if not exists order_items_id_order_variant_uidx
  on public.order_items(id, order_id, variant_id);

create table if not exists app_private.supplier_purchase_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  supplier_product_id uuid not null,
  variant_id uuid not null,
  provider text not null check (provider in ('wasmou')),
  idempotency_reference text not null unique,
  supplier_order_ids text[] not null default '{}',
  status text not null default 'pending'
    check (status in ('pending','submitting','processing','completed','failed','refunded','canceled','ambiguous')),
  delivery_mode text not null check (delivery_mode in ('gift_card','topup','message')),
  response_ciphertext bytea,
  response_nonce bytea,
  encryption_key_version text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_purchase_attempts_order_item_unique unique (order_item_id),
  constraint supplier_purchase_attempts_order_item_fk
    foreign key (order_item_id, order_id, variant_id)
    references public.order_items(id, order_id, variant_id) on delete restrict,
  constraint supplier_purchase_attempts_supplier_variant_fk
    foreign key (supplier_product_id, variant_id)
    references public.supplier_products(id, variant_id) on delete restrict,
  constraint supplier_purchase_attempts_encryption_pair check (
    (response_ciphertext is null and response_nonce is null and encryption_key_version is null)
    or
    (response_ciphertext is not null and response_nonce is not null
      and encryption_key_version ~ '^v[1-9][0-9]*$')
  ),
  constraint supplier_purchase_attempts_supplier_ids_check check (
    cardinality(supplier_order_ids) <= 20
    and array_position(supplier_order_ids, null) is null
  )
);

create index if not exists supplier_purchase_attempts_ready_idx
  on app_private.supplier_purchase_attempts(status, updated_at)
  where status in ('pending','submitting','processing','ambiguous');

alter table app_private.supplier_purchase_attempts enable row level security;
revoke all on app_private.supplier_purchase_attempts from public, anon, authenticated, service_role;
grant select, insert, update on app_private.supplier_purchase_attempts to service_role;

comment on table app_private.supplier_purchase_attempts is
  'Private supplier purchase ledger. Provider responses are encrypted; plaintext supplier keys must never be stored or logged.';
