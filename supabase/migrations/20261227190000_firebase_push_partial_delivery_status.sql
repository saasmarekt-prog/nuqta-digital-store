alter table public.push_delivery_events
  drop constraint if exists push_delivery_events_status_check;

alter table public.push_delivery_events
  add constraint push_delivery_events_status_check
  check (status in ('processing', 'sent', 'partial', 'failed'));

alter table public.push_delivery_events
  add column if not exists failed_count integer not null default 0
  check (failed_count >= 0);