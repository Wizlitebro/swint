import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { switchableRolesFor, useAuth } from '../auth';
import { homeFor } from '../auth';
import { Shell } from './Auth';

const ROLE_LABELS = {
  student: 'Student',
  lecturer: 'Lecturer',
  institution_admin: 'Institution Admin',
  general_course_rep: 'General Course Rep',
  non_academic_staff: 'Non-academic Staff',
  super_admin: 'Super Admin',
};

export default function RoleSelect() {
  const { profile, switchRole } = useAuth();
  const navigate = useNavigate();
  const [switchingTo, setSwitchingTo] = useState('');
  const [error, setError] = useState('');
  const currentRole = profile?.role;
  const roles = switchableRolesFor(profile);

  if (!profile) return <Navigate to="/login" replace />;
  if (roles.length < 2) return <Navigate to={homeFor(currentRole)} replace />;

  const choose = async (role) => {
    setSwitchingTo(role);
    setError('');
    try {
      await switchRole(role);
      navigate(homeFor(role), { replace: true });
    } catch (switchError) {
      setError(`Could not switch roles: ${switchError.message}`);
      setSwitchingTo('');
    }
  };

  return (
    <Shell title="Choose your workspace" sub="Your account has more than one Swint role." caption="Choose the role you want to use now." scene="pair" centered bottomArt="/illustrations/switch-role-bottom.png" showTermsLink={false}>
      <div className={`choice role-select-choice${roles.length % 2 ? ' onboarding-role-choice' : ''}`} role="group" aria-label="Choose workspace">
        {roles.map((role) => (
          <button type="button" aria-pressed={role === currentRole} key={role} className={`btn ${role === currentRole ? 'btn-primary' : 'btn-ghost'}`} disabled={Boolean(switchingTo)} onClick={() => choose(role)}>
            {switchingTo === role ? 'Switching...' : ROLE_LABELS[role] || role}
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </Shell>
  );
}
