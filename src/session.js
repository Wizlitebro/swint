import { auth } from './firebase';
const URL = import.meta.env.VITE_SUPABASE_URL;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY;
let cache = null;

export async function loadSession(user, onboard, activeRole) {
  if (!URL || !ANON) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env, then restart the dev server.');
  }
  const idToken = await user.getIdToken();
  let res;
  try {
    res = await fetch(`${URL.replace(/\/+$/, '')}/functions/v1/session`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, apikey: ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify(onboard ? { onboard } : activeRole ? { active_role: activeRole } : {}),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error('Could not reach Supabase. Verify VITE_SUPABASE_URL, confirm the session function is deployed, and check your network/CORS settings.');
    }
    throw error;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not start your session.');
  cache = { token: data.token, exp: Date.now() + 55 * 60 * 1000 };
  return data;
}
export const clearSession = () => { cache = null; };
export async function getToken() {
  if (cache && cache.exp > Date.now() + 5 * 60 * 1000) return cache.token;
  const u = auth.currentUser;
  return u ? (await loadSession(u)).token : null;
}
