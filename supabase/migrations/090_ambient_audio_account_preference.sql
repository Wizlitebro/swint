alter table public.profiles
  add column if not exists ambient_audio_enabled boolean not null default false;

create or replace function public.set_my_ambient_audio_enabled(p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  saved_preference boolean;
begin
  if p_enabled is null then
    raise exception 'Choose whether ambient audio should be enabled.';
  end if;

  update public.profiles
  set ambient_audio_enabled = p_enabled
  where id = app_uid()
    and disabled_at is null
  returning ambient_audio_enabled into saved_preference;

  if not found then
    raise exception 'This account cannot update its ambient audio preference.';
  end if;

  return saved_preference;
end;
$$;

revoke all on function public.set_my_ambient_audio_enabled(boolean) from public, anon, authenticated;
grant execute on function public.set_my_ambient_audio_enabled(boolean) to authenticated;
