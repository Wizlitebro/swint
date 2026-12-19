import { db, handler, HttpError, json, requireVerifiedSession } from '../_shared/util.ts';

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2,'0')).join('');
}

Deno.serve(handler(async (req) => {
  const identity = await requireVerifiedSession(req);
  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : '';
  const fullName = typeof body?.full_name === 'string' ? body.full_name.trim() : '';
  if (!/^[a-f0-9]{64}$/.test(token) || !fullName) throw new HttpError(400, 'Invalid invitation or name.');
  const { data, error } = await db.rpc('accept_general_course_rep_invitation', {
    p_token_hash: await hashToken(token),
    p_profile_id: identity.id,
    p_email: identity.email,
    p_full_name: fullName,
  });
  if (error) throw new HttpError(400, error.message);
  const accepted = Array.isArray(data) ? data[0] : null;
  if (!accepted) throw new HttpError(500, 'Invitation accepted but assignment could not be loaded.');
  return json({ assignment: accepted });
}));
