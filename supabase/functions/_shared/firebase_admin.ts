import { importPKCS8, SignJWT } from 'npm:jose@5';
import { env, HttpError } from './util.ts';

type FirebaseServiceAccount = {
  project_id?: string;
  client_email?: string;
  private_key?: string;
  token_uri?: string;
};

export async function getFirebaseAdminAccessToken() {
  const rawAccount = env('FIREBASE_SERVICE_ACCOUNT_JSON');
  let account: FirebaseServiceAccount;
  if (rawAccount) {
    try {
      account = JSON.parse(rawAccount);
    } catch {
      throw new HttpError(503, 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
  } else {
    account = {
      client_email: env('FIREBASE_SERVICE_ACCOUNT_EMAIL'),
      private_key: env('FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY'),
    };
  }

  const projectId = env('FIREBASE_PROJECT_ID');
  const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
  if (!projectId || (account.project_id && account.project_id !== projectId)
    || !account.client_email || !account.private_key) {
    throw new HttpError(503, 'Firebase Admin credentials are incomplete or do not match FIREBASE_PROJECT_ID. Configure FIREBASE_SERVICE_ACCOUNT_JSON, or FIREBASE_SERVICE_ACCOUNT_EMAIL and FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY.');
  }

  let assertion: string;
  try {
    const privateKey = account.private_key
      .trim()
      .replace(/^(['"])([\s\S]*)\1$/, '$2')
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\r\n?/g, '\n');
    const signingKey = await importPKCS8(privateKey, 'RS256');
    assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/identitytoolkit' })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(account.client_email)
      .setAudience(tokenUri)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(signingKey);
  } catch {
    throw new HttpError(503, 'The Firebase service-account signing key could not be loaded.');
  }

  let response: Response;
  try {
    response = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
  } catch {
    throw new HttpError(502, 'Could not reach Firebase to authorize the account operation.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.access_token !== 'string') {
    throw new HttpError(502, `Firebase could not authorize the account operation (${response.status}).`);
  }
  return { accessToken: result.access_token as string, projectId };
}
