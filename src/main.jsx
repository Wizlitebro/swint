import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { SiteSettingsProvider } from './siteSettings.jsx';
import { AmbientAudioProvider } from './components/AmbientAudioContext.jsx';
import { SoundEffectsProvider } from './components/SoundEffectsContext.jsx';
import { initializeDeviceEnvironment } from './deviceEnvironment.js';
import './styles.css';

initializeDeviceEnvironment();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let reloadOnControllerChange = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloadOnControllerChange || refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (!installingWorker || !registration.active) return;

          installingWorker.addEventListener('statechange', () => {
            if (installingWorker.state === 'installed') {
              reloadOnControllerChange = true;
            }
          });
        });

        const checkForUpdates = () => {
          if (!navigator.onLine) return;
          registration.update().catch((error) => {
            console.error('Could not check for an app update:', error);
          });
        };

        window.setInterval(checkForUpdates, 60_000);
        window.addEventListener('online', checkForUpdates);
        window.addEventListener('focus', checkForUpdates);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkForUpdates();
        });
        checkForUpdates();
      })
      .catch((error) => console.error('Could not register the offline app worker:', error));
  });
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter><SiteSettingsProvider><AuthProvider><AmbientAudioProvider><SoundEffectsProvider><App /></SoundEffectsProvider></AmbientAudioProvider></AuthProvider></SiteSettingsProvider></BrowserRouter>
);
