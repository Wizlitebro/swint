import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { createPortal, flushSync } from 'react-dom';
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup,
  sendEmailVerification, sendPasswordResetEmail, updateProfile, signOut, signInWithCustomToken,
} from 'firebase/auth';
import { Eye, EyeOff, Fingerprint, X } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { friendly, useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import { useSiteSettings } from '../siteSettings.jsx';
import { startAuthentication } from '@simplewebauthn/browser';
import { requestPasskeyAction } from '../lib/passkeys.js';
import { AmbientAudioToggle } from '../components/AmbientAudioControls.jsx';

const AUTH_AVATAR_INITIALS = ['AY', 'MO', 'JS', 'EN', 'TA', 'KI', 'DE', 'MI', 'JO'];

function AuthSwitchLink({ to, children }) {
  const navigate = useNavigate();
  const handleClick = useCallback((event) => {
    if (
      event.defaultPrevented
      || event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
      || !window.matchMedia('(min-width: 901px)').matches
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || typeof document.startViewTransition !== 'function'
    ) return;

    event.preventDefault();
    document.startViewTransition(() => flushSync(() => navigate(to)));
  }, [navigate, to]);

  return <Link to={to} className="auth-switch-link" onClick={handleClick}>{children}</Link>;
}

function randomAvatarInitials() {
  const initials = [...AUTH_AVATAR_INITIALS];
  for (let index = initials.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [initials[index], initials[randomIndex]] = [initials[randomIndex], initials[index]];
  }
  return initials.slice(0, 3);
}

function getCurrentWeekDays(currentDate) {
  const weekStart = new Date(
    currentDate.getFullYear(),
    currentDate.getMonth(),
    currentDate.getDate() - currentDate.getDay(),
  );
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + index);
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return {
      date,
      dateKey,
      weekday: new Intl.DateTimeFormat('en', { weekday: 'short' }).format(date),
      isToday: date.toDateString() === currentDate.toDateString(),
    };
  });
}

export function Shell({ title, sub, caption, scene, footer, flip = false, scrollable = false, centered = false, bottomArt, showTermsLink = true, showAmbientAudio = false, children }) {
  const { settings } = useSiteSettings();
  const [avatarInitials] = useState(randomAvatarInitials);
  const [calendarDate, setCalendarDate] = useState(() => new Date());
  const showcaseImage = scene === 'pair' ? settings.illustrations.registration : settings.illustrations.auth;
  const calendarDays = getCurrentWeekDays(calendarDate);

  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = window.setTimeout(() => setCalendarDate(new Date()), nextMidnight.getTime() - now.getTime() + 50);
    return () => window.clearTimeout(timer);
  }, [calendarDate]);

  const showcasePanel = (
    <aside className="auth-showcase-panel" aria-label="Swint campus preview">
      <div className="auth-showcase">
        <div className="auth-showcase-scene">
          <img className="auth-showcase-image" src={showcaseImage} alt="Swint campus illustration." />
          <div className="auth-avatar-cluster" aria-label="Campus team members">
            {avatarInitials.map((initials, index) => (
              <span className={`auth-avatar auth-avatar-${index + 1}`} key={initials}>{initials}</span>
            ))}
          </div>
          <div className="auth-weekly-calendar" aria-label="Current week">
            {calendarDays.map(({ date, dateKey, weekday, isToday }) => (
              <time
                key={dateKey}
                dateTime={dateKey}
                className={isToday ? 'is-today' : undefined}
                aria-current={isToday ? 'date' : undefined}
                aria-label={`${date.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}${isToday ? ', today' : ''}`}
              >
                <small>{weekday}</small><b>{date.getDate()}</b>
              </time>
            ))}
          </div>
        </div>
        {caption && <p className="auth-showcase-caption">{caption}</p>}
      </div>
      {!flip && (
        <Link to="/" className="auth-close-button" aria-label="Close and return home" title="Back to home">
          <X size={18} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      )}
    </aside>
  );
  const formPanel = (
    <section className="auth-form-panel">
      <header className="auth-header">
        <Link to="/" className="auth-home-link">Home</Link>
        {showAmbientAudio && <AmbientAudioToggle className="auth-audio-control" />}
      </header>
      <div className="auth-content">
        <div className="auth-card-content">
          <h1 className="auth-title">{title}</h1>
          {sub && <p className="auth-sub">{sub}</p>}
          {children}
        </div>
      </div>
      {(footer || showTermsLink) && (
        <footer className="auth-footer">
          <div>{footer}</div>
          {showTermsLink && <Link to="/terms">Terms &amp; Conditions</Link>}
        </footer>
      )}
      {bottomArt && <img className="auth-bottom-art" src={bottomArt} alt="" aria-hidden="true" />}
    </section>
  );
  return (
    <main className={`auth-page${scrollable ? ' auth-page-scrollable' : ''}${centered ? ' auth-page-centered' : ''}`}>
      <div className={`auth-shell-card${flip ? ' auth-shell-flipped' : ''}`}>
        <div className="auth-brand-logo"><Logo /></div>
        {flip ? <>{showcasePanel}{formPanel}</> : <>{formPanel}{showcasePanel}</>}
      </div>
    </main>
  );
}

export const Field = ({ label, placeholder = label, ...p }) => (
  <label className="field auth-field"><span>{label}</span><input className="input auth-input" placeholder={placeholder} {...p} /></label>
);
const GoogleBtn = ({ onClick, busy }) => (
  <button type="button" className="auth-social-button" onClick={onClick} disabled={busy}>
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8.1z" /><path fill="#34A853" d="M12 23c3 0 5.4-1 7.2-2.7l-3.5-2.7c-1 .7-2.2 1-3.7 1-2.8 0-5.2-1.9-6-4.5H2.4v2.8A11 11 0 0 0 12 23z" /><path fill="#FBBC05" d="M6 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.4a11 11 0 0 0 0 9.8z" /><path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.4 7.1L6 9.9c.8-2.6 3.2-4.5 6-4.5z" /></svg>
    <span>Google</span>
  </button>
);
function PasswordField({ label, placeholder = label, visible, onToggle, showStrength = false, ...inputProps }) {
  const password = inputProps.value || '';
  const checks = [
    password.length >= 8,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ];
  const score = checks.filter(Boolean).length;
  const level = password.length === 0 ? 0 : password.length < 8 || score <= 1 ? 1 : score;
  const strength = level === 0 ? 'Not entered'
    : level === 1 ? 'Weak'
      : level === 2 ? 'Fair'
        : level === 3 ? 'Good'
          : 'Strong';
  const guidance = password.length === 0 ? 'Use 8+ characters with mixed case, a number, and a symbol.'
    : password.length < 8 ? 'Use at least 8 characters.'
      : !checks[1] ? 'Add both uppercase and lowercase letters.'
        : !checks[2] ? 'Add a number.'
          : !checks[3] ? 'Add a symbol.'
            : 'Strong password.';
  return (
    <div className="auth-password-field">
      <label className="field auth-field">
        <span>{label}</span>
        <span className="auth-password-wrap">
          <input className="input auth-input" type={visible ? 'text' : 'password'} placeholder={placeholder} {...inputProps} />
          <button
            type="button"
            className="auth-password-toggle"
            onClick={onToggle}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
          >
            {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          </button>
        </span>
      </label>
      {showStrength && (
        <div className={`auth-password-strength strength-${strength.toLowerCase().replace(' ', '-')}`} role="status" aria-live="polite">
          <div className="auth-password-strength-heading"><span>Password strength</span><b>{strength}</b></div>
          <div className="auth-password-strength-meter" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={level} aria-valuetext={password ? `${strength} password` : 'No password entered'}>
            {checks.map((_, index) => <span className={index < level ? 'is-met' : ''} key={index} />)}
          </div>
          <p>{guidance}</p>
        </div>
      )}
    </div>
  );
}

function AuthDivider() {
  return <div className="auth-divider"><span>or continue with</span></div>;
}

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
  const [showPassword, setShowPassword] = useState(false);
  const [cookieNoticeOpen, setCookieNoticeOpen] = useState(() => {
    try {
      return localStorage.getItem('swint:cookie-consent') !== 'accepted';
    } catch {
      return true;
    }
  });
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
  const acceptCookies = () => {
    try {
      localStorage.setItem('swint:cookie-consent', 'accepted');
    } catch (storageError) {
      console.warn('Could not save the cookie consent choice:', storageError);
    }
    setCookieNoticeOpen(false);
  };
  return (
    <>
    <Shell
      title="Create an account"
      sub="Sign up to get started with Swint'."
      caption="Your campus payments and receipts, ready when you are."
      scene="pair"
      scrollable
      bottomArt="/illustrations/switch-role-bottom.png"
      showAmbientAudio
      footer={<>Have an account? <AuthSwitchLink to="/login">Sign in</AuthSwitchLink></>}
    >
      <form onSubmit={submit} className="stack auth-stack">
        <Field label="Full name" placeholder="Enter your full name" value={f.name} onChange={set('name')} autoComplete="name" required />
        <Field label="Email" type="email" placeholder="name@example.com" value={f.email} onChange={set('email')} autoComplete="email" required />
        <PasswordField label="Password" placeholder="At least 8 characters" value={f.password} onChange={set('password')} autoComplete="new-password" minLength={8} required visible={showPassword} showStrength onToggle={() => setShowPassword((value) => !value)} />
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block auth-primary-button" disabled={busy}>{busy ? 'Creating account...' : 'Submit'}</button>
        <AuthDivider />
        <div className="auth-social-grid"><GoogleBtn onClick={google} busy={busy} /></div>
        <p className="note">After verifying your account, you can add a passkey from My Account.</p>
      </form>
    </Shell>
    {cookieNoticeOpen && createPortal(
      <div className="auth-cookie-backdrop">
        <aside className="auth-cookie-card" role="dialog" aria-modal="true" aria-label="Cookies information">
          <div className="auth-cookie-copy">
            <b>Cookies keep Swint' working smoothly</b>
            <p>This website uses essential cookies and browser storage to provide account access, security, preferences, and the best experience.</p>
            <Link to="/cookies">Read our Cookies Policy</Link>
          </div>
          <button type="button" className="auth-cookie-accept" onClick={acceptCookies}>Accept</button>
        </aside>
      </div>,
      document.body
    )}
    </>
  );
}

export function Login() {
  const nav = useNavigate();
  const location = useLocation();
  const { err, busy, run, setErr } = useSubmit();
  const invitationUsed = location.state?.invitationUsed === true;
  const [f, setF] = useState({ email: location.state?.email || '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const from = location.state?.from;
  const returnTo = from?.pathname && from.pathname.startsWith('/') && !from.pathname.startsWith('//')
    ? `${from.pathname}${from.search || ''}${from.hash || ''}`
    : '/dashboard';
  const go = (user) => nav(user.emailVerified ? returnTo : '/verify-email', { replace: true, state: location.state });
  const submit = (e) => { e.preventDefault(); run(async () => go((await signInWithEmailAndPassword(auth, f.email, f.password)).user)); };
  const google = () => run(async () => go((await signInWithPopup(auth, googleProvider)).user));
  const passkey = () => run(async () => {
    try {
      if (!window.isSecureContext || !window.PublicKeyCredential) {
        throw new Error('Passkey sign-in needs a supported browser and a secure HTTPS connection.');
      }
      if (window.location.origin !== 'https://swint-2027.web.app') {
        throw new Error('Passkey sign-in is currently available from https://swint-2027.web.app only.');
      }
      const { options, challengeId } = await requestPasskeyAction('authentication-options');
      const response = await startAuthentication({ optionsJSON: options });
      const { firebaseToken } = await requestPasskeyAction('authentication-verify', { challengeId, response });
      const credential = await signInWithCustomToken(auth, firebaseToken);
      go(credential.user);
    } catch (passkeyError) {
      setErr(passkeyError.message || friendly(passkeyError));
    }
  });
  return (
    <Shell
      title="Welcome back"
      sub="Enter your details to access your account."
      caption="Your campus payments and receipts, ready when you are."
      scene="wave"
      flip
      scrollable
      bottomArt="/illustrations/switch-role-bottom.png"
      showAmbientAudio
      footer={invitationUsed ? 'Sign in with the account that accepted your invitation.' : <>Don't have an account? <AuthSwitchLink to="/signup">Sign up</AuthSwitchLink></>}
    >
      <form onSubmit={submit} className="stack auth-stack">
        <Field label="Email" type="email" placeholder="name@example.com" value={f.email} onChange={set('email')} autoComplete="email" required />
        <PasswordField label="Password" placeholder="Enter your password" value={f.password} onChange={set('password')} autoComplete="current-password" required visible={showPassword} onToggle={() => setShowPassword((value) => !value)} />
        <Link className="forgot auth-forgot" to="/forgot-password">Forgot password?</Link>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block auth-primary-button" disabled={busy}>{busy ? 'Signing in...' : 'Sign In'}</button>
        <AuthDivider />
        <div className="auth-social-grid"><GoogleBtn onClick={google} busy={busy} /></div>
        <button type="button" className="auth-social-button auth-passkey-button" onClick={passkey} disabled={busy || !window.isSecureContext || !window.PublicKeyCredential}>
          <Fingerprint size={18} aria-hidden="true" /><span>Sign in with a passkey</span>
        </button>
      </form>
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
    <Shell title="Verify your email" sub={user ? `We sent a link to ${user.email}. Open it, then come back here.` : ''} caption="One quick check, then you’re back on track." scene="mail" showAmbientAudio>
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
    <Shell title="Reset your password" sub="Enter your email and we will send you a reset link." caption="A reset link is a small detour, not a dead end." scene="key" showAmbientAudio>
      <form onSubmit={submit} className="stack">
        {sent ? <p className="ok" role="status">If an account uses {email}, a reset link is on its way.</p> : (
          <>
            <Field label="Email" type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            {err && <p className="error" role="alert">{err}</p>}
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending...' : 'Send reset link'}</button>
          </>
        )}
        <p className="forgot-password-back"><Link to="/login">Back to log in</Link></p>
      </form>
    </Shell>
  );
}
