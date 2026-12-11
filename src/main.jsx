import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { SiteSettingsProvider } from './siteSettings.jsx';
import './styles/themes.css';
import './styles.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .catch((error) => console.error('Could not register the offline app worker:', error));
  });
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter><SiteSettingsProvider><AuthProvider><App /></AuthProvider></SiteSettingsProvider></BrowserRouter>
);
