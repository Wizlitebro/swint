import { useEffect, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { invokeFunction, sb } from '../supabase';

export default function InstitutionAdminInvites() {
  const [schools, setSchools] = useState([]);
  const [schoolId, setSchoolId] = useState('');
  const [email, setEmail] = useState('');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [admins, setAdmins] = useState([]);
  const [rosterLoading, setRosterLoading] = useState(true);

  useEffect(() => {
    let active = true;
    sb.from('schools').select('id,name,short_name').eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load institutions: ${loadError.message}`);
        else {
          setSchools(data || []);
          if (data?.length) setSchoolId(data[0].id);
        }
      })
      .catch((loadError) => {
        if (active) setError(`Could not load institutions: ${loadError.message}`);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setRosterLoading(true);
    invokeFunction('institution-admin-roster', {})
      .then((result) => setAdmins(result.admins || []))
      .catch((rosterError) => setError(rosterError.message || 'Could not load institution administrators.'))
      .finally(() => setRosterLoading(false));
  }, []);

  const prepareInvitation = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setDraft('');
    setBusy(true);
    try {
      const invitation = await invokeFunction('create-institution-admin-invite', {
        email: email.trim(),
        school_id: schoolId,
      });
      const url = new URL('/accept-institution-admin', window.location.origin);
      url.searchParams.set('token', invitation.token);
      const subject = `Invitation to administer ${invitation.school.short_name} on Swint'`;
      const body = [
        `Hello,`,
        ``,
        `You have been invited to serve as an institution administrator for ${invitation.school.name} on Swint'.`,
        ``,
        `Your dashboard will let you review institution activity, manage the academic directory, and approve lecturer accounts for this institution. Your access is limited to ${invitation.school.name}.`,
        ``,
        `To accept this invitation, create or sign in to a Swint' account using this email address (${invitation.email}), verify the address, then open this link:`,
        url.toString(),
        ``,
        `This single-use invitation expires in seven days.`,
        ``,
        `Regards,`,
        `Swint' Super Admin`,
      ].join('\n');
      const recipient = invitation.email.split('@').map(encodeURIComponent).join('@');
      const mailto = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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
    <section className="panel institution-admin-invites">
      <header className="admin-invite-heading">
        <div>
          <p className="admin-overline">ACCESS MANAGEMENT</p>
          <h2>Invite an institution administrator</h2>
          <p>Give a trusted administrator a dedicated workspace for one institution.</p>
        </div>
        <span className="admin-invite-scope">Institution-scoped access</span>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      <div className="admin-invite-grid">
        <div className="admin-invite-compose">
          {!schools.length && !error ? <p className="admin-invite-loading" role="status">Loading institutions...</p> : schools.length > 0 && (
            <form className="admin-invite-form" onSubmit={prepareInvitation}>
              <label className="field">
                <span>Institution</span>
                <PillSelect className="input" value={schoolId} onChange={(event) => setSchoolId(event.target.value)} required>
                  {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} — {school.name}</option>)}
                </PillSelect>
              </label>
              <label className="field">
                <span>Invitee email</span>
                <input className="input" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />
                <small className="note">For an existing Swint account, use the email already registered. Accepting the invite adds Institution Admin access without creating a duplicate account.</small>
              </label>
              <button className="btn btn-primary" type="submit" disabled={busy || !schoolId || !email.trim()}>
                {busy ? 'Preparing email draft...' : 'Prepare invitation email'}
              </button>
            </form>
          )}
          {draft && <p className="admin-invite-draft-note">Email app did not open? <a href={draft}>Open the invitation draft</a>.</p>}
        </div>
        <aside className="admin-invite-guidance">
          <p className="admin-overline">INVITATION FLOW</p>
          <h3>Clear ownership from day one</h3>
          <ol className="admin-invite-steps">
            <li><span>01</span><div><b>Choose a school</b><p>Each account is linked to one institution.</p></div></li>
            <li><span>02</span><div><b>Prepare the email</b><p>Review and send the invitation from your email app.</p></div></li>
            <li><span>03</span><div><b>Activate access</b><p>The invitee verifies their email before opening their workspace. Existing users keep their other roles.</p></div></li>
          </ol>
          <p className="admin-invite-expiry">Invitations are single-use and expire after seven days.</p>
        </aside>
      </div>
      <section className="institution-admin-roster" aria-labelledby="institution-admin-roster-title">
        <div className="institution-admin-roster-heading">
          <div><p className="admin-overline">CURRENT ADMINISTRATORS</p><h3 id="institution-admin-roster-title">Institution administrators</h3></div>
        </div>
        {rosterLoading ? <p role="status">Loading institution administrators...</p> : admins.length === 0 ? <p className="empty">No Institution Admin roles are assigned yet. Invite an existing account above using its registered email, or invite a new user.</p> : (
          <div className="tablewrap institution-admin-roster-table">
            <table>
              <thead><tr><th>Name</th><th>Email</th><th>Roles</th><th>Institution</th><th>Joined</th><th>Last login</th></tr></thead>
              <tbody>{admins.map((admin) => (
                <tr key={admin.id}>
                  <td><b>{admin.full_name}</b></td>
                  <td>{admin.email}</td>
                  <td>{[...new Set([admin.primary_role, admin.role, ...(Array.isArray(admin.available_roles) ? admin.available_roles : [])].filter(Boolean))].map((role) => role.replaceAll('_', ' ')).join(' · ')}</td>
                  <td>{admin.school?.name || 'Institution unavailable'}{admin.school?.short_name ? ` (${admin.school.short_name})` : ''}</td>
                  <td>{admin.created_at ? new Date(admin.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'Unavailable'}</td>
                  <td>{admin.firebase_last_login_at ? new Date(admin.firebase_last_login_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'Unavailable'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
