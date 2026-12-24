import { Link } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import Logo from './Logo.jsx';
import { auth } from '../firebase';
import { useSiteSettings } from '../siteSettings.jsx';
import { useAuth } from '../auth.jsx';

const I = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
const socialIcons = [
  { key: 'x', name: 'X', icon: <svg {...I} fill="currentColor" stroke="none"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg> },
  { key: 'instagram', name: 'Instagram', icon: <svg {...I}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".7" fill="currentColor" /></svg> },
  { key: 'facebook', name: 'Facebook', icon: <svg {...I}><path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4A22 22 0 0 0 15.2 1C12.7 1 11 2.5 11 5.5V9H8v4h3v8z" /></svg> },
  { key: 'github', name: 'GitHub', icon: <svg {...I} fill="currentColor" stroke="none"><path d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5z" /></svg> },
];

function scrollToPageTop(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const root = document.documentElement;
  const previousScrollBehavior = root.style.scrollBehavior;
  root.style.scrollBehavior = 'auto';
  window.setTimeout(() => {
    window.scrollTo(0, 0);
    root.style.scrollBehavior = previousScrollBehavior;
  });
}

function safeSocialUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export default function Footer() {
  const { settings } = useSiteSettings();
  const { user, profile, ready, needsOnboarding } = useAuth();
  const email = settings.supportEmail.trim();
  const whatsapp = settings.whatsapp.replace(/\D/g, '');
  const emailLink = email ? `mailto:${email}` : '';
  const whatsappLink = whatsapp ? `https://wa.me/${whatsapp}` : '';
  const accountPath = user
    ? !user.emailVerified ? '/verify-email' : needsOnboarding ? '/onboarding' : '/dashboard'
    : '';
  const accountLabel = profile?.role === 'super_admin' ? 'Admin portal' : 'My account';

  return (
    <footer className="footer" data-reveal>
      <div className="wrap footer-grid">
        <div>
          <Logo light />
          <p className="footer-blurb">{settings.footerBlurb}</p>
          <div className="socials" aria-label="Swint' social profiles">
            {socialIcons.map(({ key, name, icon }) => {
              const href = safeSocialUrl(settings.socials[key]);
              return href
                ? <a key={key} href={href} target="_blank" rel="noreferrer" aria-label={name} className="social">{icon}</a>
                : <span key={key} aria-label={`${name} profile coming soon`} title={`${name} profile coming soon`} className="social social-pending">{icon}</span>;
            })}
            {emailLink && <a href={emailLink} aria-label="Email Swint'" className="social"><svg {...I}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></svg></a>}
            {whatsappLink && <a href={whatsappLink} target="_blank" rel="noreferrer" aria-label="WhatsApp Swint'" className="social"><svg {...I}><path d="M3.5 20.5 5 16a8.5 8.5 0 1 1 3.3 3.1z" /><path d="M9 8.8c0 3 2.2 5.2 5.2 5.2l1-1.3-1.9-1-.8.7a3.5 3.5 0 0 1-1.6-1.6l.7-.8-1-1.9z" /></svg></a>}
          </div>
        </div>
        <nav aria-label="Platform"><h4>Platform</h4>
          <a href="/#how">How payment works</a>
          {ready && user
            ? <>
                <Link to={accountPath}>{accountLabel}</Link>
                {profile?.role === 'super_admin' && <Link to="/qr-generator">QR Generator</Link>}
                <button type="button" className="footer-nav-action" onClick={() => signOut(auth)}>Logout</button>
              </>
            : <><Link to="/signup">Create an account</Link><Link to="/login">Log in</Link></>}
        </nav>
        <nav aria-label="Support"><h4>Support</h4>
          {emailLink && <a href={emailLink}>Contact us</a>}
          {whatsappLink && <a href={whatsappLink} target="_blank" rel="noreferrer">Chat on WhatsApp</a>}
          <Link to="/help" onClick={scrollToPageTop}>Help centre</Link></nav>
        <nav aria-label="Legal"><h4>Legal</h4>
            <Link to="/privacy" onClick={scrollToPageTop}>Privacy policy</Link><Link to="/terms" onClick={scrollToPageTop}>Terms of use</Link><Link to="/refunds" onClick={scrollToPageTop}>Refund policy</Link><Link to="/cookies" onClick={scrollToPageTop}>Cookies policy</Link></nav>
      </div>
      <div className="wrap footer-base">
        <span>© {new Date().getFullYear()} Swint'. All rights reserved.</span>
        <span>Payments are processed by Paystack, OPay and Flutterwave. Swint' never stores card details.</span>
      </div>
    </footer>
  );
}
