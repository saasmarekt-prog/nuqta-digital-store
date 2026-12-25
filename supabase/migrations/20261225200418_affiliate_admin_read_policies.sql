grant usage on schema app_private to authenticated;
grant execute on function app_private.is_finance_admin() to authenticated;

drop policy if exists affiliate_rules_finance_admin_read on public.affiliate_commission_rules;
create policy affiliate_rules_finance_admin_read on public.affiliate_commission_rules
for select to authenticated using (app_private.is_finance_admin());

drop policy if exists affiliate_commissions_finance_admin_read on public.affiliate_commissions;
create policy affiliate_commissions_finance_admin_read on public.affiliate_commissions
for select to authenticated using (app_private.is_finance_admin());

drop policy if exists affiliate_payout_finance_admin_read on public.affiliate_payout_requests;
create policy affiliate_payout_finance_admin_read on public.affiliate_payout_requests
for select to authenticated using (app_private.is_finance_admin());
