-- Consolidate overlapping SELECT policies without changing customer/admin visibility.
drop policy if exists "Admins read ledger accounts" on public.ledger_accounts;
drop policy if exists "Users read own ledger accounts" on public.ledger_accounts;
create policy "Users and admins read ledger accounts"
  on public.ledger_accounts for select to authenticated
  using (
    (select app_private.is_admin())
    or (
      (select auth.uid()) is not null
      and owner_user_id = (select auth.uid())
    )
  );

drop policy if exists "Admins read all referral relationships" on public.reward_referrals;
drop policy if exists "Users read own referral relationships" on public.reward_referrals;
create policy "Users and admins read referral relationships"
  on public.reward_referrals for select to authenticated
  using (
    (select auth.uid()) = referrer_user_id
    or (select auth.uid()) = referred_user_id
    or (select public.current_user_is_admin())
  );

drop policy if exists "Admins read all reward ledger" on public.rewards_ledger;
drop policy if exists "Users read own reward ledger" on public.rewards_ledger;
create policy "Users and admins read reward ledger"
  on public.rewards_ledger for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (select public.current_user_is_admin())
  );

drop policy if exists "Admins manage reward tiers" on public.reward_tiers;
drop policy if exists "Authenticated read active reward tiers" on public.reward_tiers;
create policy "Users and admins read reward tiers"
  on public.reward_tiers for select to authenticated
  using (active or (select public.current_user_is_admin()));
create policy "Admins insert reward tiers"
  on public.reward_tiers for insert to authenticated
  with check ((select public.current_user_is_admin()));
create policy "Admins update reward tiers"
  on public.reward_tiers for update to authenticated
  using ((select public.current_user_is_admin()))
  with check ((select public.current_user_is_admin()));
create policy "Admins delete reward tiers"
  on public.reward_tiers for delete to authenticated
  using ((select public.current_user_is_admin()));
