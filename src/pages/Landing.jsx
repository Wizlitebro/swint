import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import Footer from '../components/Footer.jsx';
import { sb } from '../supabase';
import { useSiteSettings } from '../siteSettings.jsx';
import { useAuth } from '../auth.jsx';

const steps = [
  ['Pick the item', 'Your lecturer publishes what is due, the price and the deadline, so you know exactly what you are paying for.'],
  ['Pay with Paystack or OPay', 'Complete payment on the provider’s secure checkout page. The money goes to your lecturer or the course rep they appointed.'],
  ['The provider confirms', 'Swint waits for the payment provider to confirm the transaction. Returning from checkout alone is not enough.'],
  ['Show your receipt', 'Keep your transaction ID and show the receipt QR code, which refreshes every 30 seconds.'],
];

const bankLogos = {
  'Access Bank': 'accesscorp.svg',
  GTBank: 'gtbank.svg',
  FirstBank: 'firstbank-official.svg',
  Moniepoint: 'moniepoint.svg',
  'Federal Polytechnic Nekede': 'fpno-crest.png',
  OPay: 'opay.svg',
  Paystack: 'paystack.svg',
  Kuda: 'kuda.png',
  UBA: 'uba.svg',
  'Zenith Bank': 'zenithbank.svg',
  'Fidelity Bank': 'fidelity.svg',
  FCMB: 'fcmb.svg',
  'Stanbic IBTC': 'stanbic.svg',
  'Sterling Bank': 'sterlingng.svg',
};

const bankLogoLockups = new Set(['FirstBank', 'Moniepoint', 'OPay', 'Paystack']);

function TickerRow({ names, reverse = false }) {
  if (!names.length) return null;
  return (
    <div className="bank-ticker-row">
      <div className={'bank-ticker-track' + (reverse ? ' reverse' : '')}>
        {[0, 1].map((copy) => (
          <div className="bank-ticker-group" key={copy} aria-hidden={copy === 1}>
            {names.map((name) => (
              <span className="bank-logo" key={`${copy}-${name}`} title={name}>
                <img
                  className={bankLogoLockups.has(name) ? 'bank-logo-lockup' : ''}
                  src={`/bank-logos/${bankLogos[name]}`}
                  alt={bankLogoLockups.has(name) ? name : ''}
                />
                {!bankLogoLockups.has(name) && <span>{name}</span>}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Landing() {
  const { settings } = useSiteSettings();
  const { user, profile, ready, needsOnboarding } = useAuth();
  const accountPath = user
    ? !user.emailVerified ? '/verify-email' : needsOnboarding ? '/onboarding' : '/dashboard'
    : '';
  const accountLabel = profile?.role === 'super_admin' ? 'Admin portal' : 'My account';
  const [testimonials, setTestimonials] = useState([]);
  const [testimonialsError, setTestimonialsError] = useState('');
  useEffect(() => {
    let active = true;
    sb.from('site_testimonials')
      .select('id,quote,display_name,role,institution')
      .eq('published', true)
      .eq('consent_confirmed', true)
      .order('sort_order')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error('Could not load campus testimonials:', error);
          setTestimonialsError('Campus stories are temporarily unavailable.');
        } else {
          setTestimonials(data || []);
          setTestimonialsError('');
        }
      })
      .catch((error) => {
        if (!active) return;
        console.error('Could not load campus testimonials:', error);
        setTestimonialsError('Campus stories are temporarily unavailable.');
      });
    return () => { active = false; };
  }, []);

  const banks = [...new Set((settings.banks || []).filter((name) => bankLogos[name]))];

  return (
    <>
      <header className="wrap nav">
        <Logo />
        <nav className="nav-links" aria-label="Main navigation">
          <a href="#how">How it works</a>
          <a href="#spaces">Who it is for</a>
          {ready && user ? (
            <Link to={accountPath} className="btn btn-primary btn-sm">{accountLabel}</Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">Log in</Link>
              <Link to="/signup" className="btn btn-primary btn-sm">Sign up</Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="wrap hero">
          <div className="hero-copy">
            <h1>{settings.heroTitle}</h1>
            <p className="lead">{settings.heroLead}</p>
            <div className="cta">
              {ready && user ? (
                <Link to={accountPath} className="btn btn-primary">{accountLabel}</Link>
              ) : (
                <>
                  <Link to="/signup" className="btn btn-primary">Create an account</Link>
                  <Link to="/login" className="btn btn-ghost">Log in</Link>
                </>
              )}
            </div>
          </div>
          <div className="hero-art">
            <img src={settings.illustrations.landing} alt="Swint' illustration of a person paying with a mobile phone." />
          </div>
        </section>

        {settings.banksEnabled && banks.length > 0 && (
          <section className="bank-section" aria-label="Nigerian banks, payment providers and campus partners">
            <div className="wrap bank-intro">
              <h2>Banks and campus payment methods<br></br> students are familiar with.</h2>
              <p>Students can pay using their preferred banking or campus payment methods.</p>
            </div>
            <TickerRow names={banks} />
            <TickerRow names={banks} reverse />
          </section>
        )}

        <section id="how" className="wrap section">
          <h2>How a payment works</h2>
          <ol className="steps">
            {steps.map(([title, description], index) => (
              <li key={title}>
                <span className="step-n">{index + 1}</span>
                <div><h3>{title}</h3><p>{description}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section id="spaces" className="wrap section spaces">
          <h2>Three spaces, one platform</h2>
          <div className="space-row">
            <h3>Students</h3>
            <p>See items and course dues published by your lecturers, pay from your phone, view your history, and keep a receipt that proves it.</p>
          </div>
          <div className="space-row">
            <h3>Lecturers</h3>
            <p>Publish items with a price and deadline, choose whether payments go to you or a course rep, and appoint a course rep for each course.</p>
          </div>
          <div className="space-row">
            <h3>Institutions</h3>
            <p>Each school gets its own space for faculties, departments and courses, so campuses can join without mixing records.</p>
          </div>
        </section>

        <section id="stories" className="wrap section testimonials">
          <p className="eyebrow">CAMPUS STORIES</p>
          <h2>Real voices. Real campus experiences.</h2>
          {testimonialsError ? <p className="error" role="status">{testimonialsError}</p> : testimonials.length ? (
            <div className="testimonial-grid">
              {testimonials.map((testimonial) => (
                <figure className="testimonial-card" key={testimonial.id}>
                  <blockquote>“{testimonial.quote}”</blockquote>
                  <figcaption>
                    <b>{testimonial.display_name}</b>
                    <span>{testimonial.role} · {testimonial.institution}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <p className="testimonial-empty">We’re building Swint' alongside students and lecturers. Their real stories will appear here when they’re ready to share them.</p>
          )}
        </section>

        <section className="wrap cta-band">
          <h2>Ready for your first payment?</h2>
          <Link to="/signup" className="btn btn-gold">Create an account</Link>
        </section>
      </main>
      <Footer />
    </>
  );
}
