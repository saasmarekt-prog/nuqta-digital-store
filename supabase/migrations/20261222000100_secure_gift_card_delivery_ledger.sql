-- Secure, idempotent delivery ledger for digital gift cards.
-- Plaintext codes must never be stored in these tables.
create table if not exists public.gift_card_deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  gift_card_id uuid not null references public.gift_cards(id) on delete restrict,
  user_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending','processing','delivered','failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  last_error_code text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, gift_card_id),
  unique (idempotency_key)
);

create index if not exists gift_card_deliveries_order_idx
  on public.gift_card_deliveries(order_id, created_at);
create index if not exists gift_card_deliveries_user_idx
  on public.gift_card_deliveries(user_id, created_at desc);
create index if not exists gift_card_deliveries_retry_idx
  on public.gift_card_deliveries(status, updated_at)
  where status in ('pending','failed');

create table if not exists public.gift_card_delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.gift_card_deliveries(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  user_id uuid not null,
  attempt_number integer not null check (attempt_number > 0),
  outcome text not null check (outcome in ('started','delivered','failed','replayed')),
  error_code text,
  request_id text,
  created_at timestamptz not null default now(),
  unique (delivery_id, attempt_number)
);

create index if not exists gift_card_delivery_attempts_order_idx
  on public.gift_card_delivery_attempts(order_id, created_at desc);

alter table public.gift_card_deliveries enable row level security;
alter table public.gift_card_delivery_attempts enable row level security;
revoke all on public.gift_card_deliveries from anon, authenticated;
revoke all on public.gift_card_delivery_attempts from anon, authenticated;
grant select, insert, update, delete on public.gift_card_deliveries to service_role;
grant select, insert, update, delete on public.gift_card_delivery_attempts to service_role;

comment on table public.gift_card_deliveries is
  'Server-only idempotent delivery state. Never store plaintext gift-card codes here.';
comment on table public.gift_card_delivery_attempts is
  'Append-only server audit trail for digital gift-card delivery attempts; never include card codes or secrets.';
