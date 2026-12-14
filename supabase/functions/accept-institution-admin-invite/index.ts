import { db, handler, HttpError, json, requireVerifiedSession } from '../_shared/util.ts';

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to accept an invitation.');
  const identity = await requireVerifiedSession(req);
  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : '';
  const fullName = typeof body?.full_name === 'string' ? body.full_name.trim() : '';
  if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, 'This invitation link is invalid.');
  if (!fullName || fullName.length > 200) throw new HttpError(400, 'Enter your full name before accepting the invitation.');

  const { data, error } = await db.rpc('accept_institution_admin_invitation', {
    p_token_hash: await hashToken(token),
    p_profile_id: identity.id,
    p_email: identity.email,
    p_full_name: fullName,
  });
  if (error) {
    if (error.code === 'P0001') throw new HttpError(400, error.message);
    console.error('Could not accept institution-admin invitation:', error.code);
    throw new HttpError(500, 'Could not accept this invitation. Try again.');
  }
  const acceptedInvitation = Array.isArray(data) ? data[0] : null;
  if (!acceptedInvitation) throw new HttpError(500, 'The invitation was accepted but institution details could not be loaded.');
  return json({ school: { id: acceptedInvitation.school_id, name: acceptedInvitation.school_name } });
}));
