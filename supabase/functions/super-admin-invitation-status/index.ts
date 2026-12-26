import { db, handler, HttpError, json } from '../_shared/util.ts';

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to check an invitation.');
  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : '';
  if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, 'Invalid invitation link.');
  const { data: invitation, error } = await db.from('super_admin_invitations')
    .select('email,accepted_at,revoked_at,expires_at')
    .eq('token_hash', await hashToken(token))
    .maybeSingle();
  if (error) throw error;
  if (!invitation) return json({ status: 'invalid' });
  if (invitation.accepted_at) return json({ status: 'accepted', accepted_email: invitation.email });
  if (invitation.revoked_at) return json({ status: 'revoked' });
  if (new Date(invitation.expires_at).getTime() <= Date.now()) return json({ status: 'expired' });
  return json({ status: 'active' });
}));
