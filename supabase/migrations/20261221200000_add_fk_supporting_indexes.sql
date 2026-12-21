-- Cover foreign-key columns used for audit attribution and referral/order joins.
create index if not exists product_variant_prices_created_by_idx
  on public.product_variant_prices(created_by) where created_by is not null;
create index if not exists reward_earning_rules_created_by_idx
  on public.reward_earning_rules(created_by) where created_by is not null;
create index if not exists reward_referral_settings_updated_by_idx
  on public.reward_referral_settings(updated_by) where updated_by is not null;
create index if not exists reward_referrals_qualified_order_id_idx
  on public.reward_referrals(qualified_order_id) where qualified_order_id is not null;
create index if not exists rewards_ledger_created_by_idx
  on public.rewards_ledger(created_by) where created_by is not null;
