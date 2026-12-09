update public.site_settings
set value = jsonb_set(
  value,
  '{banks}',
  jsonb_build_array(
    'Moniepoint', 'GTBank', 'FirstBank', 'Access Bank', 'Zenith Bank', 'UBA',
    'Stanbic IBTC', 'Sterling Bank', 'Fidelity Bank', 'FCMB',
    'Federal Polytechnic Nekede', 'OPay', 'Paystack', 'Kuda'
  ),
  true
),
updated_at = now()
where key = 'public';
