import { getToken } from './session';

async function callFunction(name, body, bearer, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The request timed out. Check your connection and try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

// Calls an Edge Function as the signed-in user.
export async function fn(name, body = {}, { timeoutMs = 30000 } = {}) {
  return callFunction(name, body, await getToken(), timeoutMs);
}

// Calls a public Edge Function with only the project's public anonymous key.
export async function publicFn(name, body = {}, { timeoutMs = 30000 } = {}) {
  return callFunction(name, body, import.meta.env.VITE_SUPABASE_ANON_KEY, timeoutMs);
}
