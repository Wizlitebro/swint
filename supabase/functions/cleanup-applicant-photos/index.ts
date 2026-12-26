import { db, env, handler, HttpError, json, safeEqual } from '../_shared/util.ts';

const BUCKET = 'onboarding-identity';
const BATCH_SIZE = 200;

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to clean up expired applicant photos.');
  const expectedSecret = env('PAYMENT_REMINDER_CRON_SECRET');
  const suppliedSecret = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!expectedSecret || !safeEqual(suppliedSecret, expectedSecret)) {
    throw new HttpError(401, 'Unauthorized.');
  }

  const { data: duePhotos, error: queryError } = await db.from('profiles')
    .select('id,identity_photo_path')
    .not('identity_photo_path', 'is', null)
    .not('identity_photo_delete_after', 'is', null)
    .lte('identity_photo_delete_after', new Date().toISOString())
    .order('identity_photo_delete_after')
    .limit(BATCH_SIZE);
  if (queryError) {
    console.error('Could not find due applicant photos:', queryError.message);
    throw new HttpError(500, 'Could not load due applicant photos.');
  }

  let deleted = 0;
  let failed = 0;
  for (const applicant of duePhotos || []) {
    const path = applicant.identity_photo_path;
    if (!path) continue;
    if (!path.startsWith(`${applicant.id}/`) || path.split('/').some((part: string) => part === '.' || part === '..')) {
      failed += 1;
      console.error(`Applicant photo path is outside its profile folder: ${applicant.id}`);
      continue;
    }
    const { error: removeError } = await db.storage.from(BUCKET).remove([path]);
    if (removeError) {
      failed += 1;
      console.error(`Could not remove an expired applicant photo for ${applicant.id}:`, removeError.message);
      continue;
    }
    const { error: updateError } = await db.from('profiles')
      .update({ identity_photo_path: null, identity_photo_delete_after: null })
      .eq('id', applicant.id)
      .eq('identity_photo_path', path);
    if (updateError) {
      failed += 1;
      console.error(`Could not clear the expired applicant photo reference for ${applicant.id}:`, updateError.message);
      continue;
    }
    deleted += 1;
  }

  return json({ scanned: duePhotos?.length || 0, deleted, failed });
}));
