import { importPKCS8, SignJWT } from 'npm:jose@5';
import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';

async function firebaseAccessToken() {
  const raw = env('FIREBASE_SERVICE_ACCOUNT_JSON');
  let account: { project_id?: string; client_email?: string; private_key?: string; token_uri?: string };
  if (raw) {
    try { account = JSON.parse(raw); } catch { throw new HttpError(503, 'Firebase service account JSON is invalid.'); }
  } else {
    account = { client_email: env('FIREBASE_SERVICE_ACCOUNT_EMAIL'), private_key: env('FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY') };
  }
  const projectId = env('FIREBASE_PROJECT_ID');
  if (!projectId || (account.project_id && account.project_id !== projectId) || !account.client_email || !account.private_key) {
    throw new HttpError(503, 'Firebase roster credentials are incomplete.');
  }
  const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
  const key = await importPKCS8(account.private_key.replace(/\\n/g, '\n'), 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/identitytoolkit' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(account.client_email)
    .setAudience(tokenUri)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key);
  const response = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.access_token) throw new HttpError(502, 'Could not authorize Firebase account lookup.');
  return { accessToken: result.access_token as string, projectId };
}

Deno.serve(handler(async (req) => {
  const actor = await requireUser(req);
  if (actor.role !== 'super_admin') throw new HttpError(403, 'Only Super Admin can view institution administrator roster.');
  const rosterSelect = 'id,full_name,email,created_at,school_id,role,primary_role,available_roles';
  const [byRole, byPrimaryRole, byAvailableRoles] = await Promise.all([
    db.from('profiles').select(rosterSelect).eq('role', 'institution_admin'),
    db.from('profiles').select(rosterSelect).eq('primary_role', 'institution_admin'),
    db.from('profiles').select(rosterSelect).contains('available_roles', ['institution_admin']),
  ]);
  const rosterError = byRole.error || byPrimaryRole.error || byAvailableRoles.error;
  if (rosterError) throw rosterError;
  const adminsById = new Map(
    [...(byRole.data || []), ...(byPrimaryRole.data || []), ...(byAvailableRoles.data || [])]
      .map((admin) => [admin.id, admin] as const),
  );
  const admins = [...adminsById.values()];
  const schoolIds = [...new Set(admins.map((admin) => admin.school_id).filter((id): id is string => typeof id === 'string'))];
  const { data: schools, error: schoolError } = schoolIds.length
    ? await db.from('schools').select('id,name,short_name').in('id', schoolIds)
    : { data: [], error: null };
  if (schoolError) throw schoolError;
  const schoolById = new Map((schools || []).map((school: { id: string; name: string; short_name: string }) => [school.id, school]));
  const adminsWithSchools = admins.map((admin) => ({
    ...admin,
    school: typeof admin.school_id === 'string' ? schoolById.get(admin.school_id) || null : null,
  }));
  const sortedAdmins = adminsWithSchools
    .sort((a, b) => new Date(String(b.created_at || 0)).getTime() - new Date(String(a.created_at || 0)).getTime());

  let firebaseUsers: Record<string, { lastLoginAt?: string; createdAt?: string }> = {};
  try {
    const { accessToken, projectId } = await firebaseAccessToken();
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}:accounts:query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ offset: 0, limit: 1000, returnUserInfo: true }),
    });
    const result = await response.json().catch(() => null);
    if (response.ok && Array.isArray(result?.users)) {
      firebaseUsers = Object.fromEntries(result.users.map((user: { localId?: string; lastLoginAt?: string; createdAt?: string }) =>
        [user.localId, { lastLoginAt: user.lastLoginAt, createdAt: user.createdAt }]));
    }
  } catch (firebaseError) {
    console.error('Could not load Firebase institution-admin login metadata:', firebaseError);
  }

  return json({
    admins: sortedAdmins.map((admin: any) => ({
      ...admin,
      firebase_created_at: firebaseUsers[admin.id]?.createdAt ? new Date(Number(firebaseUsers[admin.id].createdAt)).toISOString() : null,
      firebase_last_login_at: firebaseUsers[admin.id]?.lastLoginAt ? new Date(Number(firebaseUsers[admin.id].lastLoginAt)).toISOString() : null,
    })),
  });
}));
