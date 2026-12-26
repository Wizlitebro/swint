import { useState } from 'react';
import { invokeFunction } from '../supabase';

export default function SuperAdminInvites() {
  const [email, setEmail] = useState('');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const prepareInvitation = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setDraft('');
    setBusy(true);
    try {
      const invitation = await invokeFunction('create-super-admin-invite', { email: email.trim() });
      const url = new URL('/accept-super-admin', window.location.origin);
      url.searchParams.set('token', invitation.token);
      const body = [
        'Hello,',
        '',
        "You have been invited to help administer Swint' as a Super Admin.",
        '',
        `Sign up or sign in using this email address (${invitation.email}), verify the address, then open this link:`,
        url.toString(),
        '',
        'This single-use invitation expires in seven days. Super Admin access includes platform-wide administrative permissions.',
        '',
        "Regards,",
        "Swint' Super Admin",
      ].join('\n');
      const recipient = invitation.email.split('@').map(encodeURIComponent).join('@');
      const mailto = `mailto:${recipient}?subject=${encodeURIComponent("Invitation to administer Swint'")}&body=${encodeURIComponent(body)}`;
      setDraft(mailto);
      setEmail('');
      setMessage(`The invitation email draft for ${invitation.email} is ready. Swint' has not sent it; review it in your email app and press Send there.`);
      window.location.href = mailto;
    } catch (inviteError) {
      setError(`Could not prepare the invitation: ${inviteError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel institution-admin-invites super-admin-invites">
      <header className="admin-invite-heading">
        <div>
          <p className="admin-overline">ACCESS MANAGEMENT</p>
          <h2>Invite another Super Admin</h2>
          <p>Add a trusted co-administrator so platform operations do not depend on one account.</p>
        </div>
        <span className="admin-invite-scope">Platform-wide access</span>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      <div className="admin-invite-grid">
        <div className="admin-invite-compose">
          <form className="admin-invite-form" onSubmit={prepareInvitation}>
            <label className="field">
              <span>Invitee email</span>
              <input className="input" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />
              <small className="note">For an existing Swint account, use its registered email. Accepting the invitation adds Super Admin access while retaining existing roles.</small>
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy || !email.trim()}>
              {busy ? 'Preparing email draft...' : 'Prepare invitation email'}
            </button>
          </form>
          {draft && <p className="admin-invite-draft-note">Email app did not open? <a href={draft}>Open the invitation draft</a>.</p>}
        </div>
        <aside className="admin-invite-guidance">
          <p className="admin-overline">INVITATION FLOW</p>
          <h3>Shared responsibility, separate accounts</h3>
          <ol className="admin-invite-steps">
            <li><span>01</span><div><b>Choose a trusted email</b><p>Send access only to a person authorized to manage the whole platform.</p></div></li>
            <li><span>02</span><div><b>Review and send</b><p>Swint prepares an email draft; it does not send the email itself.</p></div></li>
            <li><span>03</span><div><b>Verify and accept</b><p>The invitee must verify the matching email before access is granted.</p></div></li>
          </ol>
          <p className="admin-invite-expiry">Invitations are single-use and expire after seven days. Each administrator should use their own account.</p>
        </aside>
      </div>
    </section>
  );
}
