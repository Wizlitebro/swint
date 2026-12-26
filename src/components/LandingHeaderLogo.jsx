import { memo } from 'react';
import { Link } from 'react-router-dom';

function LandingHeaderLogo() {
  return (
    <Link to="/" className="landing-header-logo" aria-label="Swint' home">
      <video autoPlay loop muted playsInline preload="metadata" width="1408" height="480" aria-hidden="true">
        <source src="/swint-logo-animated-v2.webm" type="video/webm" />
        <source src="/swint-logo-animated.mp4" type="video/mp4" />
      </video>
    </Link>
  );
}

export default memo(LandingHeaderLogo);
