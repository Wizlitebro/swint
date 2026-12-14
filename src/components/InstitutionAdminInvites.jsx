import { useEffect, useState } from 'react';
import { invokeFunction, sb } from '../supabase';

export default function InstitutionAdminInvites() {
  const [schools, setSchools] = useState([]);
  const [schoolId, setSchoolId] = useState('');
  const [email, setEmail] = useState('');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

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
      const subject = `Invitation to administer ${invitation.school.short_name} on Swint`;
      const body = [
        `Hello,`,
        ``,
        `You have been invited to serve as an institution administrator for ${invitation.school.name} on Swint.`,
        ``,
        `Your dashboard will let you review institution activity, manage the academic directory, and approve lecturer accounts for this institution. Your access is limited to ${invitation.school.name}.`,
        ``,
        `To accept this invitation, create or sign in to a Swint account using this email address (${invitation.email}), verify the address, then open this link:`,
        url.toString(),
        ``,
        `This single-use invitation expires in seven days.`,
        ``,
        `Regards,`,
        `Swint Super Admin`,
      ].join('\n');
      const recipient = invitation.email.split('@').map(encodeURIComponent).join('@');
      const mailto = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setDraft(mailto);
      setEmail('');
      setMessage(`The invitation email draft for ${invitation.email} is ready. Swint has not sent it; review it in your email app and press Send there.`);
      window.location.href = mailto;
    } catch (inviteError) {
      setError(`Could not prepare the invitation: ${inviteError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel institution-admin-invites">
      <h2>Institution administrators</h2>
      <p className="note">Invite a dedicated admin account to oversee one institution. The person can review reports, manage its academic directory, and approve its lecturers.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {!schools.length && !error ? <p role="status">Loading institutions...</p> : (
        <form className="stack" onSubmit={prepareInvitation}>
          <label className="field">
            <span>Institution</span>
            <select className="input" value={schoolId} onChange={(event) => setSchoolId(event.target.value)} required>
              {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} — {school.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Invitee email</span>
            <input className="input" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy || !schoolId || !email.trim()}>
            {busy ? 'Preparing email draft...' : 'Prepare invitation email'}
          </button>
        </form>
      )}
      {draft && <p className="note">Email app did not open? <a href={draft}>Open the invitation draft</a>.</p>}
    </section>
  );
}
