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
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to prepare a Super Admin invitation.');
  const actor = await requireUser(req);
  if (actor.role !== 'super_admin') throw new HttpError(403, 'Only a Super Admin can invite another Super Admin.');

  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, 'Enter a valid email address.');
  }

  const { data: existingProfile, error: profileError } = await db.from('profiles')
    .select('id,role,primary_role,available_roles')
    .eq('email', email)
    .maybeSingle();
  if (profileError) throw new HttpError(500, `Could not verify the invitee account: ${profileError.message}`);
  const existingRoles = new Set([
    existingProfile?.role,
    existingProfile?.primary_role,
    ...(Array.isArray(existingProfile?.available_roles) ? existingProfile.available_roles : []),
  ].filter((role): role is string => Boolean(role)));
  if (existingRoles.has('super_admin')) {
    throw new HttpError(409, 'This email already has Super Admin access.');
  }

  const { error: revokeError } = await db.from('super_admin_invitations')
    .update({ revoked_at: new Date().toISOString() })
    .eq('email', email).is('accepted_at', null).is('revoked_at', null);
  if (revokeError) throw new HttpError(500, `Could not replace the previous invitation: ${revokeError.message}`);

  const token = randomToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error: insertError } = await db.from('super_admin_invitations').insert({
    email,
    token_hash: await hashToken(token),
    invited_by: actor.id,
    expires_at: expiresAt,
  });
  if (insertError) throw new HttpError(500, `Could not create the invitation: ${insertError.message}`);

  return json({ email, token, expires_at: expiresAt });
}));
