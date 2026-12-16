update public.platform_settings
set value = jsonb_build_object(
  'enabled', true,
  'mode', 'flat',
  'bearer', 'payee',
  'percent_bps', 10,
  'flat_fee_kobo', 5000,
  'free_successful_sales', 100
),
updated_at = now()
where key = 'fee';

alter table public.platform_settings
  drop constraint if exists fee_valid;

alter table public.platform_settings
  add constraint fee_valid check (
    key <> 'fee'
    or (
      jsonb_typeof(value->'enabled') = 'boolean'
      and coalesce(value->>'mode', 'percentage') in ('flat', 'percentage')
      and coalesce(value->>'bearer', 'payee') in ('payer', 'payee')
      and (value->>'percent_bps')::int between 0 and 500
      and coalesce((value->>'flat_fee_kobo')::int, 5000) between 0 and 50000
      and coalesce((value->>'free_successful_sales')::int, 100) between 0 and 10000
    )
  );
