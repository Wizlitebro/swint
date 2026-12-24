import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { getFirebaseAdminAccessToken } from '../_shared/firebase_admin.ts';

const IMAGE_BUCKET = 'item-images';
const RESET_CONFIRMATION = 'RESET SWINT TEST DATA';

type PageResponse<T> = { data: T[] | null; error: { message: string } | null };
type ProfileRow = { id: string; email: string; role: string };
type ImageRow = { image_urls: string[] | null };
type FirebaseAccount = { localId?: string; email?: string };

async function readPages<T>(
  loadPage: (offset: number) => PromiseLike<PageResponse<T>>,
  failureMessage: string,
) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await loadPage(offset);
    if (error) throw new HttpError(500, `${failureMessage}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

function itemImagePath(url: string) {
  try {
    const pathname = new URL(url).pathname;
    const marker = '/storage/v1/object/public/item-images/';
    const markerIndex = pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    const path = decodeURIComponent(pathname.slice(markerIndex + marker.length));
    return path && path.split('/').every((part) => part && part !== '..' && part !== '.') ? path : null;
  } catch {
    return null;
  }
}

async function firebaseRequest(
  url: string,
  accessToken: string,
  body: Record<string, unknown>,
  description: string,
) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new HttpError(502, `Could not reach Firebase while ${description}.`);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof result?.error?.message === 'string' ? `: ${result.error.message}` : '';
    throw new HttpError(502, `Firebase failed while ${description} (${response.status})${detail}.`);
  }
  return result;
}

async function firebaseGet(url: string, accessToken: string, description: string) {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    throw new HttpError(502, `Could not reach Firebase while ${description}.`);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof result?.error?.message === 'string' ? `: ${result.error.message}` : '';
    throw new HttpError(502, `Firebase failed while ${description} (${response.status})${detail}.`);
  }
  return result;
}

async function listFirebaseAccounts(projectId: string, accessToken: string) {
  const users: FirebaseAccount[] = [];
  let nextPageToken: string | undefined;
  const seenPageTokens = new Set<string>();
  const baseUrl = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:batchGet`;

  do {
    const url = new URL(baseUrl);
    url.searchParams.set('maxResults', '1000');
    if (nextPageToken) url.searchParams.set('nextPageToken', nextPageToken);
    const result = await firebaseGet(url.toString(), accessToken, 'listing Firebase accounts');
    if (!Array.isArray(result?.users)) {
      throw new HttpError(502, 'Firebase returned an invalid account list. No data was deleted.');
    }
    users.push(...result.users);
    const pageToken = typeof result?.nextPageToken === 'string' ? result.nextPageToken : '';
    if (!pageToken) break;
    if (seenPageTokens.has(pageToken)) {
      throw new HttpError(502, 'Firebase returned a repeated account-list page token. No account data was deleted.');
    }
    seenPageTokens.add(pageToken);
    nextPageToken = pageToken;
  } while (nextPageToken);

  return users;
}

async function readItemImagePaths() {
  const items = await readPages(
    (offset) => db.from('items').select('image_urls').order('id').range(offset, offset + 999),
    'Could not inspect item photos before reset',
  ) as ImageRow[];
  return items.flatMap((item) => item.image_urls || [])
    .map(itemImagePath)
    .filter((path): path is string => path !== null);
}

async function readUploadedImagePaths(profileIds: string[]) {
  const paths: string[] = [];
  for (const profileId of profileIds) {
    const files = await readPages(
      (offset) => db.storage.from(IMAGE_BUCKET).list(profileId, { limit: 1000, offset }),
      `Could not inspect photos for account ${profileId}`,
    );
    paths.push(...files
      .filter((file) => file.name && file.id)
      .map((file) => `${profileId}/${file.name}`));
  }
  return paths;
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to reset testing data.');
  const actor = await requireUser(req);
  if (actor.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can reset testing data.');

  const body = await req.json().catch(() => ({}));
  if (body.confirmation !== RESET_CONFIRMATION) {
    throw new HttpError(400, `Type "${RESET_CONFIRMATION}" to confirm the full test-data reset.`);
  }

  const [profiles, itemImagePaths, firebase] = await Promise.all([
    readPages(
      (offset) => db.from('profiles').select('id,email,role').order('id').range(offset, offset + 999),
      'Could not inspect Swint accounts before reset',
    ) as Promise<ProfileRow[]>,
    readItemImagePaths(),
    getFirebaseAdminAccessToken(),
  ]);
  const profileRows = profiles;
  const superAdminIds = new Set(profileRows.filter((profile) => profile.role === 'super_admin').map((profile) => profile.id));
  const superAdminEmails = new Set(profileRows
    .filter((profile) => profile.role === 'super_admin')
    .map((profile) => profile.email.trim().toLowerCase()));
  const configuredSuperAdminEmail = env('SUPER_ADMIN_EMAIL').trim().toLowerCase();
  if (configuredSuperAdminEmail) superAdminEmails.add(configuredSuperAdminEmail);

  const firebaseAccounts = await listFirebaseAccounts(firebase.projectId, firebase.accessToken);
  if (firebaseAccounts.some((account) => typeof account.localId !== 'string' || !account.localId)) {
    throw new HttpError(502, 'Firebase returned an account without a user ID. No data was deleted.');
  }
  const accountsToDelete = firebaseAccounts.filter((account) => {
    if (!account.localId) return false;
    if (superAdminIds.has(account.localId)) return false;
    const email = account.email?.trim().toLowerCase();
    return !email || !superAdminEmails.has(email);
  });
  const accountIdsToDelete = accountsToDelete
    .map((account) => account.localId)
    .filter((localId): localId is string => Boolean(localId));
  const uploadedImagePaths = await readUploadedImagePaths(accountIdsToDelete);

  let authAccountsDeleted = 0;
  const deleteUrl = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(firebase.projectId)}/accounts:batchDelete`;
  for (let offset = 0; offset < accountsToDelete.length; offset += 1000) {
    const localIds = accountsToDelete.slice(offset, offset + 1000)
      .map((account) => account.localId)
      .filter((localId): localId is string => Boolean(localId));
    try {
      const result = await firebaseRequest(deleteUrl, firebase.accessToken, { localIds, force: true }, 'deleting non-Super-Admin accounts');
      const failures = Array.isArray(result?.errors) ? result.errors.length : 0;
      authAccountsDeleted += Math.max(0, localIds.length - failures);
      if (failures) {
        throw new HttpError(502, `Firebase deleted ${authAccountsDeleted} accounts but reported ${failures} failures. Supabase records were not reset; resolve the Firebase errors and retry.`);
      }
    } catch (error) {
      if (error instanceof HttpError) {
        if (error.message.includes('Supabase records were not reset')) throw error;
        throw new HttpError(502, `${error.message} Firebase accounts may already have been deleted; Supabase records were not reset. Resolve the Firebase issue and retry.`);
      }
      throw new HttpError(502, 'Firebase account deletion could not be confirmed. Supabase records were not reset; check Firebase and retry.');
    }
  }

  let resetResult: Record<string, unknown> | null;
  let resetError: { message: string } | null;
  try {
    ({ data: resetResult, error: resetError } = await db.rpc('admin_reset_testing_data', {
      p_admin_id: actor.id,
    }));
  } catch (error) {
    console.error('The Supabase testing-data reset could not be confirmed:', error);
    throw new HttpError(500, 'Firebase accounts were deleted, but Supabase could not confirm the database reset. Retry the reset; already deleted Firebase users will be skipped.');
  }
  if (resetError || !resetResult) {
    console.error('The Supabase testing-data reset failed:', resetError?.message || 'No result returned');
    throw new HttpError(500, `Firebase accounts were deleted, but the Supabase reset did not complete${resetError?.message ? `: ${resetError.message}` : ''}. Retry the reset; already deleted Firebase users will be skipped.`);
  }

  const imagePaths = [...new Set([...itemImagePaths, ...uploadedImagePaths])];
  const imageErrors: string[] = [];
  for (let offset = 0; offset < imagePaths.length; offset += 100) {
    try {
      const { error } = await db.storage.from(IMAGE_BUCKET).remove(imagePaths.slice(offset, offset + 100));
      if (error) imageErrors.push(error.message);
    } catch (error) {
      imageErrors.push(error instanceof Error ? error.message : 'Unknown storage error');
    }
  }

  return json({
    ...resetResult,
    firebase_accounts_deleted: authAccountsDeleted,
    image_cleanup_warning: imageErrors.length
      ? 'Test data was reset, but some stored item photos could not be removed. Review the item-images bucket.'
      : null,
  });
}));
