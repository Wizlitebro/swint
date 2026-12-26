import { Volume2, VolumeX } from 'lucide-react';
import { useSoundEffects } from './SoundEffectsContext.jsx';

export default function SoundEffectsPreference({ className = '' }) {
  const { enabled, setEnabled } = useSoundEffects();
  const Icon = enabled ? Volume2 : VolumeX;

  return (
    <section className={`ambient-audio-preference sound-effects-preference${className ? ` ${className}` : ''}`} aria-labelledby="sound-effects-preference-title">
      <div>
        <p className="eyebrow">SOUND EFFECTS</p>
        <h2 id="sound-effects-preference-title">Button and payment sounds</h2>
        <p>Play a quiet click for buttons and a short ding when a lecturer receives a successful payment. This choice stays on this browser.</p>
      </div>
      <button
        className="ambient-audio-preference-toggle"
        type="button"
        aria-pressed={enabled}
        aria-label={enabled ? 'Turn sound effects off' : 'Turn sound effects on'}
        onClick={() => setEnabled(!enabled)}
      >
        <Icon size={19} aria-hidden="true" />
        <span>{enabled ? 'Effects on' : 'Effects off'}</span>
      </button>
    </section>
  );
}
