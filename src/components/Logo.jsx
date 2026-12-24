import { Link } from 'react-router-dom';
import { useSiteSettings, versionedAssetUrl } from '../siteSettings.jsx';

export default function Logo({ light, animated = false, scrolled = false }) {
  const { settings, faviconRevision } = useSiteSettings();
  return (
    <Link
      to="/"
      className={`logo${light ? ' logo-light' : ''}${animated ? ` logo-animated${scrolled ? ' logo-scrolled' : ''}` : ''}`}
      aria-label="Swint' home"
    >
      {animated ? (
        <>
          <span className="logo-wordmark" aria-hidden="true">
            <span className="logo-initial">S</span>
            <span className="logo-tail"><span>w</span><span>i</span><span>n</span><span>t</span></span>
            <span className="logo-apostrophe">'</span>
          </span>
          <img className="logo-favicon" src={versionedAssetUrl(settings.faviconIcons.pwa192, faviconRevision)} alt="" aria-hidden="true" />
        </>
      ) : (
        <>Swint<span>'</span></>
      )}
    </Link>
  );
}
