export const DEFAULT_THEME_ID = 'academic-prestige';
export const CUSTOM_THEME_ID = 'custom';

export const INSTITUTION_THEMES = [
  { id: 'academic-prestige', name: 'Academic Prestige', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: "Swint' default", colors: ['#F7F6F2', '#132A46', '#E3A845'] },
  { id: 'fedpoly-emerald-gold', name: 'Emerald & Gold', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'Federal Polytechnic Nekede, YabaTech', colors: ['#F6F8F6', '#0B4F32', '#D99B26'] },
  { id: 'unilag-maroon-gold', name: 'Maroon & Gold', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'UNILAG, FUTO, ABU style', colors: ['#FAF8F5', '#70192D', '#D4A017'] },
  { id: 'unn-lion-green', name: 'Lion Green', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'UNN, UniAbuja style', colors: ['#F5F9F6', '#106B3A', '#EAB308'] },
  { id: 'ui-royal-blue', name: 'Royal Blue', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'UI, OAU, UniPort, LASU style', colors: ['#F7F9FC', '#18448E', '#E6A822'] },
  { id: 'uniben-purple-gold', name: 'Purple & Gold', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'UNIBEN, Covenant, Babcock style', colors: ['#F9F7FC', '#581C87', '#D99B26'] },
  { id: 'uniilorin-teal-amber', name: 'Teal & Amber', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'UNILORIN, FUTA style', colors: ['#F6FAFA', '#0F5C62', '#D97706'] },
  { id: 'crimson-heritage', name: 'Crimson Heritage', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'IMSU, ABSU, BUK style', colors: ['#FBF8F8', '#991B1B', '#1E293B'] },
  { id: 'campus-fintech', name: 'Campus Fintech', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'Tech and ICT institutions', colors: ['#F8FAFC', '#0BA4DB', '#011B33'] },
  { id: 'midnight-vault', name: 'Midnight Vault', heading: 'Fraunces', body: 'Plus Jakarta Sans', examples: 'Dark mode', colors: ['#0B1120', '#F59E0B', '#38BDF8'] },
];

const PRESET_IDS = new Set(INSTITUTION_THEMES.map((theme) => theme.id));
const HEX_COLOR = /^#[\da-f]{6}$/i;

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

function hexToChannels(hex: string) {
  return hex.slice(1).match(/.{2}/g)!.map((channel) => Number.parseInt(channel, 16));
}

function relativeLuminance(hex: string) {
  const [red, green, blue] = hexToChannels(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(luminanceA: number, luminanceB: number) {
  const lighter = Math.max(luminanceA, luminanceB);
  const darker = Math.min(luminanceA, luminanceB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function accessibleForeground(backgroundHex: string) {
  if (!isValidHexColor(backgroundHex)) return '#111827';
  const luminance = relativeLuminance(backgroundHex);
  return contrastRatio(luminance, 1) >= contrastRatio(luminance, relativeLuminance('#111827'))
    ? '#FFFFFF'
    : '#111827';
}

export function applyInstitutionTheme(value: string | Record<string, unknown> | null | undefined) {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const config = typeof value === 'string' ? { theme_id: value } : value || {};
  const themeId = String(config.theme_id || config.themeId || DEFAULT_THEME_ID);
  const isCustom = themeId === CUSTOM_THEME_ID;

  if (isCustom) {
    const primaryHex = config.primary_hex ?? config.primaryHex;
    const accentHex = config.accent_hex ?? config.accentHex;
    if (!isValidHexColor(primaryHex) || !isValidHexColor(accentHex)) {
      applyInstitutionTheme(DEFAULT_THEME_ID);
      return;
    }

    root.dataset.theme = DEFAULT_THEME_ID;
    const primary = hexToChannels(primaryHex).join(' ');
    const accent = hexToChannels(accentHex).join(' ');
    const primaryForeground = hexToChannels(accessibleForeground(primaryHex)).join(' ');
    const accentForeground = hexToChannels(accessibleForeground(accentHex)).join(' ');
    root.style.setProperty('--color-primary', primary);
    root.style.setProperty('--color-primary-fg', primaryForeground);
    root.style.setProperty('--color-accent', accent);
    root.style.setProperty('--color-accent-fg', accentForeground);
    return;
  }

  const selectedTheme = PRESET_IDS.has(themeId) ? themeId : DEFAULT_THEME_ID;
  root.dataset.theme = selectedTheme;
  for (const property of ['--color-primary', '--color-primary-fg', '--color-accent', '--color-accent-fg']) {
    root.style.removeProperty(property);
  }
}

export function themeConfig(themeId: string, primaryHex: string, accentHex: string) {
  if (themeId === CUSTOM_THEME_ID) {
    if (!isValidHexColor(primaryHex) || !isValidHexColor(accentHex)) {
      throw new Error('Choose valid primary and accent colors.');
    }
    return { theme_id: CUSTOM_THEME_ID, primary_hex: primaryHex, accent_hex: accentHex };
  }
  if (!PRESET_IDS.has(themeId)) throw new Error('Choose one of the available institution themes.');
  return { theme_id: themeId, primary_hex: null, accent_hex: null };
}
