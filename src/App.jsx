import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { hasMultipleRoles, RequireAuth, useAuth, homeFor } from './auth.jsx';
import LocationSharingControl from './components/LocationSharingControl.jsx';
import PrismCursor from './components/PrismCursor.jsx';
import PwaInstallAnalytics from './components/PwaInstallAnalytics.jsx';
import AdminChangeToast from './components/AdminChangeToast.jsx';
import Landing from './pages/Landing.jsx';
import Onboarding from './pages/Onboarding.jsx';
import { Student, Lecturer } from './pages/Dashboards.jsx';
import Legal from './pages/Legal.jsx';
import Admin from './pages/Admin.jsx';
import PayReturn from './pages/PayReturn.jsx';
import Receipt from './pages/Receipt.jsx';
import VerifyQr from './pages/VerifyQr.jsx';
import { Signup, Login, VerifyEmail, ForgotPassword } from './pages/Auth.jsx';
import AcceptCourseRep from './pages/AcceptCourseRep.jsx';
import AcceptInstitutionAdmin from './pages/AcceptInstitutionAdmin.jsx';
import InstitutionAdmin from './pages/InstitutionAdmin.jsx';
import QrGeneratorPage from './pages/QrGeneratorPage.jsx';
import GeneralCourseRep from './pages/GeneralCourseRep.jsx';
import AcceptGeneralCourseRep from './pages/AcceptGeneralCourseRep.jsx';
import RoleSelect from './pages/RoleSelect.jsx';
import NonAcademicAccount from './pages/NonAcademicAccount.jsx';
import AdminSecurity from './pages/AdminSecurity.jsx';

function RefreshExperience() {
  const location = useLocation();
  const [navigationType] = useState(() => {
    const entry = performance.getEntriesByType?.('navigation')?.[0];
    return entry?.type || '';
  });
  const [visible, setVisible] = useState(() => navigationType === 'reload');
  useEffect(() => {
    const isPaymentLoadingRoute = /^\/(receipt\/|pay\/return)/.test(location.pathname);
    if (!visible || isPaymentLoadingRoute) return undefined;
    const timer = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [visible, location.pathname]);
  const isPaymentLoadingRoute = /^\/(receipt\/|pay\/return)/.test(location.pathname);
  if (!visible || isPaymentLoadingRoute) return null;
  return (
    <div className="refresh-experience" role="status" aria-live="polite" aria-label="Loading Swint">
      <div className="refresh-experience-content">
        <div className="refresh-wordmark" aria-label="Swint">
          <span className="refresh-wordmark-text"><span>S</span><span>w</span><span>i</span><span>n</span><span>t</span></span>
          <span className="refresh-apostrophe">'</span>
        </div>
        <div className="refresh-progress" aria-hidden="true"><span /></div>
        <p>Getting everything ready — secure payments, your classes, and campus updates are just moments away.</p>
      </div>
    </div>
  );
}

// One entry point for everyone: send each person to their own space.
function Dashboard() {
  const { profile } = useAuth();
  if (hasMultipleRoles(profile)) return <Navigate to="/role-select" replace />;
  return <Navigate to={homeFor(profile?.role)} replace />;
}
const Guard = ({ roles, allowOfflineReceipt, allowAdminPasskeySetup, children }) => (
  <RequireAuth roles={roles} allowOfflineReceipt={allowOfflineReceipt} allowAdminPasskeySetup={allowAdminPasskeySetup}>{children}</RequireAuth>
);

function OnboardingRoute() {
  const { user, ready, needsOnboarding } = useAuth();
  if (!ready) return <main className="auth-page" role="status" aria-live="polite">Loading your account...</main>;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;
  if (!needsOnboarding) return <Navigate to="/dashboard" replace />;
  return <Onboarding />;
}

export default function App() {
  const { user, profile, needsOnboarding, ready } = useAuth();
  return (
    <>
      <PrismCursor />
      <RefreshExperience />
      {ready && user && profile && <LocationSharingControl profile={profile} />}
      {ready && user && profile && <PwaInstallAnalytics profile={profile} />}
      <AdminChangeToast />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/privacy" element={<Legal page="privacy" />} />
        <Route path="/terms" element={<Legal page="terms" />} />
        <Route path="/refunds" element={<Legal page="refunds" />} />
        <Route path="/cookies" element={<Legal page="cookies" />} />
        <Route path="/help" element={<Legal page="help" />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/login" element={<Login />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/accept-course-rep" element={<Guard><AcceptCourseRep /></Guard>} />
        <Route path="/accept-institution-admin" element={<AcceptInstitutionAdmin />} />
        <Route path="/accept-general-course-rep" element={<AcceptGeneralCourseRep />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/onboarding" element={<OnboardingRoute />} />
        <Route path="/dashboard" element={<Guard><Dashboard /></Guard>} />
        <Route path="/admin-security" element={<Guard roles={['super_admin', 'institution_admin']} allowAdminPasskeySetup><AdminSecurity /></Guard>} />
        <Route path="/role-select" element={<Guard><RoleSelect /></Guard>} />
        <Route path="/verify" element={<VerifyQr />} />
        <Route path="/pay/return" element={<Guard roles={['student']}><PayReturn /></Guard>} />
        <Route path="/receipt/:id" element={<Guard roles={['student']} allowOfflineReceipt><Receipt /></Guard>} />
        <Route path="/shared-receipt/:token" element={<Receipt shared />} />
        <Route path="/student" element={<Guard roles={['student']}><Student /></Guard>} />
        <Route path="/lecturer" element={<Guard roles={['lecturer']}><Lecturer /></Guard>} />
        <Route path="/admin" element={<Guard roles={['super_admin']}><Admin /></Guard>} />
        <Route path="/qr-generator" element={<Guard roles={['super_admin']}><QrGeneratorPage /></Guard>} />
        <Route path="/institution-admin" element={<Guard roles={['institution_admin']}><InstitutionAdmin /></Guard>} />
        <Route path="/general-course-rep" element={<Guard roles={['general_course_rep']}><GeneralCourseRep /></Guard>} />
        <Route path="/personal-account" element={<Guard roles={['non_academic_staff']}><NonAcademicAccount /></Guard>} />
      </Routes>
    </>
  );
}
