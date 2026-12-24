import { createClient } from '@supabase/supabase-js';
import { getToken } from './session';
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'missing';
export const sb = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://missing.supabase.co',
  supabaseAnonKey,
  { accessToken: getToken }
);

export async function invokeFunction(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error) {
    if (name === 'admin-delete-account' && error.name === 'FunctionsFetchError') {
      throw new Error('Could not reach the permanent-deletion service. Confirm admin-delete-account is deployed to this Supabase project with JWT verification disabled, then check your connection and retry.');
    }
    let message = error.message;
    if (error.context instanceof Response) {
      const payload = await error.context.clone().json().catch(() => null);
      if (typeof payload?.error === 'string') message = payload.error;
    }
    throw new Error(message);
  }
  return data;
}
