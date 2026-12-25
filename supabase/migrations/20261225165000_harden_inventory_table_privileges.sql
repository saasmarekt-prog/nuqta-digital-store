revoke all privileges on table public.gift_card_batches, public.suppliers from anon;
grant select, insert, update, delete on table public.gift_card_batches, public.suppliers to authenticated;

revoke all privileges on table public.product_variants from anon;
grant select on table public.product_variants to anon;

revoke all privileges on table public.product_variants from authenticated;
grant select, insert, update, delete on table public.product_variants to authenticated;
