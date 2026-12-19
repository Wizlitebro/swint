import { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { sb } from '../supabase';

const getGeolocationErrorMessage = (geoError) => {
  if (geoError.code === 1) {
    return "Location permission was denied. Allow location for this site in your browser settings, make sure your device's location services are on, then try again.";
  }
  if (geoError.code === 2) {
    return 'Your device could not determine your location. Turn on location services and try again.';
  }
  if (geoError.code === 3) {
    return 'Getting your location timed out. Check your GPS or network signal and try again.';
  }
  return `Could not access your location${geoError.message ? `: ${geoError.message}` : '.'}`;
};

export default function LocationSharingControl({ profile }) {
  const [sharingProfileId, setSharingProfileId] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [loadedProfileId, setLoadedProfileId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastSentAt = useRef(0);
  const watchId = useRef(null);
  const controlRef = useRef(null);
  const sharing = sharingProfileId === profile?.id;
  const storageKey = `swint-location-sharing:${profile?.id}`;
  const promptStorageKey = `swint-location-prompt-answered:${profile?.id}`;

  useEffect(() => {
    const toggle = () => setSettingsOpen((open) => !open);
    window.addEventListener('swint:toggle-location-sharing', toggle);
    return () => window.removeEventListener('swint:toggle-location-sharing', toggle);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (controlRef.current?.contains(event.target)) return;
      if (event.target.closest?.('[data-location-sharing-trigger]')) return;
      setSettingsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setSettingsOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [settingsOpen]);

  const saveLocation = useCallback(async (position) => {
    const { error: saveError } = await sb.rpc('share_my_platform_location', {
      p_latitude: position.coords.latitude,
      p_longitude: position.coords.longitude,
    });
    if (saveError) {
      setError(`Could not share your location: ${saveError.message}`);
      return false;
    }
    lastSentAt.current = Date.now();
    setError('');
    return true;
  }, []);

  useEffect(() => {
    if (!profile?.id) {
      setSharingProfileId(null);
      setLoadedProfileId(null);
      setPromptOpen(false);
      return;
    }
    try {
      const alreadySharing = localStorage.getItem(storageKey) === 'enabled';
      const hasAnsweredPrompt = sessionStorage.getItem(promptStorageKey) !== null;
      setSharingProfileId(alreadySharing ? profile.id : null);
      setPromptOpen(!alreadySharing && !hasAnsweredPrompt);
      setLoadedProfileId(profile.id);
    } catch (storageError) {
      setSharingProfileId(null);
      setLoadedProfileId(profile.id);
      setPromptOpen(true);
      setError(`Could not read the location-sharing setting: ${storageError.message}`);
    }
  }, [profile?.id, storageKey, promptStorageKey]);

  useEffect(() => {
    if (!sharing || !profile?.id || !navigator.geolocation) return undefined;
    let active = true;
    watchId.current = navigator.geolocation.watchPosition(async (position) => {
      if (!active || Date.now() - lastSentAt.current < 60_000) return;
      await saveLocation(position);
    }, (geoError) => {
      if (!active) return;
      setError(`Location sharing stopped. ${getGeolocationErrorMessage(geoError)}`);
      setSharingProfileId(null);
      setSettingsOpen(true);
      try {
        localStorage.removeItem(storageKey);
      } catch (storageError) {
        setError(`Location sharing stopped, but its preference could not be cleared: ${storageError.message}`);
      }
      sb.rpc('clear_my_platform_location')
        .then(({ error: clearError }) => {
          if (clearError) setError(`Location sharing stopped, but the saved location could not be cleared: ${clearError.message}`);
        })
        .catch((clearError) => setError(`Location sharing stopped, but the saved location could not be cleared: ${clearError.message}`));
    }, { enableHighAccuracy: false, maximumAge: 300_000, timeout: 15_000 });
    return () => {
      active = false;
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    };
  }, [sharing, profile?.id, saveLocation, storageKey]);

  const startSharing = () => {
    try {
      sessionStorage.setItem(promptStorageKey, 'accepted');
    } catch (storageError) {
      setError(`Could not save your location choice: ${storageError.message}`);
    }
    if (!navigator.geolocation) {
      setError('Location sharing is not supported by this browser.');
      return;
    }
    setBusy(true);
    setError('');
    navigator.geolocation.getCurrentPosition(async (position) => {
      const saved = await saveLocation(position);
      if (saved) {
        try {
          localStorage.setItem(storageKey, 'enabled');
          setSharingProfileId(profile.id);
          setSettingsOpen(false);
          setPromptOpen(false);
        } catch (storageError) {
            const { error: clearError } = await sb.rpc('clear_my_platform_location');
            setError(`Could not save your sharing preference${clearError ? ` or clear the shared location: ${clearError.message}` : ''}: ${storageError.message}`);
        }
      }
      setBusy(false);
    }, (geoError) => {
      setError(getGeolocationErrorMessage(geoError));
      setBusy(false);
    }, { enableHighAccuracy: false, maximumAge: 300_000, timeout: 15_000 });
  };

  const dismissPrompt = () => {
    try {
      sessionStorage.setItem(promptStorageKey, 'not-now');
    } catch (storageError) {
      setError(`Could not save your location choice: ${storageError.message}`);
    }
    setPromptOpen(false);
  };

  const stopSharing = async () => {
    setError('');
    try {
      localStorage.removeItem(storageKey);
    } catch (storageError) {
      setError(`Could not save your location preference: ${storageError.message}`);
      return;
    }
    const { error: clearError } = await sb.rpc('clear_my_platform_location');
    if (clearError) {
      setError(`Could not clear the saved location: ${clearError.message}`);
      return;
    }
    setSharingProfileId(null);
    setSettingsOpen(false);
  };

  if (!profile) return null;
  if (loadedProfileId !== profile.id) return null;

  return (
    <>
      {promptOpen && (
        <div className="location-sharing-prompt-backdrop">
          <section className="location-sharing-prompt" role="dialog" aria-modal="true" aria-labelledby="location-sharing-prompt-title" aria-describedby="location-sharing-prompt-description">
            <div className="location-sharing-prompt-icon"><MapPin size={22} aria-hidden="true" /></div>
            <h2 id="location-sharing-prompt-title">Share your approximate location?</h2>
            <p id="location-sharing-prompt-description">If you allow it, Super Admins can see aggregate counts for your approximate area. Your location is rounded to roughly 10 km and sharing is optional; you can stop at any time.</p>
            {error && <p className="location-sharing-prompt-error" role="alert">{error}</p>}
            <div className="location-sharing-prompt-actions">
              <button type="button" className="location-sharing-prompt-accept" onClick={startSharing} disabled={busy}>{busy ? 'Waiting for permission…' : 'Allow location'}</button>
              <button type="button" className="location-sharing-prompt-reject" onClick={dismissPrompt} disabled={busy}>Not now</button>
            </div>
          </section>
        </div>
      )}
      {settingsOpen && (
        <div className="location-sharing-settings-backdrop" onPointerDown={(event) => {
          if (event.target === event.currentTarget) setSettingsOpen(false);
        }}>
        <aside ref={controlRef} className="location-sharing-control" role="dialog" aria-modal="true" aria-label="Location sharing preferences">
          <div className="location-sharing-icon"><MapPin size={17} aria-hidden="true" /></div>
          <div className="location-sharing-copy">
            <b>{sharing ? 'Approximate location sharing is on' : 'Help improve platform analytics'}</b>
            <span>
              {sharing
                ? 'Super Admin sees aggregate counts for your approximate area while you are active. Your latest rounded location is kept while sharing is on and deleted when you stop.'
                : 'Optional: share your approximate area with Super Admin. Browser permission is required. Only the latest location, rounded to roughly 10 km, is stored.'}
            </span>
            {error && <span className="location-sharing-error" role="alert">{error}</span>}
          </div>
          {sharing
            ? <button type="button" className="location-sharing-action" onClick={stopSharing}>Stop</button>
            : <button type="button" className="location-sharing-action" onClick={startSharing} disabled={busy}>{busy ? 'Getting location…' : 'Share location'}</button>}
          <button type="button" className="location-sharing-close" onClick={() => setSettingsOpen(false)} aria-label="Close location sharing panel"><X size={15} aria-hidden="true" /></button>
        </aside>
        </div>
      )}
    </>
  );
}
