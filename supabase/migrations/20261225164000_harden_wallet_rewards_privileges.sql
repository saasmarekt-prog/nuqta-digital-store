-- Reduce unnecessary client privileges on wallet and rewards data.
-- RLS remains the row-level boundary; SQL grants are narrowed as defense in depth.

revoke all privileges on table
  public.reward_earning_rules,
  public.reward_referral_codes,
  public.reward_referral_settings,
  public.reward_referrals,
  public.reward_tiers,
  public.rewards_ledger,
  public.wallet_accounts,
  public.wallet_topup_card_redemptions,
  public.wallet_topup_cards
from anon;

-- These tables are read-only for customers. Mutations are performed by
-- trusted database functions/triggers; admin-only configuration tables keep
-- their existing authenticated + admin RLS workflows.
revoke insert, update, delete on table
  public.reward_referral_codes,
  public.reward_referrals,
  public.rewards_ledger,
  public.wallet_accounts
from authenticated;

-- The balance RPC is a customer-only endpoint and must not be callable
-- without an authenticated JWT.
revoke execute on function public.get_my_reward_balance()
  from public, anon;
grant execute on function public.get_my_reward_balance()
  to authenticated, service_role;

-- Trigger-only guard: existing triggers continue to invoke it, but API roles
-- cannot request direct execution.
revoke execute on function app_private.prevent_rewards_ledger_mutation()
  from public, anon, authenticated;
