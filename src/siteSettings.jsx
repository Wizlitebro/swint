import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { sb } from './supabase';

export const DEFAULT_THEME_ID = 'warm-gradient';
export const THEMES = [
  { id: 'warm-gradient', name: 'Warm Gradient', heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans', colors: ['#AEB5C0', '#F3E9DC', '#EAC3A0'] },
  { id: 'sky-blue', name: 'Sky Blue', heading: 'Fraunces', body: 'Plus Jakarta Sans', colors: ['#F8FAFC', '#0BA4DB', '#011B33'] },
];

export const DEFAULT_SITE_SETTINGS = {
  theme: DEFAULT_THEME_ID,
  faviconUrl: '/swint-sphere-512.png',
  heroTitle: 'Pay your course dues from your phone, and walk away with proof.',
  heroLead: "Swint' connects students to the lecturers and course reps they pay. Every payment is confirmed by the payment provider before you see the word Paid.",
  footerBlurb: "Pay course fees, handouts and dues to your lecturer or course rep, and keep a receipt that proves it.",
  supportEmail: 'builds2027@gmail.com',
  whatsapp: '2348137981597',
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

function normalizeSettings(value) {
  const savedTheme = value?.theme;
  const savedSettings = { ...value };
  delete savedSettings.dashboardReceiptBackground;
  const theme = savedTheme === 'sky-blue' ? 'sky-blue' : DEFAULT_THEME_ID;
  const illustrations = { ...DEFAULT_SITE_SETTINGS.illustrations, ...(value.illustrations || {}) };
  if (illustrations.landing === '/illustrations/landing.png') illustrations.landing = DEFAULT_SITE_SETTINGS.illustrations.landing;
  if (illustrations.landing === '/illustrations/mobile-pay.svg') illustrations.landing = DEFAULT_SITE_SETTINGS.illustrations.landing;
  if (illustrations.auth === '/illustrations/mobile-pay.svg') illustrations.auth = DEFAULT_SITE_SETTINGS.illustrations.auth;
  const savedFaviconUrl = typeof value?.faviconUrl === 'string' && value.faviconUrl.trim()
    ? value.faviconUrl.trim()
    : DEFAULT_SITE_SETTINGS.faviconUrl;
  const faviconUrl = [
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
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...savedSettings,
    theme,
    faviconUrl,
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

  useEffect(() => {
    let active = true;
    sb.from('site_settings').select('value').eq('key', 'public').single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error('Could not load site settings:', error);
          setSettingsError('Site settings could not be loaded. Apply migration 009 and refresh.');
        } else {
          try {
            const saved = normalizeSettings(data.value);
            setSettings(saved);
            try {
              localStorage.setItem('swint-site-theme', saved.theme);
            } catch (themeError) {
              console.error('Could not cache the site theme:', themeError);
            }
            setSettingsError('');
          } catch (e) {
            console.error('Invalid saved site settings:', e);
            setSettingsError(e.message);
          }
        }
        setSettingsReady(true);
      })
      .catch((error) => {
        if (!active) return;
        console.error('Could not load site settings:', error);
        setSettingsError('Site settings could not be loaded. Check your connection and refresh.');
        setSettingsReady(true);
      });
    return () => { active = false; };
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
    const url = settings.faviconUrl || DEFAULT_SITE_SETTINGS.faviconUrl;
    const pathname = url.split(/[?#]/, 1)[0].toLowerCase();
    const type = pathname.endsWith('.svg')
      ? 'image/svg+xml'
      : pathname.endsWith('.webp') ? 'image/webp' : pathname.endsWith('.jpg') || pathname.endsWith('.jpeg') ? 'image/jpeg' : pathname.endsWith('.ico') ? 'image/x-icon' : 'image/png';
    for (const icon of icons) {
      icon.href = url;
      icon.type = type;
    }
  }, [settings.faviconUrl]);

  const saveSettings = async (value) => {
    const next = normalizeSettings(value);
    const { data, error } = await sb.from('site_settings')
      .update({ value: next, updated_at: new Date().toISOString() })
      .eq('key', 'public')
      .select('value')
      .single();
    if (error) throw error;
    const saved = normalizeSettings(data.value);
    setSettings(saved);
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
    <ThemeContext.Provider value={{ settings, settingsReady, settingsError, saveSettings }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useSiteSettings() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useSiteSettings must be used inside SiteSettingsProvider.');
  return value;
}
