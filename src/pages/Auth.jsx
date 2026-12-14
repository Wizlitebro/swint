import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup,
  sendEmailVerification, sendPasswordResetEmail, updateProfile, signOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { friendly, useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import Illustration from '../components/Illustration.jsx';

export function Shell({ title, sub, caption, scene, flip, children }) {
  return (
    <main className={'auth' + (flip ? ' auth-flip' : '')}>
      <section className="auth-form">
        <header className="auth-top">
          <Logo />
          <Link to="/" className="btn btn-ghost btn-sm">Back to home</Link>
        </header>
        <div className="auth-card">
          <h1>{title}</h1>
          <p className="sub">{sub}</p>
          {children}
        </div>
      </section>
      <aside className="auth-art"><Illustration scene={scene} caption={caption} /></aside>
    </main>
  );
}

export const Field = ({ label, ...p }) => (
  <label className="field"><span>{label}</span><input className="input" {...p} /></label>
);
const GoogleBtn = ({ onClick, busy }) => (
  <button type="button" className="btn btn-ghost btn-block" onClick={onClick} disabled={busy}>
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8.1z" /><path fill="#34A853" d="M12 23c3 0 5.4-1 7.2-2.7l-3.5-2.7c-1 .7-2.2 1-3.7 1-2.8 0-5.2-1.9-6-4.5H2.4v2.8A11 11 0 0 0 12 23z" /><path fill="#FBBC05" d="M6 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.4a11 11 0 0 0 0 9.8z" /><path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.4 7.1L6 9.9c.8-2.6 3.2-4.5 6-4.5z" /></svg>
    Continue with Google
  </button>
);

function useSubmit() {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setErr(''); setBusy(true);
    try { await fn(); } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  };
  return { err, busy, run, setErr };
}

export function Signup() {
  const nav = useNavigate();
  const location = useLocation();
  const { err, busy, run } = useSubmit();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const from = location.state?.from;
  const returnTo = from?.pathname && from.pathname.startsWith('/') && !from.pathname.startsWith('//')
    ? `${from.pathname}${from.search || ''}${from.hash || ''}`
    : '';
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const { user } = await createUserWithEmailAndPassword(auth, f.email, f.password);
      await updateProfile(user, { displayName: f.name });
      const verifyUrl = new URL('/verify-email', window.location.origin);
      if (returnTo) verifyUrl.searchParams.set('next', returnTo);
      await sendEmailVerification(user, { url: verifyUrl.toString() });
      nav('/verify-email', { replace: true, state: location.state });
    });
  };
  const google = () => run(async () => {
    const { user } = await signInWithPopup(auth, googleProvider);
    nav(user.emailVerified ? returnTo || '/dashboard' : '/verify-email', { replace: true, state: location.state });
  });
  return (
    <Shell title="Create your account" sub="Pay what you owe and keep a receipt that proves it." caption="A few taps to pay. One clear receipt to keep." scene="pair" flip>
      <form onSubmit={submit} className="stack">
        <Field label="Full name" value={f.name} onChange={set('name')} autoComplete="name" required />
        <Field label="Email" type="email" value={f.email} onChange={set('email')} autoComplete="email" required />
        <Field label="Password" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" minLength={8} required />
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating account...' : 'Create account'}</button>
        <div className="or"><span>or</span></div>
        <GoogleBtn onClick={google} busy={busy} />
      </form>
      <p className="switch">Already have an account? <Link to="/login">Log in</Link></p>
    </Shell>
  );
}

export function Login() {
  const nav = useNavigate();
  const location = useLocation();
  const { err, busy, run } = useSubmit();
  const [f, setF] = useState({ email: '', password: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const from = location.state?.from;
  const returnTo = from?.pathname && from.pathname.startsWith('/') && !from.pathname.startsWith('//')
    ? `${from.pathname}${from.search || ''}${from.hash || ''}`
    : '/dashboard';
  const go = (user) => nav(user.emailVerified ? returnTo : '/verify-email', { replace: true, state: location.state });
  const submit = (e) => { e.preventDefault(); run(async () => go((await signInWithEmailAndPassword(auth, f.email, f.password)).user)); };
  const google = () => run(async () => go((await signInWithPopup(auth, googleProvider)).user));
  return (
    <Shell title="Welcome back" sub="Students, lecturers and administrators all log in here." caption="Your campus payments and receipts, ready when you are." scene="wave">
      <form onSubmit={submit} className="stack">
        <Field label="Email" type="email" value={f.email} onChange={set('email')} autoComplete="email" required />
        <Field label="Password" type="password" value={f.password} onChange={set('password')} autoComplete="current-password" required />
        <Link className="forgot" to="/forgot-password">Forgot password?</Link>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Logging in...' : 'Log in'}</button>
        <div className="or"><span>or</span></div>
        <GoogleBtn onClick={google} busy={busy} />
      </form>
      <p className="switch">New to Swint'? <Link to="/signup">Create an account</Link></p>
    </Shell>
  );
}

export function VerifyEmail() {
  const nav = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, ready, refresh } = useAuth();
  const { err, busy, run, setErr } = useSubmit();
  const [msg, setMsg] = useState('');
  const resend = () => run(async () => { await sendEmailVerification(user); setMsg('Verification email sent. Check your inbox and spam folder.'); });
  const completeVerification = useCallback(async () => {
    if (!user) return false;
    await user.reload();
    if (!user.emailVerified) return false;
    await user.getIdToken(true);
    const session = await refresh();
    if (!session) {
      setErr('Your email is verified, but we could not start your session. Please try again.');
      return false;
    }
    const from = location.state?.from;
    const returnTo = from?.pathname && from.pathname.startsWith('/') && !from.pathname.startsWith('//')
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : (() => {
        const next = searchParams.get('next') || '';
        return next.startsWith('/') && !next.startsWith('//') ? next : null;
      })();
    nav(returnTo || (session.profile ? '/dashboard' : '/onboarding'), { replace: true });
    return true;
  }, [location.state, nav, refresh, searchParams, setErr, user]);
  const check = () => run(async () => {
    if (!user) {
      setErr('Log in to check your email verification status.');
      return;
    }
    if (!await completeVerification() && !user.emailVerified) {
      setMsg('');
      setErr('Your email is not verified yet. Open the link we sent you, then try again.');
    }
  });
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && user) {
        completeVerification().catch(() => setErr('Could not check your verification status. Please try again.'));
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [completeVerification, setErr, user]);
  if (ready && !user) return <Navigate to="/login" replace />;
  return (
    <Shell title="Verify your email" sub={user ? `We sent a link to ${user.email}. Open it, then come back here.` : ''} caption="One quick check, then you’re back on track." scene="mail">
      <div className="stack">
        {msg && <p className="ok" role="status">{msg}</p>}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" onClick={check} disabled={busy || !user}>I have verified my email</button>
        <button className="btn btn-ghost btn-block" onClick={resend} disabled={busy || !user}>Send the link again</button>
        <button className="linkbtn" onClick={() => signOut(auth).then(() => nav('/login'))}>Use a different account</button>
      </div>
    </Shell>
  );
}

export function ForgotPassword() {
  const { err, busy, run } = useSubmit();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const submit = (e) => { e.preventDefault(); run(async () => { await sendPasswordResetEmail(auth, email); setSent(true); }); };
  return (
    <Shell title="Reset your password" sub="Enter your email and we will send you a reset link." caption="A reset link is a small detour, not a dead end." scene="key" flip>
      {sent ? <p className="ok" role="status">If an account uses {email}, a reset link is on its way.</p> : (
        <form onSubmit={submit} className="stack">
          <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          {err && <p className="error" role="alert">{err}</p>}
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending...' : 'Send reset link'}</button>
        </form>
      )}
      <p className="switch"><Link to="/login">Back to log in</Link></p>
    </Shell>
  );
}
