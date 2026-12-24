export const SOUND_EFFECTS_KEY = 'swint:sound-effects-enabled';

export function readSoundEffectsPreference(storage = window.localStorage) {
  try {
    return storage.getItem(SOUND_EFFECTS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function isPaidPaymentTransition(payload) {
  const status = payload?.new?.status;
  if (status !== 'success') return false;
  if (payload.eventType === 'INSERT') return true;
  return typeof payload?.old?.status === 'string' && payload.old.status !== 'success';
}
