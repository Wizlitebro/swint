import { useCallback, useEffect, useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import { Fingerprint, Trash2 } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { useConfirmDialog } from './ConfirmDialog.jsx';
import { requestPasskeyAction } from '../lib/passkeys.js';

function formatCreatedAt(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(date);
}

export default function PasskeyManagement({ required = false }) {
  const { user, profile, refresh } = useAuth();
  const [passkeys, setPasskeys] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [supported, setSupported] = useState(false);
  const { confirm, dialog } = useConfirmDialog();

  useEffect(() => {
    setSupported(Boolean(window.isSecureContext && window.PublicKeyCredential));
  }, []);

  const loadPasskeys = useCallback(async () => {
    if (!user?.emailVerified) {
      setPasskeys([]);
      return;
    }
    try {
      const { passkeys: saved } = await requestPasskeyAction('list', {}, user);
      setPasskeys(saved || []);
    } catch (loadError) {
      console.error('Could not load passkeys:', loadError);
      setError(loadError.message || 'Could not load your passkeys.');
      setPasskeys([]);
    }
  }, [user]);

  useEffect(() => { void loadPasskeys(); }, [loadPasskeys]);

  const addPasskey = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (window.location.origin !== 'https://swint-2027.web.app') {
        throw new Error('Passkey setup is currently available from https://swint-2027.web.app only.');
      }
      if (!supported) throw new Error('This browser or connection does not support secure passkeys.');
      const { options, challengeId } = await requestPasskeyAction('registration-options', {}, user);
      const response = await startRegistration({ optionsJSON: options });
      await requestPasskeyAction('registration-verify', { challengeId, response }, user);
      setMessage(required
        ? 'Passkey added. Your administrator workspace is now available.'
        : 'Passkey added. You can now use it to sign in to Swint.');
      await loadPasskeys();
      await refresh();
    } catch (addError) {
      setError(addError.message || 'Could not add this passkey.');
    } finally {
      setBusy(false);
    }
  };

  const removePasskey = async (passkey) => {
    const confirmed = await confirm({
      title: 'Remove this passkey?',
      message: `This passkey was added on ${formatCreatedAt(passkey.created_at)}. You can no longer use it to sign in after removal.`,
      confirmLabel: 'Remove passkey',
      cancelLabel: 'Keep passkey',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await requestPasskeyAction('remove', { credentialId: passkey.credential_id }, user);
      setPasskeys((current) => current.filter((entry) => entry.credential_id !== passkey.credential_id));
      setMessage('Passkey removed.');
    } catch (removeError) {
      setError(removeError.message || 'Could not remove this passkey.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="portal-account-panel passkey-management" aria-labelledby="passkey-management-title">
      <div className="portal-account-panel-heading">
        <div><p className="institution-admin-eyebrow">PASSKEYS</p><h2 id="passkey-management-title">Passkey sign-in</h2></div>
      </div>
      <p className="portal-account-description">
        {required
          ? 'Register a passkey to unlock administrator access. Use your device PIN or passcode, biometric unlock, or a security key; Swint does not create or store a separate PIN.'
          : 'Add a passkey for easier sign-in with your device PIN or passcode, biometric unlock, or a security key. Google and email/password sign-in remain available.'}
      </p>
      {!required && passkeys?.length === 0 && profile?.passkey_required_after && ['super_admin', 'institution_admin'].includes(profile.role) && (
        <p className="note">A passkey will be required for administrator access by {formatCreatedAt(profile.passkey_required_after)}.</p>
      )}
      {!supported && <p className="note">Passkeys need a supported browser and a secure HTTPS connection.</p>}
      {!user?.emailVerified && <p className="note">Verify your email before adding a passkey.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      <button type="button" className="btn btn-primary btn-sm" onClick={addPasskey} disabled={busy || !supported || !user?.emailVerified}>
        <Fingerprint size={16} aria-hidden="true" />{busy ? 'Updating passkeys...' : 'Add a passkey'}
      </button>
      {passkeys === null ? <p role="status">Loading passkeys...</p> : passkeys.length > 0 ? (
        <ul className="passkey-list">
          {passkeys.map((passkey) => (
            <li key={passkey.credential_id}>
              <span><b>{passkey.device_type === 'multiDevice' ? 'Synced passkey' : 'Device passkey'}</b><small>Added {formatCreatedAt(passkey.created_at)}{passkey.backed_up ? ' · Synced' : ''}</small></span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => removePasskey(passkey)} disabled={busy}>
                <Trash2 size={15} aria-hidden="true" />Remove
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="note">No passkeys are registered for this account yet.</p>}
      {dialog}
    </section>
  );
}
