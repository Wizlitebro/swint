import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';

export default function AdminChangeToast() {
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const dismiss = () => {
    if (toastTimer.current) {
      window.clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
    setToast((current) => current ? { ...current, closing: true } : null);
    window.setTimeout(() => setToast(null), 260);
  };

  useEffect(() => {
    const show = (message) => {
      const text = String(message || '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      setToast({ text, closing: false });
      toastTimer.current = window.setTimeout(dismiss, 5000);
    };

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        const nodes = [
          ...mutation.addedNodes,
          ...(mutation.type === 'characterData' ? [mutation.target.parentElement] : []),
        ];
        for (const node of nodes) {
          if (!(node instanceof HTMLElement)) continue;
          const status = node.matches?.('.ok[role="status"]') ? node : node.querySelector?.('.ok[role="status"]');
          if (status) show(status.textContent);
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    const outsideTap = (event) => {
      if (!toast) return;
      if (!event.target.closest?.('.admin-change-toast')) dismiss();
    };
    document.addEventListener('pointerdown', outsideTap);

    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', outsideTap);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, [toast]);

  if (!toast) return null;

  return (
    <aside
      className={`admin-change-toast${toast.closing ? ' is-closing' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="admin-change-toast-icon"><Check size={24} strokeWidth={3} aria-hidden="true" /></span>
      <p>{toast.text}</p>
      <button type="button" onClick={dismiss} aria-label="Dismiss change notification">
        <X size={16} aria-hidden="true" />
      </button>
    </aside>
  );
}
