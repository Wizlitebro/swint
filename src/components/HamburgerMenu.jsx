import { useEffect, useId, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';

export default function HamburgerMenu({ children, label = 'Open menu', buttonText, className = '' }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  return (
    <div className={`hamburger-menu ${className}`.trim()}>
      <button
        ref={button}
        className="hamburger-trigger"
        type="button"
        aria-label={open ? `Close ${label.toLowerCase()}` : label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
      >
        {buttonText && <span>{buttonText}</span>}
        {open ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
      </button>
      {open && (
        <div
          id={id}
          className="hamburger-panel"
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest('a, button')) setOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
