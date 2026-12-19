import { Link } from 'react-router-dom';
import { hasMultipleRoles, useAuth } from '../auth.jsx';
import PortalAccountDetails from '../components/PortalAccountDetails.jsx';
import { Shell } from './Auth.jsx';

export default function NonAcademicAccount() {
  const { profile, user } = useAuth();

  return (
    <Shell
      title="Your personal account"
      sub="Your Swint' account is ready."
      caption="Your campus, your account."
      scene="pair"
    >
      <div className="stack">
        <PortalAccountDetails profile={profile} user={user} roleLabel="Non-academic staff" />
        <p className="note">This account does not require academic details. If you are appointed as an Institution Admin, accept the invitation sent to your account email to open that workspace.</p>
        {hasMultipleRoles(profile) && <Link className="btn btn-primary" to="/role-select">Switch role</Link>}
      </div>
    </Shell>
  );
}
