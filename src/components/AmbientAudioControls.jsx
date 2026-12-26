import { Volume2, VolumeX } from 'lucide-react';
import { useAmbientAudio } from './AmbientAudioContext.jsx';

export function AmbientAudioToggle({ className = '' }) {
  const { available, playing, loading, error, togglePlayback } = useAmbientAudio();
  if (!available) return null;
  const Icon = playing ? Volume2 : VolumeX;
  const label = loading ? 'Cancel ambient sound loading' : playing ? 'Turn ambient sound off' : 'Play ambient sound';

  return (
    <div className={`ambient-audio-toggle${className ? ` ${className}` : ''}`}>
      <button
        className="ambient-audio-toggle-button"
        type="button"
        aria-label={label}
        aria-pressed={playing}
        aria-busy={loading}
        title={label}
        onClick={() => { void togglePlayback(); }}
      >
        <Icon size={19} aria-hidden="true" />
      </button>
      {loading && <span className="ambient-audio-message" role="status">Loading sound…</span>}
      {error && <span className="ambient-audio-message" role="status">{error}</span>}
    </div>
  );
}

export function AmbientAudioDashboardStatus() {
  const { available, playing, loading, error, togglePlayback } = useAmbientAudio();
  if (!available) return null;
  const Icon = playing ? Volume2 : VolumeX;
  const label = loading ? 'Cancel ambient sound loading' : playing ? 'Turn ambient sound off' : 'Play ambient sound';

  return (
    <div className="ambient-dashboard-status">
      <button
        className="ambient-dashboard-toggle"
        type="button"
        title={error || label}
        aria-label={error || label}
        aria-pressed={playing}
        aria-busy={loading}
        onClick={() => { void togglePlayback(); }}
      >
        <Icon size={17} aria-hidden="true" />
      </button>
    </div>
  );
}

export function AmbientAudioPreference({ className = '' }) {
  const { available, enabled, error, setEnabled, startPlayback } = useAmbientAudio();
  if (!available) return null;
  const Icon = enabled ? Volume2 : VolumeX;
  const togglePreference = () => {
    if (enabled) void setEnabled(false);
    else {
      void setEnabled(true);
      void startPlayback();
    }
  };

  return (
    <section className={`ambient-audio-preference${className ? ` ${className}` : ''}`} aria-labelledby="ambient-audio-preference-title">
      <div>
        <p className="eyebrow">SOUND</p>
        <h2 id="ambient-audio-preference-title">Ambient sound</h2>
        <p>This preference is saved to your account. When enabled, ambient sound continues as you move between dashboard sections and resumes when you return, subject to your browser's autoplay permissions.</p>
      </div>
      <button
        className="ambient-audio-preference-toggle"
        type="button"
        aria-pressed={enabled}
        aria-label={enabled ? 'Turn sound off' : 'Turn sound on'}
        onClick={togglePreference}
      >
        <Icon size={19} aria-hidden="true" />
        <span>{enabled ? 'Sound allowed' : 'Sound off'}</span>
      </button>
      {error && <p className="ambient-audio-preference-error" role="status">{error}</p>}
    </section>
  );
}
