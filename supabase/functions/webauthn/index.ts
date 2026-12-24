import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from 'jsr:@simplewebauthn/server@14.2.1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'npm:jose@5';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' },
  });
const projectId = Deno.env.get('FIREBASE_PROJECT_ID');
const rpID = 'swint-2027.web.app';
const expectedOrigin = `https://${rpID}`;
const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

class RequestError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

function normalizePrivateKey(value: string) {
  let key = value.trim().replace(/^\uFEFF/, '');
  if (key.startsWith('{')) {
    let account: unknown;
    try {
      account = JSON.parse(key);
    } catch {
      throw new RequestError('Passkey sign-in credentials are malformed. Use the complete Firebase service-account private key.', 503);
    }
    if (typeof account !== 'object' || account === null || !('private_key' in account) || typeof account.private_key !== 'string') {
      throw new RequestError('Passkey sign-in credentials are malformed. Use the complete Firebase service-account private key.', 503);
    }
    key = account.private_key;
  } else if (key.startsWith('"') && key.endsWith('"')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(key);
    } catch {
      throw new RequestError('Passkey sign-in credentials are malformed. Use the complete Firebase service-account private key.', 503);
    }
    if (typeof parsed !== 'string') {
      throw new RequestError('Passkey sign-in credentials are malformed. Use the complete Firebase service-account private key.', 503);
    }
    key = parsed;
  } else if (key.startsWith("'") && key.endsWith("'")) {
    key = key.slice(1, -1);
  }

  key = key
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (key.startsWith('-----BEGIN PRIVATE KEY-----')) return key;

  if (/^[A-Za-z0-9+/=\s]+$/.test(key)) {
    const encoded = key.replace(/\s/g, '');
    if (encoded) {
      let decoded: string;
      try {
        decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))).trim();
      } catch {
        throw new RequestError('Passkey sign-in credentials are malformed. Use the complete Firebase service-account private key.', 503);
      }
      if (decoded.startsWith('-----BEGIN PRIVATE KEY-----')) return decoded;
      return `-----BEGIN PRIVATE KEY-----\n${encoded.match(/.{1,64}/g)?.join('\n')}\n-----END PRIVATE KEY-----`;
    }
  }

  console.error('Passkey sign-in service-account key is not in PKCS#8 PEM format.');
  throw new RequestError('Passkey sign-in credentials are invalid. Use the complete Firebase service-account private key, including its BEGIN and END lines.', 503);
}

async function authenticatedProfile(request: Request) {
  if (!projectId) throw new RequestError('Passkey sign-in is not configured for this Firebase project.', 503);
  const idToken = (request.headers.get('authorization') || '').replace(/^Bearer /i, '');
  if (!idToken) throw new RequestError('Sign in before managing passkeys.', 401);
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    }));
  } catch (error) {
    if (error instanceof Error && [
      'JWTExpired',
      'JWTClaimValidationFailed',
      'JWTInvalid',
      'JWSInvalid',
      'JWSSignatureVerificationFailed',
      'JWKSNoMatchingKey',
    ].includes(error.name)) {
      throw new RequestError('Your sign-in session has expired. Sign in again.', 401);
    }
    throw error;
  }
  const userId = typeof payload.sub === 'string' ? payload.sub : '';
  const email = typeof payload.email === 'string' ? payload.email : '';
  if (!userId || !email || payload.email_verified !== true) {
    throw new RequestError('Verify your email before managing passkeys.', 403);
  }
  const { data: profile, error } = await db.from('profiles')
    .select('id,email,full_name,disabled_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!profile) throw new RequestError('Complete your Swint account setup before adding a passkey.', 403);
  if (profile.disabled_at) throw new RequestError('This account has been disabled.', 403);
  return { userId, email, displayName: profile.full_name || email };
}

async function saveChallenge(purpose: 'registration' | 'authentication', challenge: string, userId: string | null) {
  const now = new Date();
  const { error: cleanupError } = await db.from('passkey_challenges')
    .delete()
    .lt('expires_at', now.toISOString());
  if (cleanupError) throw cleanupError;
  const { data, error } = await db.from('passkey_challenges')
    .insert({
      challenge,
      purpose,
      user_id: userId,
      expires_at: new Date(now.getTime() + 5 * 60 * 1000).toISOString(),
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

async function consumeChallenge(id: string, purpose: 'registration' | 'authentication', userId: string | null) {
  let query = db.from('passkey_challenges')
    .delete()
    .eq('id', id)
    .eq('purpose', purpose)
    .gt('expires_at', new Date().toISOString());
  query = userId ? query.eq('user_id', userId) : query.is('user_id', null);
  const { data, error } = await query.select('challenge').maybeSingle();
  if (error) throw error;
  if (!data) throw new RequestError('That passkey request expired or was already used. Try again.', 400);
  return data.challenge as string;
}

async function loadFirebaseSigner() {
  const rawAccount = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON');
  let account: { project_id?: string; client_email?: string; private_key?: string };
  if (rawAccount) {
    try {
      account = JSON.parse(rawAccount);
    } catch {
      console.error('Passkey sign-in cannot use the Firebase service-account JSON because it is invalid.');
      throw new RequestError('Passkey sign-in is not configured yet. Use Google or email and password.', 503);
    }
  } else {
    account = {
      client_email: Deno.env.get('FIREBASE_SERVICE_ACCOUNT_EMAIL'),
      private_key: Deno.env.get('FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY'),
    };
  }
  const serviceAccountEmail = account.client_email;
  const privateKeyValue = account.private_key;
  if (!serviceAccountEmail || !privateKeyValue) {
    console.error('Passkey sign-in cannot mint a Firebase token because the server signer is not configured.');
    throw new RequestError('Passkey sign-in is not configured yet. Use Google or email and password.', 503);
  }
  if (!projectId || (account.project_id && account.project_id !== projectId)) {
    console.error('Passkey sign-in service account does not match the configured Firebase project.');
    throw new RequestError('Passkey sign-in is not configured yet. Use Google or email and password.', 503);
  }
  let privateKey: CryptoKey;
  try {
    privateKey = await importPKCS8(normalizePrivateKey(privateKeyValue), 'RS256');
  } catch (error) {
    if (error instanceof RequestError) throw error;
    console.error('Passkey sign-in service-account key could not be imported as PKCS#8.');
    throw new RequestError('Passkey sign-in credentials are invalid. Use Google or email and password while the server key is corrected.', 503);
  }
  return { serviceAccountEmail, privateKey };
}

async function createFirebaseCustomToken(userId: string) {
  const { serviceAccountEmail, privateKey } = await loadFirebaseSigner();
  return new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(serviceAccountEmail)
    .setSubject(serviceAccountEmail)
    .setAudience('https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  try {
    const body = await request.json() as {
      action?: string;
      challengeId?: string;
      response?: RegistrationResponseJSON | AuthenticationResponseJSON;
      credentialId?: string;
    };
    if (!body.action) throw new RequestError('Choose a passkey action.', 400);

    if (body.action === 'authentication-options') {
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: 'preferred',
      });
      const challengeId = await saveChallenge('authentication', options.challenge, null);
      return json({ options, challengeId });
    }

    if (body.action === 'authentication-verify') {
      if (!body.challengeId || !body.response) throw new RequestError('The passkey response is incomplete.', 400);
      const challenge = await consumeChallenge(body.challengeId, 'authentication', null);
      const response = body.response as AuthenticationResponseJSON;
      const { data: credential, error: credentialError } = await db.from('passkey_credentials')
        .select('credential_id,user_id,public_key,counter,transports')
        .eq('credential_id', response.id)
        .maybeSingle();
      if (credentialError) throw credentialError;
      if (!credential) throw new RequestError('Passkey sign-in failed. Try another sign-in method.', 401);

      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin,
        expectedRPID: rpID,
        credential: {
          id: credential.credential_id,
          publicKey: base64UrlToBytes(credential.public_key),
          counter: Number(credential.counter),
          transports: credential.transports || [],
        },
      });
      if (!verification.verified) throw new RequestError('Passkey sign-in could not be verified.', 401);

      const { data: profile, error: profileError } = await db.from('profiles')
        .select('id,disabled_at')
        .eq('id', credential.user_id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile || profile.disabled_at) throw new RequestError('This account is unavailable. Contact Swint support.', 403);

      const { error: updateError } = await db.from('passkey_credentials')
        .update({
          counter: verification.authenticationInfo.newCounter,
          last_used_at: new Date().toISOString(),
        })
        .eq('credential_id', credential.credential_id);
      if (updateError) throw updateError;

      const firebaseToken = await createFirebaseCustomToken(credential.user_id);
      return json({ firebaseToken });
    }

    const user = await authenticatedProfile(request);

    if (body.action === 'list') {
      const { data, error } = await db.from('passkey_credentials')
        .select('credential_id,device_type,backed_up,created_at,last_used_at')
        .eq('user_id', user.userId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return json({ passkeys: data || [] });
    }

    if (body.action === 'registration-options') {
      await loadFirebaseSigner();
      const { data: existing, error } = await db.from('passkey_credentials')
        .select('credential_id,transports')
        .eq('user_id', user.userId);
      if (error) throw error;
      const options = await generateRegistrationOptions({
        rpName: "Swint' Campus Payments",
        rpID,
        userID: new Uint8Array(await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(`${projectId}:${user.userId}`),
        )),
        userName: user.email,
        userDisplayName: user.displayName,
        attestationType: 'none',
        authenticatorSelection: {
          residentKey: 'required',
          userVerification: 'preferred',
        },
        excludeCredentials: (existing || []).map((item) => ({
          id: item.credential_id,
          transports: item.transports || [],
        })),
      });
      const challengeId = await saveChallenge('registration', options.challenge, user.userId);
      return json({ options, challengeId });
    }

    if (body.action === 'registration-verify') {
      if (!body.challengeId || !body.response) throw new RequestError('The passkey response is incomplete.', 400);
      const challenge = await consumeChallenge(body.challengeId, 'registration', user.userId);
      const verification = await verifyRegistrationResponse({
        response: body.response as RegistrationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin,
        expectedRPID: rpID,
      });
      if (!verification.verified || !verification.registrationInfo) {
        throw new RequestError('Passkey registration could not be verified.', 400);
      }
      const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
      const { error } = await db.from('passkey_credentials').insert({
        credential_id: credential.id,
        user_id: user.userId,
        public_key: bytesToBase64Url(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports || [],
        device_type: credentialDeviceType,
        backed_up: credentialBackedUp,
      });
      if (error?.code === '23505') throw new RequestError('This passkey is already registered to a Swint account.', 409);
      if (error) throw error;
      return json({ verified: true });
    }

    if (body.action === 'remove') {
      if (!body.credentialId) throw new RequestError('Choose a passkey to remove.', 400);
      const { data, error } = await db.from('passkey_credentials')
        .delete()
        .eq('credential_id', body.credentialId)
        .eq('user_id', user.userId)
        .select('credential_id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new RequestError('That passkey was not found on your account.', 404);
      return json({ removed: true });
    }

    throw new RequestError('Unknown passkey action.', 400);
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      return json({ error: 'Passkey request was cancelled or timed out.' }, 400);
    }
    console.error('WebAuthn request failed:', error);
    return json({ error: 'Could not complete the passkey request. Try again.' }, 500);
  }
});
