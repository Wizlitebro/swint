alter table public.profiles
  add column if not exists color_mode text not null default 'system';

alter table public.profiles
  drop constraint if exists profiles_color_mode_check;

alter table public.profiles
  add constraint profiles_color_mode_check
  check (color_mode in ('light', 'dark', 'system'));

drop policy if exists profiles_self_color_mode_update on public.profiles;
create policy profiles_self_color_mode_update
  on public.profiles
  for update
  to authenticated
  using (id = app_uid())
  with check (id = app_uid());
