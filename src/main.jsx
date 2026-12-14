import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { SiteSettingsProvider } from './siteSettings.jsx';
import { initializeDeviceEnvironment } from './deviceEnvironment.js';
import './styles/themes.css';
import './styles.css';

initializeDeviceEnvironment();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Avoid reloading on first install; reload only when an existing worker is replaced.
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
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
  <BrowserRouter><SiteSettingsProvider><AuthProvider><App /></AuthProvider></SiteSettingsProvider></BrowserRouter>
);
