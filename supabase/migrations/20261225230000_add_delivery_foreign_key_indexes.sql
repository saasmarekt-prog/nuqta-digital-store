-- Cover every delivery foreign key with an index for safe parent updates/deletes
-- and predictable lookup performance as order and inventory volumes grow.
create index if not exists gift_card_deliveries_card_variant_idx
  on public.gift_card_deliveries(gift_card_id, variant_id);

create index if not exists gift_card_deliveries_order_item_variant_idx
  on public.gift_card_deliveries(order_item_id, order_id, variant_id);

create index if not exists gift_card_deliveries_order_owner_idx
  on public.gift_card_deliveries(order_id, user_id);

create index if not exists gift_card_delivery_attempts_delivery_owner_idx
  on public.gift_card_delivery_attempts(delivery_id, order_id, user_id);
