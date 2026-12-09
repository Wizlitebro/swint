import { useSiteSettings } from '../siteSettings.jsx';

export default function Illustration({ caption }) {
  const { settings } = useSiteSettings();
  return (
    <div className="art">
      <img
        className="art-image"
        src={settings.illustrations.auth}
        alt="UnDraw illustration of a person paying with a mobile phone."
      />
      {caption && <p>{caption}</p>}
    </div>
  );
}
