import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { switchableRolesFor, useAuth } from '../auth.jsx';
import { invokeFunction } from '../supabase';
import { Shell } from './Auth.jsx';

export default function AcceptInstitutionAdmin() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, refresh } = useAuth();
  const token = searchParams.get('token') || '';
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [school, setSchool] = useState(null);
  const [acceptedEmail, setAcceptedEmail] = useState('');
  const [invitationStatus, setInvitationStatus] = useState(token ? null : 'invalid');
  const from = { pathname: location.pathname, search: location.search };

  useEffect(() => {
    if (!token) return;
    invokeFunction('institution-admin-invitation-status', { token })
      .then((result) => {
        setInvitationStatus(result.status);
        setAcceptedEmail(result.accepted_email || '');
      })
      .catch(() => setInvitationStatus('invalid'));
  }, [token]);

  useEffect(() => {
    if (invitationStatus !== 'accepted' || !acceptedEmail || !user?.emailVerified
      || user.email?.toLowerCase() !== acceptedEmail.toLowerCase() || !profile?.id
      || profile.email?.toLowerCase() !== acceptedEmail.toLowerCase()) return;
    const destination = switchableRolesFor(profile).length > 1
      ? '/role-select'
      : '/dashboard';
    navigate(destination, { replace: true });
  }, [acceptedEmail, invitationStatus, navigate, profile?.available_roles, profile?.base_role, profile?.email, profile?.id, profile?.previous_role, profile?.role, user?.email, user?.emailVerified]);

  const accept = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await invokeFunction('accept-institution-admin-invite', {
        token,
        full_name: profile?.full_name || fullName.trim(),
      });
      const session = await refresh();
      if (session?.profile?.role !== 'institution_admin') {
        throw new Error('The invitation was accepted but the administrator profile could not be loaded. Please sign out and back in.');
      }
      setSchool(result.school);
      navigate('/institution-admin', { replace: true });
    } catch (acceptError) {
      setError(acceptError.message);
    } finally {
      setBusy(false);
    }
  };

  const linkUsed = invitationStatus === 'accepted';
  const title = school ? 'Invitation accepted' : linkUsed ? 'Link used' : 'Institution administrator invitation';
  return (
    <Shell
      title={title}
      sub={school ? `You now administer ${school.name} on Swint'.` : linkUsed ? 'This invitation has already been accepted.' : "Accept a single-use invitation to manage one institution on Swint'."}
      caption="One institution, one clear view of its academic activity."
      scene="course-rep-invite"
    >
      <div className="stack">
        {!token && <p className="error" role="alert">This invitation link is missing its token. Ask the Super Admin to prepare a new invitation.</p>}
        {linkUsed && (
          <p className="note" role="status">
            This link is used. Sign in with the account that received the invitation{acceptedEmail ? ` (${acceptedEmail})` : ''}. Do not create another account.
          </p>
        )}
        {invitationStatus === 'revoked' && <p className="error" role="alert">This invitation was revoked. Ask the Super Admin for a new invitation.</p>}
        {invitationStatus === 'expired' && <p className="error" role="alert">This invitation has expired. Ask the Super Admin for a new invitation.</p>}
        {invitationStatus === 'invalid' && token && <p className="error" role="alert">This invitation link is invalid. Ask the Super Admin for a new invitation.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {school ? <Link className="btn btn-primary btn-block" to="/institution-admin">Open your dashboard</Link>
          : invitationStatus === 'accepted' ? <Link className="btn btn-primary btn-block" to="/login" state={{ from, email: acceptedEmail, invitationUsed: true }}>Sign in</Link>
          : invitationStatus === null ? <p role="status">Checking invitation link...</p>
          : invitationStatus && invitationStatus !== 'active' ? null
          : !user ? <>
            <p>Sign up or sign in with the email address that received this invitation. You must verify that email before accepting.</p>
            <Link className="btn btn-primary btn-block" to="/signup" state={{ from }}>Create an account</Link>
            <Link className="btn btn-ghost btn-block" to="/login" state={{ from }}>Sign in</Link>
          </> : !user.emailVerified ? <>
            <p className="error" role="alert">Verify {user.email} before accepting this invitation.</p>
            <Link className="btn btn-primary btn-block" to="/verify-email" state={{ from }}>Verify email</Link>
          </> : !token ? null : (
            <form className="stack" onSubmit={accept}>
              {profile?.id
                ? <p className="note">Your existing receipt name ({profile.full_name}) will stay unchanged. You can edit your Swint' display name from My Account.</p>
                : <label className="field">
                    <span>Full name</span>
                    <input className="input" placeholder="Enter your full name" autoComplete="name" maxLength={200} value={fullName} onChange={(event) => setFullName(event.target.value)} required />
                  </label>}
              <p className="note">This account will have institution-admin access only to the institution named in the invitation.</p>
              <button className="btn btn-primary btn-block" type="submit" disabled={busy || (!profile?.id && !fullName.trim())}>
                {busy ? 'Accepting invitation...' : 'Accept invitation'}
              </button>
            </form>
          )}
      </div>
    </Shell>
  );
}
