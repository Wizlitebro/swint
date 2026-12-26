import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';

const BUCKET = 'onboarding-identity';

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to access an applicant photo.');
  const actor = await requireUser(req);
  if (!['super_admin', 'institution_admin'].includes(actor.role)) {
    throw new HttpError(403, 'Only authorized administrators can access identity-review photos.');
  }

  const body = await req.json().catch(() => ({}));
  const profileId = typeof body.profile_id === 'string' ? body.profile_id.trim() : '';
  const action = body.action;
  if (!profileId || !['view', 'delete'].includes(action)) {
    throw new HttpError(400, 'Choose an applicant and a supported photo action.');
  }

  const { data: applicant, error: applicantError } = await db.from('profiles')
    .select('id,role,school_id,lecturer_approval_status,identity_photo_path,identity_photo_delete_after')
    .eq('id', profileId)
    .maybeSingle();
  if (applicantError) {
    console.error('Could not load the applicant photo record:', applicantError.message);
    throw new HttpError(500, 'Could not load the applicant photo. Try again.');
  }
  if (!applicant || !['lecturer', 'non_academic_staff'].includes(applicant.role)) {
    throw new HttpError(404, 'Applicant photo not found.');
  }
  if (actor.role === 'institution_admin' && actor.school_id !== applicant.school_id) {
    throw new HttpError(403, 'You can only access applicants from your institution.');
  }
  if (!applicant.identity_photo_path) throw new HttpError(404, 'This applicant photo has already been deleted.');
  if (!applicant.identity_photo_path.startsWith(`${profileId}/`)
    || applicant.identity_photo_path.split('/').some((part: string) => part === '.' || part === '..')) {
    console.error('Applicant identity photo path is outside its profile folder:', profileId);
    throw new HttpError(500, 'The applicant photo record is invalid. Contact support.');
  }

  if (action === 'view') {
    if (applicant.lecturer_approval_status !== 'pending') {
      throw new HttpError(409, 'Applicant photos are available only while an application is pending.');
    }
    const { data, error: signingError } = await db.storage.from(BUCKET)
      .createSignedUrl(applicant.identity_photo_path, 60);
    if (signingError || !data?.signedUrl) {
      console.error('Could not sign the applicant photo URL:', signingError?.message ?? 'No signed URL returned.');
      throw new HttpError(502, 'Could not securely open the applicant photo. Try again.');
    }
    return json({ url: data.signedUrl, expires_in_seconds: 60 });
  }

  const deleteAfter = applicant.identity_photo_delete_after
    ? new Date(applicant.identity_photo_delete_after).getTime()
    : null;
  if (!['rejected', 'revoked'].includes(applicant.lecturer_approval_status)
    || deleteAfter === null || deleteAfter > Date.now()) {
    throw new HttpError(409, 'This applicant photo is not due for immediate deletion.');
  }

  const { error: removeError } = await db.storage.from(BUCKET).remove([applicant.identity_photo_path]);
  if (removeError) {
    console.error('Could not immediately remove the applicant photo:', removeError.message);
    throw new HttpError(502, 'The decision was saved, but the applicant photo could not be removed yet. Scheduled cleanup will retry.');
  }
  const { error: clearError } = await db.from('profiles')
    .update({ identity_photo_path: null, identity_photo_delete_after: null })
    .eq('id', profileId)
    .eq('identity_photo_path', applicant.identity_photo_path);
  if (clearError) {
    console.error('Photo was removed but its profile reference could not be cleared:', clearError.message);
    throw new HttpError(500, 'The photo was removed, but its profile record could not be updated. Scheduled cleanup will reconcile it.');
  }
  return json({ deleted: true });
}));
