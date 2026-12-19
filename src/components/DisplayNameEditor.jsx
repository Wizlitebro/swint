import { useEffect, useState } from 'react';
import { isPrimaryRole, useAuth } from '../auth.jsx';
import { sb } from '../supabase';

export default function DisplayNameEditor() {
  const { profile, refresh } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.display_name || profile?.full_name || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const canEdit = isPrimaryRole(profile);

  useEffect(() => {
    setDisplayName(profile?.display_name || profile?.full_name || '');
  }, [profile?.display_name, profile?.full_name]);

  const save = async (event) => {
    event.preventDefault();
    const name = displayName.trim();
    setError('');
    setMessage('');
    if (!name || name.length > 200) {
      setError('Enter a display name between 1 and 200 characters.');
      return;
    }

    setSaving(true);
    try {
      const { error: saveError } = await sb.rpc('update_my_display_name', { p_display_name: name });
      if (saveError) throw saveError;
      const session = await refresh();
      if (!session?.profile) {
        setError('Your display name was saved, but your account could not refresh. Reload to see the update.');
        return;
      }
      setMessage('Your display name has been updated.');
    } catch (saveError) {
      setError(`Could not update your display name: ${saveError.message}`);
    } finally {
      setSaving(false);
    }
  };

  if (!canEdit) {
    return (
      <section className="display-name-editor display-name-editor-readonly" aria-labelledby="display-name-editor-title">
        <div>
          <h3 id="display-name-editor-title">Display name</h3>
          <p className="note">Your display name is managed from your primary role dashboard.</p>
        </div>
        <p className="display-name-receipt-note"><b>Current name:</b> {profile?.display_name || profile?.full_name || 'Not set'}</p>
      </section>
    );
  }

  return (
    <section className="display-name-editor" aria-labelledby="display-name-editor-title">
      <div>
        <h3 id="display-name-editor-title">Display name</h3>
        <p className="note">This name appears in your welcome message and account menu. Changing it does not change your receipt name.</p>
        <p className="display-name-receipt-note"><b>Receipt name:</b> {profile?.full_name || 'Not set'} <span>Paystack receipts use the verified payer name when available; other receipts use this name.</span></p>
      </div>
      <form className="display-name-editor-form" onSubmit={save}>
        <label className="field">
          <span>Name shown in Swint'</span>
          <input
            className="auth-input"
            autoComplete="nickname"
            maxLength={200}
            value={displayName}
            onChange={(event) => { setDisplayName(event.target.value); setError(''); setMessage(''); }}
            disabled={saving}
            required
          />
        </label>
        <button className="btn btn-primary" type="submit" disabled={saving || !displayName.trim()}>
          {saving ? 'Saving...' : 'Save display name'}
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
    </section>
  );
}
