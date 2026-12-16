import { Routes, Route, Navigate } from 'react-router-dom';
import { RequireAuth, useAuth, homeFor } from './auth.jsx';
import LocationSharingControl from './components/LocationSharingControl.jsx';
import PwaInstallAnalytics from './components/PwaInstallAnalytics.jsx';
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

// One entry point for everyone: send each person to their own space.
function Dashboard() {
  const { profile } = useAuth();
  return <Navigate to={homeFor(profile?.role)} replace />;
}
const Guard = ({ roles, allowOfflineReceipt, children }) => (
  <RequireAuth roles={roles} allowOfflineReceipt={allowOfflineReceipt}>{children}</RequireAuth>
);

export default function App() {
  const { user, profile, needsOnboarding, ready } = useAuth();
  return (
    <>
      {ready && user && profile && <LocationSharingControl profile={profile} />}
      {ready && user && profile && <PwaInstallAnalytics profile={profile} />}
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/privacy" element={<Legal page="privacy" />} />
        <Route path="/terms" element={<Legal page="terms" />} />
        <Route path="/refunds" element={<Legal page="refunds" />} />
        <Route path="/help" element={<Legal page="help" />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/login" element={<Login />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/accept-course-rep" element={<Guard><AcceptCourseRep /></Guard>} />
        <Route path="/accept-institution-admin" element={<AcceptInstitutionAdmin />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/onboarding" element={ready && user && !needsOnboarding ? <Navigate to="/dashboard" replace /> : <Onboarding />} />
        <Route path="/dashboard" element={<Guard><Dashboard /></Guard>} />
        <Route path="/verify" element={<VerifyQr />} />
        <Route path="/pay/return" element={<Guard roles={['student']}><PayReturn /></Guard>} />
        <Route path="/receipt/:id" element={<Guard roles={['student']} allowOfflineReceipt><Receipt /></Guard>} />
        <Route path="/shared-receipt/:token" element={<Receipt shared />} />
        <Route path="/student" element={<Guard roles={['student']}><Student /></Guard>} />
        <Route path="/lecturer" element={<Guard roles={['lecturer']}><Lecturer /></Guard>} />
        <Route path="/admin" element={<Guard roles={['super_admin']}><Admin /></Guard>} />
        <Route path="/institution-admin" element={<Guard roles={['institution_admin']}><InstitutionAdmin /></Guard>} />
      </Routes>
    </>
  );
}
