import { env, HttpError } from './util.ts';

type FirebaseServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

export function getFirebaseServiceAccount(): FirebaseServiceAccount {
  const raw = env('FCM_SERVICE_ACCOUNT_JSON');
  if (raw) {
    let account: FirebaseServiceAccount;
    try {
      account = JSON.parse(raw);
    } catch {
      throw new HttpError(503, 'FCM_SERVICE_ACCOUNT_JSON is invalid.');
    }
    if (!account.project_id || !account.client_email || !account.private_key) {
      throw new HttpError(503, 'FCM service account is incomplete.');
    }
    return account;
  }

  const account = {
    project_id: env('FIREBASE_PROJECT_ID'),
    client_email: env('FIREBASE_SERVICE_ACCOUNT_EMAIL'),
    private_key: env('FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY').replace(/\\n/g, '\n'),
  };
  if (!account.project_id || !account.client_email || !account.private_key) {
    throw new HttpError(503, 'FCM service account is not configured.');
  }
  return account;
}

const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const textBase64Url = (text: string) => base64Url(new TextEncoder().encode(text));

function pemToDer(pem: string) {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const binary = atob(body);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export async function googleAccessToken(serviceAccount: FirebaseServiceAccount) {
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

export function sendFcmMessage(
  projectId: string,
  accessToken: string,
  token: string,
  notification: { title: string; body: string },
  data: Record<string, string>,
) {
  return fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: { token, notification, data } }),
  });
}
