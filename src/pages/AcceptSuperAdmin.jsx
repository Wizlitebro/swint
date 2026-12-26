import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { switchableRolesFor, useAuth } from '../auth.jsx';
import { invokeFunction } from '../supabase';
import { Shell } from './Auth.jsx';

export default function AcceptSuperAdmin() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, refresh } = useAuth();
  const token = searchParams.get('token') || '';
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invitationStatus, setInvitationStatus] = useState(token ? null : 'invalid');
  const [acceptedEmail, setAcceptedEmail] = useState('');
  const from = { pathname: location.pathname, search: location.search };

  useEffect(() => {
    if (!token) return;
    invokeFunction('super-admin-invitation-status', { token })
      .then((result) => {
        setInvitationStatus(result.status);
        setAcceptedEmail(result.accepted_email || '');
      })
      .catch(() => setInvitationStatus('invalid'));
  }, [token]);

  useEffect(() => {
    if (invitationStatus !== 'accepted' || !acceptedEmail || !user?.emailVerified
      || user.email?.toLowerCase() !== acceptedEmail.toLowerCase() || !profile?.id
      || profile.email?.toLowerCase() !== acceptedEmail.toLowerCase()
      || !switchableRolesFor(profile).includes('super_admin')) return;
    navigate(switchableRolesFor(profile).length > 1 ? '/role-select' : '/admin', { replace: true });
  }, [acceptedEmail, invitationStatus, navigate, profile?.available_roles, profile?.base_role, profile?.email, profile?.id, profile?.previous_role, profile?.role, user?.email, user?.emailVerified]);

  const accept = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await invokeFunction('accept-super-admin-invite', {
        token,
        full_name: profile?.full_name || fullName.trim(),
      });
      const session = await refresh();
      if (session?.profile?.role !== 'super_admin'
        || !switchableRolesFor(session.profile).includes('super_admin')) {
        throw new Error('The invitation was accepted but Super Admin access could not be loaded. Please sign out and back in.');
      }
      navigate(session.profile.available_roles?.length > 1 ? '/role-select' : '/admin', { replace: true });
    } catch (acceptError) {
      setError(acceptError.message);
    } finally {
      setBusy(false);
    }
  };

  const linkUsed = invitationStatus === 'accepted';
  return (
    <Shell
      title={linkUsed ? 'Invitation already used' : 'Super Admin invitation'}
      sub="Accept a single-use invitation to help administer Swint'."
      caption="Platform-wide access is reserved for trusted administrators."
      scene="course-rep-invite"
    >
      <div className="stack">
        {!token && <p className="error" role="alert">This invitation link is missing its token. Ask a Super Admin to prepare a new invitation.</p>}
        {linkUsed && (
          <p className="note" role="status">
            This link has already been used. Sign in with the account that received the invitation{acceptedEmail ? ` (${acceptedEmail})` : ''}.
          </p>
        )}
        {invitationStatus === 'revoked' && <p className="error" role="alert">This invitation was revoked. Ask a Super Admin for a new invitation.</p>}
        {invitationStatus === 'expired' && <p className="error" role="alert">This invitation has expired. Ask a Super Admin for a new invitation.</p>}
        {invitationStatus === 'invalid' && token && <p className="error" role="alert">This invitation link is invalid. Ask a Super Admin for a new invitation.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {invitationStatus === 'accepted' ? <Link className="btn btn-primary btn-block" to="/login" state={{ from, email: acceptedEmail, invitationUsed: true }}>Sign in</Link>
          : invitationStatus === null ? <p role="status">Checking invitation link...</p>
          : invitationStatus !== 'active' ? null
          : !user ? <>
            <p>Sign up or sign in with the email address that received this invitation. You must verify that email before accepting.</p>
            <Link className="btn btn-primary btn-block" to="/signup" state={{ from }}>Create an account</Link>
            <Link className="btn btn-ghost btn-block" to="/login" state={{ from }}>Sign in</Link>
          </> : !user.emailVerified ? <>
            <p className="error" role="alert">Verify {user.email} before accepting this invitation.</p>
            <Link className="btn btn-primary btn-block" to="/verify-email" state={{ from }}>Verify email</Link>
          </> : acceptedEmail && user.email?.toLowerCase() !== acceptedEmail.toLowerCase() ? (
            <p className="error" role="alert">This invitation was sent to {acceptedEmail}. Sign out and sign in with that verified email address.</p>
          ) : !token ? null : (
            <form className="stack" onSubmit={accept}>
              {profile?.id
                ? <p className="note">Your existing Swint account details and other roles will be retained.</p>
                : <label className="field">
                    <span>Full name</span>
                    <input className="input" placeholder="Enter your full name" autoComplete="name" maxLength={200} value={fullName} onChange={(event) => setFullName(event.target.value)} required />
                  </label>}
              <p className="note">Super Admin access includes platform-wide administrative permissions.</p>
              <button className="btn btn-primary btn-block" type="submit" disabled={busy || (!profile?.id && !fullName.trim())}>
                {busy ? 'Accepting invitation...' : 'Accept invitation'}
              </button>
            </form>
          )}
      </div>
    </Shell>
  );
}
