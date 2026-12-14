import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to prepare an institution-admin invitation.');
  const actor = await requireUser(req);
  if (actor.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can invite institution administrators.');

  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const schoolId = typeof body?.school_id === 'string' ? body.school_id.trim() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  if (!schoolId) throw new HttpError(400, 'Choose an institution.');

  const [{ data: school, error: schoolError }, { data: existingProfile, error: profileError }] = await Promise.all([
    db.from('schools').select('id,name,short_name').eq('id', schoolId).eq('active', true).maybeSingle(),
    db.from('profiles').select('id').eq('email', email).limit(1),
  ]);
  if (schoolError) throw new HttpError(500, `Could not verify the selected institution: ${schoolError.message}`);
  if (!school) throw new HttpError(400, 'Choose an active institution.');
  if (profileError) throw new HttpError(500, `Could not check the invited email: ${profileError.message}`);
  if (existingProfile?.length) {
    throw new HttpError(409, 'This email already has a Swint profile. Institution-admin invitations require a dedicated account.');
  }

  const { error: revokeError } = await db.from('institution_admin_invitations')
    .update({ revoked_at: new Date().toISOString() })
    .eq('email', email).is('accepted_at', null).is('revoked_at', null);
  if (revokeError) throw new HttpError(500, `Could not replace the previous invitation: ${revokeError.message}`);

  const token = randomToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error: insertError } = await db.from('institution_admin_invitations').insert({
    email,
    school_id: school.id,
    token_hash: await hashToken(token),
    invited_by: actor.id,
    expires_at: expiresAt,
  });
  if (insertError) throw new HttpError(500, `Could not create the invitation: ${insertError.message}`);

  return json({
    email,
    school: { id: school.id, name: school.name, short_name: school.short_name },
    token,
    expires_at: expiresAt,
  });
}));
