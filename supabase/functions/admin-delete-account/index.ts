import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';

const IMAGE_BUCKET = 'item-images';
const DELETABLE_PROFILE_ROLES = new Set([
  'student',
  'lecturer',
  'institution_admin',
  'general_course_rep',
  'non_academic_staff',
]);

function itemImagePath(url: string) {
  try {
    const pathname = new URL(url).pathname;
    const marker = '/storage/v1/object/public/item-images/';
    const markerIndex = pathname.indexOf(marker);
    return markerIndex < 0 ? null : decodeURIComponent(pathname.slice(markerIndex + marker.length));
  } catch {
    return null;
  }
}

type PageResponse<T> = { data: T[] | null; error: { message: string } | null };

async function readPages<T>(loadPage: (offset: number) => PromiseLike<PageResponse<T>>, failureMessage: string) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await loadPage(offset);
    if (error) throw new HttpError(500, `${failureMessage}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

async function getLinkedImagePaths(profileId: string) {
  try {
    const [createdItems, payableItems, courses] = await Promise.all([
      readPages((offset) => db.from('items').select('image_urls').eq('created_by', profileId).range(offset, offset + 999), 'Could not inspect linked item images before deletion'),
      readPages((offset) => db.from('items').select('image_urls').eq('payee_id', profileId).range(offset, offset + 999), 'Could not inspect linked item images before deletion'),
      readPages((offset) => db.from('courses').select('id').eq('lecturer_id', profileId).range(offset, offset + 999), 'Could not inspect linked courses before deletion'),
    ]);

    const uploadedFiles = await readPages(
      (offset) => db.storage.from(IMAGE_BUCKET).list(profileId, { limit: 1000, offset }),
      'Could not inspect uploaded item photos before deletion',
    );

    let courseItems: { image_urls: string[] | null }[] = [];
    const courseIds = courses.map((course) => course.id);
    for (let index = 0; index < courseIds.length; index += 100) {
      const courseIdBatch = courseIds.slice(index, index + 100);
      const items = await readPages(
        (offset) => db.from('items').select('image_urls').in('course_id', courseIdBatch).range(offset, offset + 999),
        'Could not inspect course item images before deletion',
      );
      courseItems.push(...items);
    }
    const referencedPaths = [...createdItems, ...payableItems, ...courseItems]
      .flatMap((item) => item.image_urls || [])
      .map(itemImagePath)
      .filter((path): path is string => path !== null
        && path.split('/').every((part) => part !== '..' && part !== '.'));
    const uploadedPaths = uploadedFiles
      .filter((file) => file.name && file.id)
      .map((file) => `${profileId}/${file.name}`);
    return [...new Set([...referencedPaths, ...uploadedPaths])];
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('Could not inspect linked records and photos before account deletion:', error);
    throw new HttpError(502, 'Could not inspect the account’s linked records and photos in Supabase. No deletion was started; check Supabase connectivity and retry.');
  }
}

async function removeLinkedImages(paths: string[]) {
  const uniquePaths = [...new Set(paths)];
  for (let offset = 0; offset < uniquePaths.length; offset += 100) {
    let error: { message: string } | null;
    try {
      ({ error } = await db.storage.from(IMAGE_BUCKET).remove(uniquePaths.slice(offset, offset + 100)));
    } catch (cleanupError) {
      console.error('Supabase item-photo cleanup could not be confirmed:', cleanupError);
      throw new HttpError(500, 'Supabase could not confirm item-photo cleanup. The profile remains disabled; check the account and retry cleanup.');
    }
    if (error) throw new HttpError(500, `Linked item photos could not be removed from Supabase: ${error.message}. Retry the account cleanup to finish.`);
  }
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to delete an account.');
  const actor = await requireUser(req);
  if (actor.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can permanently delete accounts.');

  const body = await req.json().catch(() => ({}));
  const profileId = typeof body.profile_id === 'string' ? body.profile_id.trim() : '';
  if (!profileId) throw new HttpError(400, 'Choose an account to delete.');
  if (profileId === actor.id) throw new HttpError(400, 'You cannot delete your own Super Admin account.');

  let target: { id: string; role: string } | null;
  let targetError: { message: string } | null;
  try {
    ({ data: target, error: targetError } = await db.from('profiles')
      .select('id,role')
      .eq('id', profileId)
      .maybeSingle());
  } catch (error) {
    console.error('Could not load the target account before deletion:', error);
    throw new HttpError(502, 'Could not load the selected account from Supabase. No deletion was started; check your connection and retry.');
  }
  if (targetError) throw new HttpError(500, `Could not load the target account: ${targetError.message}`);
  if (!target || !DELETABLE_PROFILE_ROLES.has(target.role)) {
    throw new HttpError(404, 'Account not found or cannot be managed.');
  }

  const imagePaths = await getLinkedImagePaths(profileId);
  let preflightError: { message: string } | null;
  try {
    ({ error: preflightError } = await db.rpc('admin_prepare_permanent_account_deletion', {
      p_profile_id: profileId,
    }));
  } catch (error) {
    console.error('Could not confirm account-deletion preflight:', error);
    throw new HttpError(502, 'Could not confirm the account-deletion safety check with Supabase. Check the account status in People before retrying.');
  }
  if (preflightError) throw new HttpError(409, preflightError.message);

  await removeLinkedImages(imagePaths);

  let deletionError: { message: string } | null;
  try {
    ({ error: deletionError } = await db.rpc('admin_permanently_delete_account', {
      p_profile_id: profileId,
    }));
  } catch (error) {
    console.error('Supabase account purge could not be confirmed:', error);
    throw new HttpError(500, 'Supabase could not confirm the profile and linked-record cleanup. Check People and Supabase before retrying.');
  }
  if (deletionError) {
    console.error('Supabase account data purge failed:', deletionError);
    throw new HttpError(500, `Linked Supabase data could not be purged: ${deletionError.message}. Retry the account cleanup to finish.`);
  }

  return json({ deleted: true });
}));
