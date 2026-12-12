import { useEffect, useState } from 'react';

export default function Notification({ type = 'success', message, duration = 5000 }) {
  const [visible, setVisible] = useState(!!message);

  useEffect(() => {
    if (!message) { setVisible(false); return; }
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), duration);
    return () => clearTimeout(timer);
  }, [message, duration]);

  if (!visible || !message) return null;

  const isSuccess = type === 'success';
  return (
    <div
      className={`notification-badge notification-${type}`}
      role="status"
      aria-live="polite"
    >
      <span className="notification-dot" aria-hidden="true"></span>
      <span className="notification-text">{message}</span>
    </div>
  );
}