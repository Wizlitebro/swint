import { useCallback, useEffect, useRef, useState } from 'react';

const PORTAL_NAVIGATION_LOADER_MS = 2000;

export function usePortalNavigation(activeSection, setActiveSection, storageKey) {
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);

  const navigate = useCallback((section) => {
    if (section === activeSection) return;
    setLoading(true);
    setActiveSection(section);
    if (storageKey) sessionStorage.setItem(storageKey, section);
    if (timer.current !== null) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      setLoading(false);
    }, PORTAL_NAVIGATION_LOADER_MS);
  }, [activeSection, setActiveSection, storageKey]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { loading, navigate };
}

export function PortalNavigationLoader({ active, label }) {
  if (!active) return null;
  return (
    <div className="portal-navigation-loading" role="status" aria-live="polite" aria-label={label}>
      <span className="portal-navigation-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
