import { MapPin } from 'lucide-react';

export default function LocationSharingMenuItem({ className }) {
  return (
    <button
      type="button"
      className={className}
      data-location-sharing-trigger
      onClick={() => window.dispatchEvent(new Event('swint:toggle-location-sharing'))}
    >
      <MapPin size={18} aria-hidden="true" />
      <span>Share location</span>
    </button>
  );
}
