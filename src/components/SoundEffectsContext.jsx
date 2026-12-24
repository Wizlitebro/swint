import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { readSoundEffectsPreference, SOUND_EFFECTS_KEY } from '../soundEffects';

const SoundEffectsContext = createContext(null);

export function SoundEffectsProvider({ children }) {
  const [enabled, setEnabledState] = useState(readSoundEffectsPreference);
  const enabledRef = useRef(enabled);
  const contextRef = useRef(null);
  const activeNodesRef = useRef(new Set());
  enabledRef.current = enabled;

  const stopAll = useCallback(() => {
    for (const node of activeNodesRef.current) {
      try {
        node.stop();
      } catch {
        // A node may already have stopped naturally.
      }
      node.disconnect();
    }
    activeNodesRef.current.clear();
    const context = contextRef.current;
    if (context && context.state !== 'closed') {
      context.suspend().catch((error) => console.error('Could not stop sound effects:', error));
    }
  }, []);

  const playTone = useCallback(async ({ frequency, duration, volume, delay = 0 }) => {
    if (!enabledRef.current || document.hidden || !document.hasFocus()) return;
    try {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) return;
      let context = contextRef.current;
      if (!context || context.state === 'closed') {
        context = new AudioContextConstructor();
        contextRef.current = context;
      }
      if (context.state === 'suspended') await context.resume();
      if (!enabledRef.current || document.hidden || !document.hasFocus()) return;
      const startAt = context.currentTime + delay;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      activeNodesRef.current.add(oscillator);
      oscillator.onended = () => {
        activeNodesRef.current.delete(oscillator);
        oscillator.disconnect();
        gain.disconnect();
      };
      oscillator.start(startAt);
      oscillator.stop(startAt + duration + 0.01);
    } catch (error) {
      console.error('Could not play a sound effect:', error);
    }
  }, []);

  const playClick = useCallback(() => {
    void playTone({ frequency: 260, duration: 0.045, volume: 0.045 });
  }, [playTone]);

  const playPayment = useCallback(() => {
    void playTone({ frequency: 880, duration: 0.22, volume: 0.10 });
    void playTone({ frequency: 1320, duration: 0.16, volume: 0.075, delay: 0.10 });
  }, [playTone]);

  const setEnabled = useCallback((value) => {
    const next = Boolean(value);
    enabledRef.current = next;
    setEnabledState(next);
    try {
      window.localStorage.setItem(SOUND_EFFECTS_KEY, String(next));
    } catch (error) {
      console.error('Could not save the sound effects preference:', error);
    }
    if (!next) stopAll();
  }, [stopAll]);

  useEffect(() => {
    const onClick = (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest('button');
      if (button && !button.disabled) playClick();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [playClick]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) stopAll();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', stopAll);
    window.addEventListener('blur', stopAll);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', stopAll);
      window.removeEventListener('blur', stopAll);
    };
  }, [stopAll]);

  useEffect(() => {
    const syncPreference = (event) => {
      if (event.key !== SOUND_EFFECTS_KEY) return;
      const value = event.newValue === 'true';
      enabledRef.current = value;
      setEnabledState(value);
      if (!value) stopAll();
    };
    window.addEventListener('storage', syncPreference);
    return () => window.removeEventListener('storage', syncPreference);
  }, [stopAll]);

  useEffect(() => () => {
    stopAll();
    const context = contextRef.current;
    if (context && context.state !== 'closed') context.close().catch((error) => console.error('Could not close sound effects:', error));
  }, [stopAll]);

  const value = useMemo(() => ({ enabled, setEnabled, playClick, playPayment }), [enabled, playClick, playPayment, setEnabled]);
  return <SoundEffectsContext.Provider value={value}>{children}</SoundEffectsContext.Provider>;
}

export function useSoundEffects() {
  const context = useContext(SoundEffectsContext);
  if (!context) throw new Error('useSoundEffects must be used within SoundEffectsProvider.');
  return context;
}
