import { createContext, useContext, useEffect, useState } from 'react';
import { sb } from './supabase';
import { DEFAULT_THEME_ID, INSTITUTION_THEMES } from './lib/themes.ts';

export const THEMES = INSTITUTION_THEMES;

export const DEFAULT_SITE_SETTINGS = {
  theme: DEFAULT_THEME_ID,
  faviconUrl: '/favicon.svg',
  heroTitle: 'Pay your course dues from your phone, and walk away with proof.',
  heroLead: "Swint' connects students to the lecturers and course reps they pay. Every payment is confirmed by the payment provider before you see the word Paid.",
  footerBlurb: "Pay course fees, handouts and dues to your lecturer or course rep, and keep a receipt that proves it.",
  supportEmail: 'builds2027@gmail.com',
  whatsapp: '2348137981597',
  socials: { x: '', instagram: '', facebook: '', github: '' },
  banksEnabled: true,
  dashboardReceiptBackground: true,
  illustrations: {
    landing: '/illustrations/landing.png',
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
  const legacyThemes = {
    'classic-plum': DEFAULT_THEME_ID,
    'modern-plum': DEFAULT_THEME_ID,
    'ocean-blue': 'ui-royal-blue',
    'sage-gold': 'fedpoly-emerald-gold',
    'sunset-coral': 'crimson-heritage',
    'night-violet': 'uniben-purple-gold',
    monochrome: DEFAULT_THEME_ID,
  };
  const theme = legacyThemes[value?.theme] || value?.theme || DEFAULT_THEME_ID;
  if (!THEMES.some((availableTheme) => availableTheme.id === theme)) {
    throw new Error('The saved site theme is not one of the available themes.');
  }
  const illustrations = { ...DEFAULT_SITE_SETTINGS.illustrations, ...(value.illustrations || {}) };
  if (illustrations.landing === '/illustrations/mobile-pay.svg') illustrations.landing = DEFAULT_SITE_SETTINGS.illustrations.landing;
  if (illustrations.auth === '/illustrations/mobile-pay.svg') illustrations.auth = DEFAULT_SITE_SETTINGS.illustrations.auth;
  const faviconUrl = typeof value?.faviconUrl === 'string' && value.faviconUrl.trim()
    ? value.faviconUrl.trim()
    : DEFAULT_SITE_SETTINGS.faviconUrl;
  if (!/^https?:\/\//i.test(faviconUrl) && (!faviconUrl.startsWith('/') || faviconUrl.startsWith('//'))) {
    throw new Error('The saved site favicon must use an HTTPS URL or a root-relative path.');
  }
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...value,
    theme,
    faviconUrl,
    socials: { ...DEFAULT_SITE_SETTINGS.socials, ...(value.socials || {}) },
    illustrations,
    banks: Array.isArray(value.banks) ? value.banks : DEFAULT_SITE_SETTINGS.banks,
    dashboardReceiptBackground: value?.dashboardReceiptBackground !== false,
  };
}

export function SiteSettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS);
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
            setSettings(normalizeSettings(data.value));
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

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme || DEFAULT_THEME_ID;
  }, [settings.theme]);

  useEffect(() => {
    let icon = document.querySelector('link[rel="icon"]');
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      document.head.appendChild(icon);
    }
    const url = settings.faviconUrl || DEFAULT_SITE_SETTINGS.faviconUrl;
    const pathname = url.split(/[?#]/, 1)[0].toLowerCase();
    icon.href = url;
    icon.type = pathname.endsWith('.svg')
      ? 'image/svg+xml'
      : pathname.endsWith('.webp') ? 'image/webp' : pathname.endsWith('.jpg') || pathname.endsWith('.jpeg') ? 'image/jpeg' : 'image/png';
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
