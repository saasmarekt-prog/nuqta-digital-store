-- Secure, relationally consistent delivery ledger for digital gift cards.
-- Plaintext codes must never be stored in these tables.

-- Composite unique indexes let the delivery ledger enforce that an order item,
-- card, and account all belong to the same purchase.
create unique index if not exists orders_id_user_delivery_uidx
  on public.orders(id, user_id);
create unique index if not exists order_items_id_order_variant_delivery_uidx
  on public.order_items(id, order_id, variant_id);
create unique index if not exists gift_cards_id_variant_delivery_uidx
  on public.gift_cards(id, variant_id);

create table if not exists public.gift_card_deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  order_item_id uuid not null,
  gift_card_id uuid not null,
  variant_id uuid not null,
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
  constraint gift_card_deliveries_order_owner_fk
    foreign key (order_id, user_id)
    references public.orders(id, user_id) on delete restrict,
  constraint gift_card_deliveries_order_item_fk
    foreign key (order_item_id, order_id, variant_id)
    references public.order_items(id, order_id, variant_id) match full on delete restrict,
  constraint gift_card_deliveries_card_variant_fk
    foreign key (gift_card_id, variant_id)
    references public.gift_cards(id, variant_id) on delete restrict,
  constraint gift_card_deliveries_order_card_unique unique (order_id, gift_card_id),
  constraint gift_card_deliveries_idempotency_unique unique (idempotency_key),
  constraint gift_card_deliveries_identity_unique unique (id, order_id, user_id)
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
  delivery_id uuid not null,
  order_id uuid not null,
  user_id uuid not null,
  attempt_number integer not null check (attempt_number > 0),
  outcome text not null check (outcome in ('started','delivered','failed','replayed')),
  error_code text,
  request_id text,
  created_at timestamptz not null default now(),
  constraint gift_card_delivery_attempts_delivery_owner_fk
    foreign key (delivery_id, order_id, user_id)
    references public.gift_card_deliveries(id, order_id, user_id) on delete restrict,
  constraint gift_card_delivery_attempts_number_unique
    unique (delivery_id, attempt_number)
);

create index if not exists gift_card_delivery_attempts_order_idx
  on public.gift_card_delivery_attempts(order_id, created_at desc);

alter table public.gift_card_deliveries enable row level security;
alter table public.gift_card_delivery_attempts enable row level security;
revoke all on public.gift_card_deliveries from anon, authenticated;
revoke all on public.gift_card_delivery_attempts from anon, authenticated;

grant select, insert, update on public.gift_card_deliveries to service_role;
revoke delete on public.gift_card_deliveries from service_role;

-- Attempt records are an append-only audit trail.
grant select, insert on public.gift_card_delivery_attempts to service_role;
revoke update, delete on public.gift_card_delivery_attempts from service_role;

comment on table public.gift_card_deliveries is
  'Server-only idempotent delivery state. Composite foreign keys bind the order, owner, order item, and card variant. Never store plaintext gift-card codes here.';
comment on table public.gift_card_delivery_attempts is
  'Append-only server audit trail for digital gift-card delivery attempts; never include card codes or secrets.';
