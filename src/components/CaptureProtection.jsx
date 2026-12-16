import { useEffect, useState } from 'react';

export default function CaptureProtection({ children, label = "Swint'", className = '' }) {
  const [obscured, setObscured] = useState(false);

  useEffect(() => {
    const obscure = () => setObscured(true);
    const restore = () => setObscured(document.visibilityState !== 'visible');
    const preventContextMenu = (event) => event.preventDefault();
    window.addEventListener('blur', obscure);
    window.addEventListener('focus', restore);
    document.addEventListener('visibilitychange', restore);
    document.addEventListener('contextmenu', preventContextMenu);
    return () => {
      window.removeEventListener('blur', obscure);
      window.removeEventListener('focus', restore);
      document.removeEventListener('visibilitychange', restore);
      document.removeEventListener('contextmenu', preventContextMenu);
    };
  }, []);

  return (
    <div className={`capture-protected ${className}`}>
      {children}
      <div className="capture-watermark" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => <span key={index}>{label === "Swint'" ? label : `${label} · Swint'`}</span>)}
      </div>
      {obscured && <div className="capture-obscured" aria-hidden="true"><span>Protected Swint' view</span></div>}
    </div>
  );
}
