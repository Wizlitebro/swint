import { accessibleForeground, CUSTOM_THEME_ID, INSTITUTION_THEMES, isValidHexColor } from '../lib/themes.ts';

export default function InstitutionThemePicker({ value, onChange }) {
  const themeId = value.themeId || 'academic-prestige';
  const custom = themeId === CUSTOM_THEME_ID;
  const primaryHex = value.primaryHex || '#132A46';
  const accentHex = value.accentHex || '#E3A845';
  const selected = INSTITUTION_THEMES.find((theme) => theme.id === themeId) || INSTITUTION_THEMES[0];
  const primary = custom ? primaryHex : selected.colors[1];
  const accent = custom ? accentHex : selected.colors[2];
  const primaryForeground = custom ? accessibleForeground(primary) : '#FFFFFF';

  const chooseTheme = (nextThemeId) => onChange({
    ...value,
    themeId: nextThemeId,
    primaryHex,
    accentHex,
  });

  return (
    <div className="institution-theme-picker">
      <div className="theme-preset-grid" role="group" aria-label="Institution theme presets">
        {INSTITUTION_THEMES.map((theme) => (
          <button
            className="theme-preset"
            type="button"
            key={theme.id}
            aria-pressed={theme.id === themeId}
            onClick={() => chooseTheme(theme.id)}
          >
            <span className="theme-preset-swatches" aria-hidden="true">
              <i style={{ backgroundColor: theme.colors[1] }} />
              <i style={{ backgroundColor: theme.colors[2] }} />
            </span>
            <b>{theme.name}</b>
            <small>{theme.examples}</small>
          </button>
        ))}
        <button
          className="theme-preset"
          type="button"
          aria-pressed={custom}
          onClick={() => chooseTheme(CUSTOM_THEME_ID)}
        >
          <span className="theme-preset-swatches" aria-hidden="true">
            <i style={{ backgroundColor: primaryHex }} />
            <i style={{ backgroundColor: accentHex }} />
          </span>
          <b>Custom School Colors</b>
          <small>Enter your institution's brand colors</small>
        </button>
      </div>

      {custom && (
        <div className="theme-color-fields">
          <label className="field">
            <span>Primary Brand Color</span>
            <input
              className="input theme-color-input"
              type="color"
              value={primaryHex}
              onChange={(event) => onChange({ ...value, themeId, primaryHex: event.target.value })}
              aria-label="Primary Brand Color"
            />
          </label>
          <label className="field">
            <span>Secondary / Accent Color</span>
            <input
              className="input theme-color-input"
              type="color"
              value={accentHex}
              onChange={(event) => onChange({ ...value, themeId, accentHex: event.target.value })}
              aria-label="Secondary or accent color"
            />
          </label>
        </div>
      )}

      <div
        className="theme-live-preview"
        style={{
          '--preview-primary': primary,
          '--preview-primary-fg': primaryForeground,
          '--preview-accent': accent,
        }}
      >
        <div className="theme-preview-card">
          <div>
            <small>CSC 301 · Course payment</small>
            <strong>Laboratory manual</strong>
            <span>Payee: Department lecturer</span>
          </div>
          <b className="theme-preview-paid">Paid</b>
          <button type="button" className="theme-preview-button">Pay ₦5,000</button>
        </div>
        <p className="note">
          Live student preview · {custom && (!isValidHexColor(primaryHex) || !isValidHexColor(accentHex)) ? 'Choose valid brand colors.' : (selected?.name || 'Custom School Colors')}
        </p>
      </div>
    </div>
  );
}
