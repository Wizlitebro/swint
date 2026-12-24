import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { sb } from '../supabase';
import { useAuth } from '../auth.jsx';
import { DEFAULT_AMBIENT_AUDIO_VOLUME, MAX_AMBIENT_AUDIO_VOLUME, useSiteSettings } from '../siteSettings.jsx';

const PREFERENCE_KEY = 'swint:ambient-audio-enabled';
const PUBLIC_AUDIO_ROUTES = new Set(['/','/login','/signup','/verify-email','/forgot-password']);
const DASHBOARD_ROUTES = ['/student','/lecturer','/admin','/institution-admin','/general-course-rep','/personal-account'];
const AmbientAudioContext = createContext(null);

function readPreference() {
  try {
    return window.localStorage.getItem(PREFERENCE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function AmbientAudioProvider({ children }) {
  const { pathname } = useLocation();
  const { profile, ready: authReady } = useAuth();
  const { settings } = useSiteSettings();
  const available = settings.ambientAudioEnabled === true;
  const configuredVolume = Number(settings.ambientAudioVolume);
  const volume = Number.isFinite(configuredVolume)
    ? Math.max(0, Math.min(MAX_AMBIENT_AUDIO_VOLUME, configuredVolume))
    : DEFAULT_AMBIENT_AUDIO_VOLUME;
  const [enabled, setEnabledState] = useState(readPreference);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const enabledRef = useRef(enabled);
  const loadingRef = useRef(loading);
  const audioContextRef = useRef(null);
  const audioBufferRef = useRef(null);
  const sourceRef = useRef(null);
  const gainRef = useRef(null);
  const requestIdRef = useRef(0);
  const volumeRef = useRef(volume);
  const activeAccountIdRef = useRef(null);
  const backgroundPausedRef = useRef(false);
  const resumeOnForegroundRef = useRef(false);
  const resumeInProgressRef = useRef(false);
  const pageInactiveRef = useRef(document.hidden || !document.hasFocus());
  enabledRef.current = enabled;
  loadingRef.current = loading;
  volumeRef.current = volume;

  const stopPlayback = useCallback(() => {
    requestIdRef.current += 1;
    const wasBackgroundPaused = backgroundPausedRef.current;
    backgroundPausedRef.current = false;
    resumeOnForegroundRef.current = false;
    loadingRef.current = false;
    setLoading(false);
    setPlaying(false);
    const audioContext = audioContextRef.current;
    if (!audioContext) return;

    const source = sourceRef.current;
    const gain = gainRef.current;
    if (source && gain) {
      if (wasBackgroundPaused || audioContext.state === 'suspended') {
        try {
          source.stop();
        } catch (stopError) {
          console.error('Could not stop paused ambient audio:', stopError);
        }
        source.disconnect();
        gain.disconnect();
        if (sourceRef.current === source) {
          sourceRef.current = null;
          gainRef.current = null;
        }
        return;
      }
      const endAt = audioContext.currentTime + 0.65;
      gain.gain.cancelScheduledValues(audioContext.currentTime);
      gain.gain.setValueAtTime(gain.gain.value, audioContext.currentTime);
      gain.gain.linearRampToValueAtTime(0, endAt);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (sourceRef.current === source) {
          sourceRef.current = null;
          gainRef.current = null;
          audioContext.suspend().catch((suspendError) => console.error('Could not suspend ambient audio:', suspendError));
        }
      };
      source.stop(endAt);
      return;
    }

    audioContext.suspend().catch((suspendError) => console.error('Could not suspend ambient audio:', suspendError));
  }, []);

  const setEnabled = useCallback(async (nextEnabled) => {
    const value = Boolean(nextEnabled);
    enabledRef.current = value;
    setEnabledState(value);
    setError('');
    if (!value) stopPlayback();
    try {
      if (profile?.id) {
        const { data, error: saveError } = await sb.rpc('set_my_ambient_audio_enabled', { p_enabled: value });
        if (saveError) throw saveError;
        if (data !== value) throw new Error('The saved preference did not match the selected value.');
      } else {
        window.localStorage.setItem(PREFERENCE_KEY, String(value));
      }
    } catch (saveError) {
      console.error('Could not save the ambient audio preference:', saveError);
      setError(profile?.id
        ? 'Your sound preference could not be saved to your account. Check your connection and try again.'
        : 'This browser could not save your sound preference.');
    }
  }, [profile?.id, stopPlayback]);

  const startPlayback = useCallback(async () => {
    if (!available) return;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setError('');
    loadingRef.current = true;
    setLoading(true);

    try {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) throw new Error('This browser does not support ambient audio.');
      let activeContext = audioContextRef.current;
      if (!activeContext || activeContext.state === 'closed') {
        activeContext = new AudioContextConstructor();
        audioContextRef.current = activeContext;
      }
      await activeContext.resume();
      if (requestId !== requestIdRef.current) return;

      let audioBuffer = audioBufferRef.current;
      if (!audioBuffer) {
        const { data, error: invokeError } = await sb.functions.invoke('ambient-loop?v=20s-violin', {
          method: 'GET',
          headers: { Accept: 'application/octet-stream' },
          timeout: 20000,
        });
        if (invokeError) throw invokeError;
        if (!(data instanceof Blob)) throw new Error('The audio service returned an invalid response.');
        audioBuffer = await activeContext.decodeAudioData(await data.arrayBuffer());
        if (requestId !== requestIdRef.current) return;
        audioBufferRef.current = audioBuffer;
      }

      const source = activeContext.createBufferSource();
      const gain = activeContext.createGain();
      source.buffer = audioBuffer;
      source.loop = true;
      backgroundPausedRef.current = false;
      resumeOnForegroundRef.current = false;
      gain.gain.setValueAtTime(0, activeContext.currentTime);
      source.connect(gain);
      gain.connect(activeContext.destination);
      sourceRef.current = source;
      gainRef.current = gain;
      source.start();
      gain.gain.linearRampToValueAtTime(volumeRef.current, activeContext.currentTime + 1.2);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (sourceRef.current === source) {
          sourceRef.current = null;
          gainRef.current = null;
          backgroundPausedRef.current = false;
          resumeOnForegroundRef.current = false;
          setPlaying(false);
        }
      };
      pageInactiveRef.current = document.hidden || !document.hasFocus();
      if (pageInactiveRef.current) {
        backgroundPausedRef.current = true;
        resumeOnForegroundRef.current = enabledRef.current;
        setPlaying(false);
        activeContext.suspend().catch((pauseError) => {
          console.error('Could not pause ambient audio while the page is inactive:', pauseError);
          backgroundPausedRef.current = false;
          resumeOnForegroundRef.current = false;
        });
      } else {
        if (activeContext.state !== 'running') await activeContext.resume();
        if (document.hidden || !document.hasFocus()) {
          pageInactiveRef.current = true;
          backgroundPausedRef.current = true;
          resumeOnForegroundRef.current = enabledRef.current;
          setPlaying(false);
          activeContext.suspend().catch((pauseError) => console.error('Could not pause ambient audio while the page is inactive:', pauseError));
        } else {
          backgroundPausedRef.current = false;
          resumeOnForegroundRef.current = false;
          setPlaying(true);
        }
      }
    } catch (playbackError) {
      if (requestId !== requestIdRef.current) return;
      console.error('Could not start ambient audio:', playbackError);
      setError('Ambient audio is unavailable right now. You can try again.');
    } finally {
      if (requestId === requestIdRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [available]);

  const pauseForInactivity = useCallback(() => {
    pageInactiveRef.current = true;
    const audioContext = audioContextRef.current;
    if (!audioContext || audioContext.state === 'closed') return;
    if (sourceRef.current && !backgroundPausedRef.current) {
      backgroundPausedRef.current = true;
      resumeOnForegroundRef.current = enabledRef.current;
      setPlaying(false);
    }
    audioContext.suspend().catch((pauseError) => {
      console.error('Could not pause ambient audio while the page is inactive:', pauseError);
      if (sourceRef.current) {
        backgroundPausedRef.current = false;
        resumeOnForegroundRef.current = false;
        if (enabledRef.current) setPlaying(true);
      }
      setError('Ambient audio could not pause automatically.');
    });
  }, []);

  const resumeAfterInactivity = useCallback(async () => {
    if (document.hidden || !document.hasFocus()) {
      pageInactiveRef.current = true;
      return;
    }
    pageInactiveRef.current = false;
    if (resumeInProgressRef.current) return;

    const audioContext = audioContextRef.current;
    const source = sourceRef.current;
    const shouldResumeSource = backgroundPausedRef.current
      && resumeOnForegroundRef.current
      && enabledRef.current
      && Boolean(source);
    const shouldResumeLoading = loadingRef.current && Boolean(audioContext);
    if (!shouldResumeSource && !shouldResumeLoading) {
      if (backgroundPausedRef.current && source) {
        try {
          source.stop();
        } catch (stopError) {
          console.error('Could not stop ambient audio after the preference was disabled:', stopError);
        }
        source.disconnect();
        gainRef.current?.disconnect();
        if (sourceRef.current === source) {
          sourceRef.current = null;
          gainRef.current = null;
        }
      }
      backgroundPausedRef.current = false;
      resumeOnForegroundRef.current = false;
      return;
    }
    if (!audioContext || audioContext.state === 'closed') {
      backgroundPausedRef.current = false;
      resumeOnForegroundRef.current = false;
      setError('The paused audio session ended. Turn sound off and on to restart it.');
      return;
    }

    resumeInProgressRef.current = true;
    try {
      await audioContext.resume();
      if (document.hidden || !document.hasFocus()) {
        pageInactiveRef.current = true;
        await audioContext.suspend();
        return;
      }
      if (shouldResumeSource && backgroundPausedRef.current && enabledRef.current && sourceRef.current === source) {
        backgroundPausedRef.current = false;
        resumeOnForegroundRef.current = false;
        setError('');
        setPlaying(true);
      }
    } catch (resumeError) {
      console.error('Could not resume ambient audio after returning to the page:', resumeError);
      setError('Ambient audio could not resume automatically. Tap the sound control to retry.');
    } finally {
      resumeInProgressRef.current = false;
    }
  }, []);

  const togglePlayback = useCallback(async () => {
    if (!available) return;
    if (backgroundPausedRef.current && enabledRef.current && resumeOnForegroundRef.current) {
      await resumeAfterInactivity();
      return;
    }
    if (playing || loading) {
      void setEnabled(false);
      return;
    }
    void setEnabled(true);
    await startPlayback();
  }, [available, loading, playing, resumeAfterInactivity, setEnabled, startPlayback]);

  useEffect(() => {
    if (!available) stopPlayback();
  }, [available, stopPlayback]);

  useEffect(() => {
    const isDashboardRoute = DASHBOARD_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
    if (!PUBLIC_AUDIO_ROUTES.has(pathname) && !isDashboardRoute) stopPlayback();
  }, [pathname, stopPlayback]);

  useEffect(() => {
    if (!authReady) return;
    const accountId = profile?.id || null;
    if (activeAccountIdRef.current && activeAccountIdRef.current !== accountId) stopPlayback();
    activeAccountIdRef.current = accountId;
    if (profile?.id) {
      const accountEnabled = profile.ambient_audio_enabled === true;
      enabledRef.current = accountEnabled;
      setEnabledState(accountEnabled);
      if (!accountEnabled) stopPlayback();
    } else {
      const localEnabled = readPreference();
      enabledRef.current = localEnabled;
      setEnabledState(localEnabled);
    }
  }, [authReady, profile?.ambient_audio_enabled, profile?.id, stopPlayback]);

  useEffect(() => {
    const isDashboardRoute = DASHBOARD_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
    if (!available || !authReady || !profile?.id || profile.ambient_audio_enabled !== true || !enabled || !isDashboardRoute || playing || loading || backgroundPausedRef.current) return;
    void startPlayback();
  }, [available, authReady, enabled, loading, pathname, playing, profile?.ambient_audio_enabled, profile?.id, startPlayback]);

  useEffect(() => {
    const audioContext = audioContextRef.current;
    const gain = gainRef.current;
    if (!audioContext || !gain) return;
    gain.gain.cancelScheduledValues(audioContext.currentTime);
    gain.gain.setTargetAtTime(volume, audioContext.currentTime, 0.18);
  }, [volume]);

  useEffect(() => {
    const syncPreference = (event) => {
      if (event.key !== PREFERENCE_KEY || profile?.id) return;
      const value = event.newValue !== 'false';
      enabledRef.current = value;
      setEnabledState(value);
      if (!value) stopPlayback();
    };
    window.addEventListener('storage', syncPreference);
    return () => window.removeEventListener('storage', syncPreference);
  }, [profile?.id, stopPlayback]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) pauseForInactivity();
      else void resumeAfterInactivity();
    };
    const onPageShow = () => { void resumeAfterInactivity(); };
    const onFocus = () => { void resumeAfterInactivity(); };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', pauseForInactivity);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('blur', pauseForInactivity);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', pauseForInactivity);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('blur', pauseForInactivity);
      window.removeEventListener('focus', onFocus);
    };
  }, [pauseForInactivity, resumeAfterInactivity]);

  useEffect(() => () => {
    requestIdRef.current += 1;
    const source = sourceRef.current;
    if (source) {
      try {
        source.stop();
      } catch (stopError) {
        console.error('Could not stop ambient audio during cleanup:', stopError);
      }
      source.disconnect();
    }
    const audioContext = audioContextRef.current;
    if (audioContext && audioContext.state !== 'closed') {
      audioContext.close().catch((closeError) => console.error('Could not close ambient audio context:', closeError));
    }
  }, []);

  const value = useMemo(() => ({
    available, enabled, playing, loading, error, setEnabled, startPlayback, togglePlayback,
  }), [available, enabled, error, loading, playing, setEnabled, startPlayback, togglePlayback]);

  return <AmbientAudioContext.Provider value={value}>{children}</AmbientAudioContext.Provider>;
}

export function useAmbientAudio() {
  const context = useContext(AmbientAudioContext);
  if (!context) throw new Error('useAmbientAudio must be used within AmbientAudioProvider.');
  return context;
}
