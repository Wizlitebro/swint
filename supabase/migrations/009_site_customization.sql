create table public.site_settings (
  key text primary key check (key = 'public'),
  value jsonb not null check (
    value->>'theme' in (
      'classic-plum', 'modern-plum', 'ocean-blue', 'sage-gold',
      'sunset-coral', 'night-violet', 'monochrome'
    )
  ),
  updated_at timestamptz not null default now()
);

insert into public.site_settings (key, value) values (
  'public',
  jsonb_build_object(
    'theme', 'classic-plum',
    'heroTitle', 'Pay your course dues from your phone, and walk away with proof.',
    'heroLead', 'Swint'' connects students to the lecturers and course reps they pay. Every payment is confirmed by the payment provider before you see the word Paid.',
    'footerBlurb', 'Pay course fees, handouts and dues to your lecturer or course rep, and keep a receipt that proves it.',
    'supportEmail', 'builds2027@gmail.com',
    'whatsapp', '2348137981597',
    'socials', jsonb_build_object('x', '', 'instagram', '', 'facebook', '', 'github', ''),
    'banksEnabled', true,
    'banks', jsonb_build_array(
      'Moniepoint', 'GTBank', 'FirstBank', 'Access Bank', 'Zenith Bank', 'UBA',
      'Stanbic IBTC', 'Sterling Bank', 'Fidelity Bank', 'FCMB',
      'Federal Polytechnic Nekede', 'OPay', 'Paystack', 'Kuda'
    )
  )
);

alter table public.site_settings enable row level security;
grant select on public.site_settings to anon, authenticated;
grant update on public.site_settings to authenticated;

create policy site_settings_public_read on public.site_settings
  for select to anon, authenticated using (key = 'public');
create policy site_settings_admin_update on public.site_settings
  for update to authenticated using (app_role() = 'super_admin')
  with check (app_role() = 'super_admin');

create table public.site_testimonials (
  id uuid primary key default gen_random_uuid(),
  quote text not null check (char_length(btrim(quote)) between 10 and 800),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 100),
  role text not null check (char_length(btrim(role)) between 1 and 100),
  institution text not null check (char_length(btrim(institution)) between 1 and 160),
  consent_confirmed boolean not null default false,
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.site_testimonials enable row level security;
grant select on public.site_testimonials to anon, authenticated;
grant insert, update, delete on public.site_testimonials to authenticated;

create policy site_testimonials_public_read on public.site_testimonials
  for select to anon, authenticated
  using ((published and consent_confirmed) or app_role() = 'super_admin');
create policy site_testimonials_admin_insert on public.site_testimonials
  for insert to authenticated with check (app_role() = 'super_admin');
create policy site_testimonials_admin_update on public.site_testimonials
  for update to authenticated using (app_role() = 'super_admin')
  with check (app_role() = 'super_admin');
create policy site_testimonials_admin_delete on public.site_testimonials
  for delete to authenticated using (app_role() = 'super_admin');
