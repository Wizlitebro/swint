import { useEffect, useState } from 'react';
import { deleteToken, getToken } from 'firebase/messaging';
import { messagingReady } from '../firebase';
import { sb } from '../supabase';
import { useAuth } from '../auth';

export default function NotificationSettings() {
  const { profile } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [remindersBusy, setRemindersBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [remindersError, setRemindersError] = useState('');
  const [remindersMessage, setRemindersMessage] = useState('');
  const hasStudentRole = profile?.role === 'student'
    || profile?.primary_role === 'student'
    || profile?.available_roles?.includes('student');

  useEffect(() => {
    if (!profile?.id) return;
    let active = true;
    Promise.all([
      sb.rpc('get_push_subscription_status'),
      'serviceWorker' in navigator ? navigator.serviceWorker.getRegistration('/').then((registration) => registration?.pushManager.getSubscription()) : Promise.resolve(null),
      sb.rpc('get_payment_reminders_enabled'),
    ]).then(([subscriptionResult, browserSubscription, remindersResult]) => {
      if (!active) return;
      if (subscriptionResult.error) {
        setError(`Could not check notification status: ${subscriptionResult.error.message}`);
      } else {
        setEnabled(Boolean(subscriptionResult.data && browserSubscription));
      }
      if (remindersResult.error) {
        setRemindersError(`Could not check reminder preference: ${remindersResult.error.message}`);
      } else {
        setRemindersEnabled(Boolean(remindersResult.data));
      }
    }).catch((statusError) => {
      if (active) setError(statusError.message || 'Could not check notification status.');
    });
    return () => { active = false; };
  }, [profile?.id]);

  const enable = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      if (window.isSecureContext === false) throw new Error('Open Swint over HTTPS before enabling notifications.');
      if (!('Notification' in window) || !('serviceWorker' in navigator)) throw new Error('Web notifications are not supported by this browser.');
      if (Notification.permission === 'denied') {
        throw new Error('Notifications are blocked in your browser. Allow notifications for swint-2027.web.app in the browser site settings, then try again.');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Notification permission was not granted.');
      const messaging = await messagingReady;
      if (!messaging) throw new Error('Firebase Messaging is not supported by this browser.');
      let registration = await navigator.serviceWorker.getRegistration('/');
      if (!registration) {
        registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      } else if (!registration.active) {
        registration = await navigator.serviceWorker.ready;
      }
      const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
      if (!vapidKey) throw new Error('The Firebase Web Push key is not configured.');
      const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
      if (!token) throw new Error('Could not create a notification subscription.');
      const { error: saveError } = await sb.rpc('set_push_subscription', {
        p_token: token,
        p_enabled: true,
        p_platform: navigator.userAgentData?.platform || navigator.platform || 'web',
        p_user_agent: navigator.userAgent,
      });
      if (saveError) throw saveError;
      setEnabled(true);
      setMessage('Notifications enabled for this device.');
    } catch (enableError) {
      setError(enableError.message || 'Could not enable notifications.');
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const messaging = await messagingReady;
      if (messaging) await deleteToken(messaging);
      const { error: disableError } = await sb.rpc('clear_push_subscriptions');
      if (disableError) throw disableError;
      setEnabled(false);
      setMessage('Notifications disabled for this account.');
    } catch (disableError) {
      setError(disableError.message || 'Could not disable notifications.');
    } finally {
      setBusy(false);
    }
  };

  const setPaymentReminders = async (nextEnabled) => {
    setRemindersBusy(true);
    setRemindersError('');
    setRemindersMessage('');
    try {
      const { error: preferenceError } = await sb.rpc('set_payment_reminders_enabled', {
        p_enabled: nextEnabled,
      });
      if (preferenceError) throw preferenceError;
      setRemindersEnabled(nextEnabled);
      setRemindersMessage(nextEnabled
        ? 'Payment reminders enabled. You will be reminded 3 days and 1 day before an item is due.'
        : 'Payment reminders disabled.');
    } catch (preferenceError) {
      setRemindersError(`Could not update payment reminders: ${preferenceError.message}`);
    } finally {
      setRemindersBusy(false);
    }
  };

  return (
    <section className="portal-account-panel notification-settings" aria-labelledby="notification-settings-title">
      <div className="portal-account-panel-heading">
        <div><p className="institution-admin-eyebrow">NOTIFICATIONS</p><h2 id="notification-settings-title">Device notifications</h2></div>
      </div>
      <p className="notification-settings-copy">{enabled ? 'Swint notifications are enabled on this device.' : 'Receive Swint announcements and account updates on this device.'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={enabled ? disable : enable} disabled={busy}>
        {busy ? 'Please wait…' : enabled ? 'Disable notifications' : 'Enable notifications'}
      </button>
      {hasStudentRole && (
        <div className="notification-reminders">
          <label className="notification-reminder-toggle">
            <input
              type="checkbox"
              checked={remindersEnabled}
              disabled={remindersBusy}
              onChange={(event) => setPaymentReminders(event.target.checked)}
            />
            <span><b>Payment due reminders</b><small>Opt in to push reminders 3 days and 1 day before open items are due.</small></span>
          </label>
          {remindersEnabled && !enabled && <p className="note">Enable device notifications on this browser to receive reminders here.</p>}
          {remindersError && <p className="error" role="alert">{remindersError}</p>}
          {remindersMessage && <p className="ok" role="status">{remindersMessage}</p>}
        </div>
      )}
    </section>
  );
}
