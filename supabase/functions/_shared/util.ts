import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { jwtVerify } from 'npm:jose@5';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

export class HttpError extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}

export const env = (k: string) => Deno.env.get(k) ?? '';

export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let _db: SupabaseClient | null = null;
export const getDb = () => {
  if (!_db) {
    const url = env('SUPABASE_URL');
    const key = env('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) {
      throw new HttpError(500, 'Server database configuration is missing.');
    }
    _db = createClient(url, key);
  }
  return _db;
};

// Keep backwards compatibility if anything imports `db` directly
export const db = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const client = getDb();
    const val = Reflect.get(client, prop, receiver);
    return typeof val === 'function' ? val.bind(client) : val;
  },
});

export const secretKey = () => new TextEncoder().encode(env('SB_JWT_SECRET'));

// Wraps a function: CORS, JSON errors, no stack traces to the browser.
export const handler = (fn: (req: Request) => Promise<Response>) => async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    return await fn(req);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
};

// The caller must hold the token our "session" function signed.
export async function requireVerifiedSession(req: Request) {
  const authHeader = req.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer /i, '').trim();
  if (!token) throw new HttpError(401, 'Log in again.');

  const jwtSecret = env('SB_JWT_SECRET');
  if (!jwtSecret) throw new HttpError(500, 'Session signing secret is not configured.');

  let identity: { id: string; email: string };
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(jwtSecret), { audience: 'authenticated' });
    const id = payload.sub;
    const email = payload.email;
    if (typeof id !== 'string' || typeof email !== 'string' || !email.trim()) {
      throw new Error('Session identity is incomplete.');
    }
    identity = { id, email: email.trim().toLowerCase() };
  } catch {
    throw new HttpError(401, 'Log in again.');
  }
  return identity;
}

// The caller must hold a valid session and have a Swint profile.
export async function requireUser(req: Request) {
  const identity = await requireVerifiedSession(req);
  const { data } = await getDb().from('profiles').select('*').eq('id', identity.id).maybeSingle();
  if (!data) throw new HttpError(401, 'Log in again.');
  if (data.disabled_at) throw new HttpError(403, 'This account has been disabled. Contact Swint support for help.');
  const activeRole = data.active_role || data.role;
  if (
    ['super_admin', 'institution_admin'].includes(activeRole)
    && data.passkey_required_after
    && new Date(data.passkey_required_after).getTime() <= Date.now()
  ) {
    const { count, error } = await getDb().from('passkey_credentials')
      .select('credential_id', { count: 'exact', head: true })
      .eq('user_id', identity.id);
    if (error) throw error;
    if (!count) throw new HttpError(403, 'Add a passkey to your administrator account before continuing.');
  }
  return data;
}

export async function hmacHex(secret: string, data: string, hash = 'SHA-512') {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function encryptSensitiveValue(value: string) {
  const secret = env('SB_JWT_SECRET');
  if (!secret) throw new HttpError(500, 'Sensitive account data encryption is not configured.');
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  const key = await crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(value)));
  const bytes = new Uint8Array(iv.length + ciphertext.length);
  bytes.set(iv);
  bytes.set(ciphertext, iv.length);
  return `enc:v1:${btoa(String.fromCharCode(...bytes))}`;
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}