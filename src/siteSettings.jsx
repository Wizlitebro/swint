import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { sb } from './supabase';

export const DEFAULT_THEME_ID = 'warm-gradient';
export const DEFAULT_AMBIENT_AUDIO_VOLUME = 0.07;
export const MAX_AMBIENT_AUDIO_VOLUME = 0.15;
const LEGACY_SITE_FAVICON_URL = 'https://nuukknqtpugtknqyygbp.supabase.co/storage/v1/object/public/site-assets/site-favicon/78e0d086-03da-49c2-bd29-3e9aee2a7e3f.png';
const isLegacySiteFavicon = (url) => {
  try {
    const parsedUrl = new URL(url, 'https://swint-2027.web.app');
    return parsedUrl.origin === new URL(LEGACY_SITE_FAVICON_URL).origin
      && parsedUrl.pathname === new URL(LEGACY_SITE_FAVICON_URL).pathname;
  } catch {
    return false;
  }
};
export const THEMES = [
  { id: 'warm-gradient', name: 'Warm Gradient', heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans', colors: ['#AEB5C0', '#F3E9DC', '#EAC3A0'] },
  { id: 'sky-blue', name: 'Sky Blue', heading: 'Fraunces', body: 'Plus Jakarta Sans', colors: ['#F8FAFC', '#0BA4DB', '#011B33'] },
];

export const DEFAULT_SITE_SETTINGS = {
  theme: DEFAULT_THEME_ID,
  faviconUrl: '/swint-sphere-512.png',
  faviconIcons: {
    apple: '/apple-touch-icon.png',
    pwa192: '/favicon-192.png',
    pwa512: '/favicon-512.png',
  },
  heroTitle: 'Pay your course dues from your phone, and walk away with proof.',
  heroLead: "Swint' connects students to the lecturers and course reps they pay. Every payment is confirmed by the payment provider before you see the word Paid.",
  footerBlurb: "Pay course fees, handouts and dues to your lecturer or course rep, and keep a receipt that proves it.",
  supportEmail: 'builds2027@gmail.com',
  whatsapp: '2348137981597',
  ambientAudioEnabled: false,
  ambientAudioVolume: DEFAULT_AMBIENT_AUDIO_VOLUME,
  socials: { x: '', instagram: '', facebook: '', github: '' },
  banksEnabled: true,
  illustrations: {
    landing: '/images/swint-landing-mascot.webp',
    auth: '/illustrations/sign-in.png',
    registration: '/illustrations/registration.png',
    courseRepInvite: '/illustrations/course-rep-invite.png',
  },
  banks: [
    'Moniepoint', 'GTBank', 'FirstBank', 'Access Bank', 'Zenith Bank', 'UBA',
    'Stanbic IBTC', 'Sterling Bank', 'Fidelity Bank', 'FCMB',
    'Federal Polytechnic Nekede', 'OPay', 'Paystack', 'Kuda',
  ],
};

const ThemeContext = createContext(null);

export function versionedAssetUrl(url, revision) {
  if (!revision) return url;
  const parsed = new URL(url, window.location.origin);
  parsed.searchParams.set('v', revision);
  return parsed.href;
}

function normalizeSettings(value) {
  const savedTheme = value?.theme;
  const savedSettings = { ...value };
  delete savedSettings.dashboardReceiptBackground;
  const rawAmbientVolume = value?.ambientAudioVolume;
  const ambientAudioEnabled = value?.ambientAudioEnabled === true;
  const savedAmbientVolume = typeof rawAmbientVolume === 'number'
    ? rawAmbientVolume
    : typeof rawAmbientVolume === 'string' && rawAmbientVolume.trim()
      ? Number(rawAmbientVolume)
      : NaN;
  const ambientAudioVolume = Number.isFinite(savedAmbientVolume)
    ? Math.max(0, Math.min(MAX_AMBIENT_AUDIO_VOLUME, savedAmbientVolume))
    : DEFAULT_AMBIENT_AUDIO_VOLUME;
  const theme = savedTheme === 'sky-blue' ? 'sky-blue' : DEFAULT_THEME_ID;
  const illustrations = { ...DEFAULT_SITE_SETTINGS.illustrations, ...(value.illustrations || {}) };
  if (illustrations.landing === '/illustrations/landing.png') illustrations.landing = DEFAULT_SITE_SETTINGS.illustrations.landing;
  if (illustrations.landing === '/illustrations/mobile-pay.svg') illustrations.landing = DEFAULT_SITE_SETTINGS.illustrations.landing;
  if (illustrations.auth === '/illustrations/mobile-pay.svg') illustrations.auth = DEFAULT_SITE_SETTINGS.illustrations.auth;
  const savedFaviconUrl = typeof value?.faviconUrl === 'string' && value.faviconUrl.trim()
    ? value.faviconUrl.trim()
    : DEFAULT_SITE_SETTINGS.faviconUrl;
  const faviconUrl = isLegacySiteFavicon(savedFaviconUrl) ? DEFAULT_SITE_SETTINGS.faviconUrl : [
    '/favicon.png',
    '/favicon.svg',
    '/favicon-32.png',
    '/favicon-128.png',
    '/favicon-192.png',
    '/favicon-256.png',
    '/favicon-512.png',
  ].includes(savedFaviconUrl)
    ? DEFAULT_SITE_SETTINGS.faviconUrl
    : savedFaviconUrl;
  if (!/^https?:\/\//i.test(faviconUrl) && (!faviconUrl.startsWith('/') || faviconUrl.startsWith('//'))) {
    throw new Error('The saved site favicon must use an HTTPS URL or a root-relative path.');
  }
  const savedFaviconIcons = value?.faviconIcons && typeof value.faviconIcons === 'object' && !Array.isArray(value.faviconIcons)
    ? value.faviconIcons
    : {};
  const fallbackIcons = faviconUrl === DEFAULT_SITE_SETTINGS.faviconUrl
    ? DEFAULT_SITE_SETTINGS.faviconIcons
    : { apple: faviconUrl, pwa192: faviconUrl, pwa512: faviconUrl };
  const faviconIcons = Object.fromEntries(Object.entries(fallbackIcons).map(([size, fallback]) => {
    const iconUrl = typeof savedFaviconIcons[size] === 'string' && savedFaviconIcons[size].trim()
      ? savedFaviconIcons[size].trim()
      : fallback;
    if (!/^https?:\/\//i.test(iconUrl) && (!iconUrl.startsWith('/') || iconUrl.startsWith('//'))) {
      throw new Error(`The saved ${size} favicon must use an HTTPS URL or a root-relative path.`);
    }
    return [size, isLegacySiteFavicon(iconUrl) ? fallback : iconUrl];
  }));
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...savedSettings,
    theme,
    faviconUrl,
    faviconIcons,
    ambientAudioEnabled,
    ambientAudioVolume,
    socials: { ...DEFAULT_SITE_SETTINGS.socials, ...(value.socials || {}) },
    illustrations,
    banks: Array.isArray(value.banks) ? value.banks : DEFAULT_SITE_SETTINGS.banks,
  };
}

export function SiteSettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => {
    try {
      const cached = localStorage.getItem('swint-site-theme');
      return cached ? normalizeSettings({ ...DEFAULT_SITE_SETTINGS, theme: cached }) : DEFAULT_SITE_SETTINGS;
    } catch {
      return DEFAULT_SITE_SETTINGS;
    }
  });
  const [settingsReady, setSettingsReady] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [faviconRevision, setFaviconRevision] = useState('');

  useEffect(() => {
    let active = true;
    const applyRow = (row) => {
      try {
        const saved = normalizeSettings(row.value);
        setSettings(saved);
        setFaviconRevision(row.updated_at || '');
        try {
          localStorage.setItem('swint-site-theme', saved.theme);
        } catch (themeError) {
          console.error('Could not cache the site theme:', themeError);
        }
        setSettingsError('');
      } catch (error) {
        console.error('Invalid saved site settings:', error);
        setSettingsError(error.message);
      }
      setSettingsReady(true);
    };
    const loadSettings = async () => {
      try {
        const { data, error } = await sb.from('site_settings').select('value,updated_at').eq('key', 'public').single();
        if (!active) return;
        if (error) {
          console.error('Could not load site settings:', error);
          setSettingsError('Site settings could not be loaded. Check your connection and refresh.');
          setSettingsReady(true);
        } else {
          applyRow(data);
        }
      } catch (error) {
        if (!active) return;
        console.error('Could not load site settings:', error);
        setSettingsError('Site settings could not be loaded. Check your connection and refresh.');
        setSettingsReady(true);
      }
    };
    const channel = sb.channel('public-site-settings')
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'site_settings',
        filter: 'key=eq.public',
      }, ({ new: row }) => {
        if (active && row?.value) applyRow(row);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void loadSettings();
        else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
          console.error(`Live site settings updates are unavailable (${status}).`);
        }
      });
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void loadSettings();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    void loadSettings();
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      sb.removeChannel(channel);
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = settings.theme || DEFAULT_THEME_ID;
  }, [settings.theme]);

  useEffect(() => {
    let icons = [...document.querySelectorAll('link[rel~="icon"]')];
    if (!icons.length) {
      const icon = document.createElement('link');
      icon.rel = 'icon';
      document.head.appendChild(icon);
      icons = [icon];
    }
    const url = versionedAssetUrl(settings.faviconUrl || DEFAULT_SITE_SETTINGS.faviconUrl, faviconRevision);
    const pathname = url.split(/[?#]/, 1)[0].toLowerCase();
    const type = pathname.endsWith('.svg')
      ? 'image/svg+xml'
      : pathname.endsWith('.webp') ? 'image/webp' : pathname.endsWith('.jpg') || pathname.endsWith('.jpeg') ? 'image/jpeg' : pathname.endsWith('.ico') ? 'image/x-icon' : 'image/png';
    for (const icon of icons) {
      icon.href = url;
      icon.type = type;
    }
    let appleIcon = document.querySelector('link[rel="apple-touch-icon"]');
    if (!appleIcon) {
      appleIcon = document.createElement('link');
      appleIcon.rel = 'apple-touch-icon';
      appleIcon.sizes = '180x180';
      document.head.appendChild(appleIcon);
    }
    appleIcon.href = versionedAssetUrl(settings.faviconIcons.apple, faviconRevision);

    const manifestUrl = new URL(`${sb.supabaseUrl}/functions/v1/site-manifest`);
    if (faviconRevision) manifestUrl.searchParams.set('v', faviconRevision);
    manifestUrl.searchParams.set('release', '20261224-neutral-nav');
    for (const manifest of document.querySelectorAll('link[rel="manifest"]')) {
      manifest.href = manifestUrl.href;
      manifest.crossOrigin = 'anonymous';
    }
  }, [faviconRevision, settings.faviconIcons.apple, settings.faviconUrl]);

  const saveSettings = async (value) => {
    const next = normalizeSettings(value);
    const { data, error } = await sb.from('site_settings')
      .update({ value: next, updated_at: new Date().toISOString() })
      .eq('key', 'public')
      .select('value,updated_at')
      .single();
    if (error) throw error;
    const saved = normalizeSettings(data.value);
    setSettings(saved);
    setFaviconRevision(data.updated_at || '');
    try {
      localStorage.setItem('swint-site-theme', saved.theme);
    } catch (error) {
      console.error('Could not cache the site theme:', error);
    }
    document.documentElement.dataset.theme = saved.theme || DEFAULT_THEME_ID;
    setSettingsError('');
    return saved;
  };

  return (
    <ThemeContext.Provider value={{ settings, settingsReady, settingsError, faviconRevision, saveSettings }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useSiteSettings() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useSiteSettings must be used inside SiteSettingsProvider.');
  return value;
}
