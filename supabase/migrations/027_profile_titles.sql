-- Run in the Supabase SQL editor before deploying the session Edge Function.
alter table public.profiles
  add column title text
  check (title is null or length(btrim(title)) between 1 and 40);
