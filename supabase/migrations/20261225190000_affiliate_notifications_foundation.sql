-- Affiliate program and in-app notification foundation.
-- This migration intentionally does not credit wallet balances; that is implemented
-- only after the existing immutable ledger posting path is integrated and tested.

create table public.affiliate_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  referral_code text not null unique,
  status text not null default 'active' check (status in ('active','suspended','closed')),
  terms_version text not null default '2026-12',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (referral_code ~ '^[A-Z0-9]{10}$')
);

create table public.affiliate_clicks (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references public.affiliate_profiles(user_id) on delete restrict,
  visitor_token_hash text not null,
  landing_path text not null default '/',
  source text,
  clicked_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  check (length(visitor_token_hash) between 32 and 128),
  check (length(landing_path) <= 500)
);
create index affiliate_clicks_affiliate_clicked_idx on public.affiliate_clicks(affiliate_user_id, clicked_at desc);
create index affiliate_clicks_visitor_expiry_idx on public.affiliate_clicks(visitor_token_hash, expires_at desc);

create table public.affiliate_attributions (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references public.affiliate_profiles(user_id) on delete restrict,
  referred_user_id uuid not null unique references auth.users(id) on delete restrict,
  click_id uuid references public.affiliate_clicks(id) on delete set null,
  attribution_model text not null default 'last_valid_click' check (attribution_model in ('last_valid_click')),
  attributed_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  check (affiliate_user_id <> referred_user_id)
);
create index affiliate_attributions_affiliate_idx on public.affiliate_attributions(affiliate_user_id, attributed_at desc);

create table public.affiliate_commission_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  product_id uuid references public.products(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  commission_type text not null default 'percentage' check (commission_type in ('percentage','fixed')),
  commission_value numeric(18,6) not null check (commission_value > 0),
  currency char(3),
  active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (product_id is not null or category_id is not null or (product_id is null and category_id is null)),
  check (ends_at is null or ends_at > starts_at),
  check (commission_type <> 'percentage' or commission_value <= 100)
);
create index affiliate_rules_product_active_idx on public.affiliate_commission_rules(product_id, active, starts_at desc);
create index affiliate_rules_category_active_idx on public.affiliate_commission_rules(category_id, active, starts_at desc);

create table public.affiliate_commissions (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references public.affiliate_profiles(user_id) on delete restrict,
  referred_user_id uuid not null references auth.users(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  rule_id uuid references public.affiliate_commission_rules(id) on delete set null,
  currency char(3) not null,
  eligible_amount numeric(18,6) not null check (eligible_amount >= 0),
  commission_amount numeric(18,6) not null check (commission_amount >= 0),
  commission_rate_snapshot numeric(18,6) not null check (commission_rate_snapshot >= 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected','reversed','credited')),
  eligible_at timestamptz,
  approved_at timestamptz,
  credited_at timestamptz,
  wallet_transaction_id uuid references public.ledger_transactions(id) on delete restrict,
  idempotency_key text not null unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(order_item_id)
);
create index affiliate_commissions_user_status_idx on public.affiliate_commissions(affiliate_user_id, status, created_at desc);
create index affiliate_commissions_order_idx on public.affiliate_commissions(order_id);

create table public.affiliate_payout_requests (
  id uuid primary key default gen_random_uuid(),
  affiliate_user_id uuid not null references public.affiliate_profiles(user_id) on delete restrict,
  amount numeric(18,6) not null check (amount > 0),
  currency char(3) not null,
  status text not null default 'requested' check (status in ('requested','approved','rejected','credited','cancelled')),
  idempotency_key text not null unique,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  wallet_transaction_id uuid references public.ledger_transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index affiliate_payout_user_status_idx on public.affiliate_payout_requests(affiliate_user_id,status,created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  category text not null check (category in ('order','wallet','affiliate','security','system','marketing')),
  title text not null,
  body text not null,
  action_url text,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id,event_key),
  check (length(title) between 1 and 160),
  check (length(body) between 1 and 1000),
  check (action_url is null or action_url like '/%')
);
create index notifications_user_unread_idx on public.notifications(user_id,created_at desc) where read_at is null;
create index notifications_user_created_idx on public.notifications(user_id,created_at desc);

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default true,
  push_enabled boolean not null default false,
  marketing_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table app_private.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  channel text not null check (channel in ('in_app','email','push','sms')),
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique(user_id,event_key,channel)
);

alter table public.affiliate_profiles enable row level security;
alter table public.affiliate_clicks enable row level security;
alter table public.affiliate_attributions enable row level security;
alter table public.affiliate_commission_rules enable row level security;
alter table public.affiliate_commissions enable row level security;
alter table public.affiliate_payout_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table app_private.notification_outbox enable row level security;

revoke all on public.affiliate_profiles, public.affiliate_clicks, public.affiliate_attributions,
 public.affiliate_commission_rules, public.affiliate_commissions, public.affiliate_payout_requests,
 public.notifications, public.notification_preferences from anon, authenticated;
grant select on public.affiliate_profiles, public.affiliate_commissions, public.affiliate_payout_requests,
 public.notifications, public.notification_preferences to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert (user_id,in_app_enabled,email_enabled,push_enabled,marketing_enabled),
 update (in_app_enabled,email_enabled,push_enabled,marketing_enabled,updated_at)
 on public.notification_preferences to authenticated;

create policy affiliate_profile_read_self on public.affiliate_profiles for select to authenticated using (user_id = (select auth.uid()));
create policy affiliate_commission_read_self on public.affiliate_commissions for select to authenticated using (affiliate_user_id = (select auth.uid()));
create policy affiliate_payout_read_self on public.affiliate_payout_requests for select to authenticated using (affiliate_user_id = (select auth.uid()));
create policy notifications_read_self on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_mark_read_self on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notification_preferences_read_self on public.notification_preferences for select to authenticated using (user_id = (select auth.uid()));
create policy notification_preferences_insert_self on public.notification_preferences for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_preferences_update_self on public.notification_preferences for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on app_private.notification_outbox from anon, authenticated;
