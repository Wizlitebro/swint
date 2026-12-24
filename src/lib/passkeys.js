import { sb, supabaseAnonKey } from '../supabase';

export async function requestPasskeyAction(action, values = {}, user = null) {
  const headers = {
    'Content-Type': 'application/json',
    apikey: supabaseAnonKey,
  };
  if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;

  const response = await fetch(`${sb.supabaseUrl}/functions/v1/webauthn`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, ...values }),
  });
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    console.error('Could not read the passkey service response:', error);
    throw new Error('The passkey service returned an invalid response. Try again.');
  }
  if (!response.ok) throw new Error(payload?.error || `Passkey request failed with status ${response.status}.`);
  return payload;
}
