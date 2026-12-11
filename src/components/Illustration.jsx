import { useSiteSettings } from '../siteSettings.jsx';

export default function Illustration({ caption, scene }) {
  const { settings } = useSiteSettings();
  const image = scene === 'pair'
    ? settings.illustrations.registration
    : scene === 'course-rep-invite'
      ? settings.illustrations.courseRepInvite
      : settings.illustrations.auth;
  return (
    <div className="art">
      <img
        className="art-image"
        src={image}
        alt="Swint' campus illustration."
      />
      {caption && <p>{caption}</p>}
    </div>
  );
}
