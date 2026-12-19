import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Navigate, useLocation } from 'react-router-dom';
import { auth } from './firebase';
import { loadSession, clearSession } from './session';
import { sb } from './supabase';

const Ctx = createContext({ user: null, profile: null, ready: false });
export const useAuth = () => useContext(Ctx);

const SWITCHABLE_ROLE_ORDER = ['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff'];

export const switchableRolesFor = (profile) => {
  const candidates = new Set([
    ...(Array.isArray(profile?.available_roles) ? profile.available_roles : []),
    profile?.base_role,
    profile?.previous_role,
    profile?.role,
  ]);
  return [
    ...(SWITCHABLE_ROLE_ORDER.includes(profile?.role) ? [profile.role] : []),
    ...SWITCHABLE_ROLE_ORDER.filter((role) => role !== profile?.role && candidates.has(role)),
  ];
};

export const hasMultipleRoles = (profile) => switchableRolesFor(profile).length > 1;
export const profileDisplayName = (profile) => profile?.display_name || profile?.full_name || '';
export const isPrimaryRole = (profile) => {
  if (!profile) return false;
  if (profile.base_role) return profile.role === profile.base_role;
  return !hasMultipleRoles(profile);
};

export function AuthProvider({ children }) {
  const [s, setS] = useState({ user: null, profile: null, ready: false, needsOnboarding: false, error: '' });
  const sync = useCallback(async (user, onboard) => {
    if (!user || !user.emailVerified) {
      clearSession();
      setS({ user, profile: null, ready: true, needsOnboarding: false, error: '' });
      return null;
    }
    try {
      const d = await loadSession(user, onboard);
      setS({ user, profile: d.profile, ready: true, needsOnboarding: !d.profile, error: '' });
      return d;
    } catch (e) {
      if (onboard) throw e;
      setS({ user, profile: null, ready: true, needsOnboarding: false, error: e.message });
      return null;
    }
  }, []);
  useEffect(() => onAuthStateChanged(auth, (u) => { setS((p) => ({ ...p, ready: false })); sync(u); }), [sync]);
  useEffect(() => {
    if (!s.ready || !s.profile?.id) return undefined;
    const updatePresence = async () => {
      const { error } = await sb.rpc('touch_platform_presence');
      if (error) console.error('Could not update platform session presence:', error);
    };
    updatePresence();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') updatePresence();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [s.profile?.id, s.ready]);
  const switchRole = useCallback(async (role) => {
    if (!auth.currentUser) return null;
    clearSession();
    const d = await loadSession(auth.currentUser, null, role);
    setS({ user: auth.currentUser, profile: d.profile, ready: true, needsOnboarding: !d.profile, error: '' });
    return d;
  }, []);
  const value = { ...s, refresh: () => sync(auth.currentUser), onboard: (b) => sync(auth.currentUser, b), switchRole };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const homeFor = (role) => ({
  student: '/student',
  lecturer: '/lecturer',
  super_admin: '/admin',
  institution_admin: '/institution-admin',
  general_course_rep: '/general-course-rep',
  non_academic_staff: '/personal-account',
}[role] || '/login');

// roles omitted = any signed-in, verified user with a profile
export function RequireAuth({ roles, children, allowOfflineReceipt = false }) {
  const { user, profile, ready, needsOnboarding, error, refresh } = useAuth();
  const location = useLocation();
  if (!ready) {
    const paymentRoute = /^\/(receipt\/|pay\/return)/.test(location.pathname);
    if (paymentRoute) {
      return (
        <div className="refresh-experience" role="status" aria-live="polite" aria-label="Loading payment receipt">
          <div className="refresh-experience-content">
            <div className="refresh-wordmark" aria-label="Swint">
              <span className="refresh-wordmark-text"><span>S</span><span>w</span><span>i</span><span>n</span><span>t</span></span>
              <span className="refresh-apostrophe">'</span>
            </div>
            <div className="refresh-progress" aria-hidden="true"><span /></div>
            <p>Bringing your payment updates together — just a moment while we confirm everything securely.</p>
          </div>
        </div>
      );
    }
    return <p className="wrap" style={{ padding: '4rem 0' }}>Loading...</p>;
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace state={{ from: location }} />;
  if (error) {
    if (allowOfflineReceipt && user) return children;
    return (
      <main className="wrap" style={{ padding: '4rem 0' }}>
        <div className="stack" style={{ maxWidth: 460 }}>
          <p className="error" role="alert">{error}</p>
          <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => refresh()}>Try again</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => signOut(auth)}>Log out</button>
          </div>
        </div>
      </main>
    );
  }
  if (needsOnboarding) return <Navigate to="/onboarding" replace />;
  if (roles && !roles.includes(profile.role)) return <Navigate to={homeFor(profile.role)} replace />;
  return children;
}

const MESSAGES = {
  'auth/email-already-in-use': 'This email already has an account. Log in instead.',
  'auth/invalid-credential': 'Email or password is wrong. Check both and try again.',
  'auth/wrong-password': 'Email or password is wrong. Check both and try again.',
  'auth/user-not-found': 'No account uses this email. Sign up first.',
  'auth/user-disabled': "This account has been disabled. Contact Swint' support for help.",
  'auth/weak-password': 'Use a password of at least 8 characters.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/popup-closed-by-user': 'Google sign-in was closed before it finished.',
  'auth/popup-blocked': 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.',
  'auth/cancelled-popup-request': 'Another sign-in window is already open. Finish or close it and try again.',
  'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method. Log in with email and password instead.',
  'auth/invalid-api-key': 'Firebase sign-in is not configured for this build. Check VITE_FIREBASE_* in .env and rebuild.',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Firebase sign-in is not configured for this build. Check VITE_FIREBASE_* in .env and rebuild.',
  'auth/unauthorized-domain': 'Google sign-in is not enabled for this site address. Add this hostname in Firebase Console under Authentication → Settings → Authorized domains, then try again.',
  'auth/operation-not-allowed': 'Google sign-in is not enabled for this Firebase project. Enable the Google provider in Firebase Console under Authentication → Sign-in method.',
  'auth/network-request-failed': 'No connection. Check your network and try again.',
};
export const friendly = (err) => MESSAGES[err?.code] || 'Something went wrong. Try again.';
