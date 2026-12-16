-- Remove the onboarding camera/photo feature and clean existing onboarding
-- profile photos from Storage and profile references. Storage objects are
-- removed through the Storage API, not by deleting from storage.objects here.

update public.profiles
set avatar_path = null
where avatar_path is not null;

drop policy if exists profile_photos_owner_select on storage.objects;
drop policy if exists profile_photos_owner_insert on storage.objects;

drop function if exists public.set_my_profile_photo(text);
