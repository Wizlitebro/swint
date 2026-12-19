import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';

const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const textBase64Url = (text: string) => base64Url(new TextEncoder().encode(text));

function pemToDer(pem: string) {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const binary = atob(body);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function googleAccessToken(serviceAccount: { client_email: string; private_key: string }) {
  const now = Math.floor(Date.now() / 1000);
  const header = textBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = textBase64Url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput));
  const assertion = `${signingInput}.${base64Url(new Uint8Array(signature))}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.access_token) throw new HttpError(502, 'Could not authorize Firebase Cloud Messaging.');
  return result.access_token as string;
}

Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  if (!['super_admin', 'institution_admin'].includes(me.role)) throw new HttpError(403, 'Only administrators can send notifications.');
  const { announcement_id } = await req.json();
  if (!announcement_id) throw new HttpError(400, 'Announcement ID is required.');

  const { data: announcement, error: announcementError } = await db.from('platform_announcements')
    .select('id,title,body,scope,target_school_id,target_role,target_user_id,created_by')
    .eq('id', announcement_id)
    .maybeSingle();
  if (announcementError) throw announcementError;
  if (!announcement) throw new HttpError(404, 'Announcement not found.');
  if (me.role !== 'super_admin' && announcement.created_by !== me.id) throw new HttpError(403, 'You cannot send this announcement.');

  const rawServiceAccount = env('FCM_SERVICE_ACCOUNT_JSON');
  if (!rawServiceAccount) throw new HttpError(503, 'FCM_SERVICE_ACCOUNT_JSON is not configured.');
  let serviceAccount: { project_id: string; client_email: string; private_key: string };
  try {
    serviceAccount = JSON.parse(rawServiceAccount);
  } catch {
    throw new HttpError(503, 'FCM_SERVICE_ACCOUNT_JSON is invalid.');
  }
  if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new HttpError(503, 'FCM service account is incomplete.');
  }

  let profilesQuery = db.from('profiles').select('id,role,school_id').is('disabled_at', null);
  if (announcement.scope === 'institution') profilesQuery = profilesQuery.eq('school_id', announcement.target_school_id);
  if (announcement.scope === 'role') {
    profilesQuery = profilesQuery.eq('role', announcement.target_role);
    if (announcement.target_school_id) profilesQuery = profilesQuery.eq('school_id', announcement.target_school_id);
  }
  if (announcement.scope === 'user') profilesQuery = profilesQuery.eq('id', announcement.target_user_id);
  const { data: profiles, error: profilesError } = await profilesQuery;
  if (profilesError) throw profilesError;
  const userIds = (profiles || []).map((profile) => profile.id);
  if (!userIds.length) return json({ sent: 0, failed: 0 });

  const { data: subscriptions, error: subscriptionsError } = await db.from('push_subscriptions')
    .select('token,user_id')
    .eq('enabled', true)
    .in('user_id', userIds);
  if (subscriptionsError) throw subscriptionsError;

  const accessToken = await googleAccessToken(serviceAccount);
  let sent = 0;
  let failed = 0;
  for (const subscription of subscriptions || []) {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(serviceAccount.project_id)}/messages:send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: subscription.token,
          notification: { title: announcement.title || 'Important Notice', body: announcement.body },
          data: { title: announcement.title || 'Important Notice', body: announcement.body, url: '/' },
        },
      }),
    });
    if (response.ok) {
      sent++;
    } else {
      failed++;
      const status = response.status;
      if (status === 404 || status === 410) {
        await db.from('push_subscriptions').update({ enabled: false }).eq('token', subscription.token);
      }
    }
  }
  return json({ sent, failed });
}));
