import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, CircleCheck, Copy, CreditCard, ExternalLink, LayoutDashboard, LogIn, Pause, Play, ReceiptText, ShieldCheck, UserPlus } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import Footer from '../components/Footer.jsx';
import HamburgerMenu from '../components/HamburgerMenu.jsx';
import PaymentProviderLogo from '../components/PaymentProviderLogo.jsx';
import { AmbientAudioToggle } from '../components/AmbientAudioControls.jsx';
import { sb } from '../supabase';
import { useSiteSettings } from '../siteSettings.jsx';
import { useAuth } from '../auth.jsx';
import { isFederalPolytechnicNekede } from '../lib/institution.js';

const steps = [
  ['Pick the item', 'Your lecturer publishes what is due, the price and the deadline, so you know exactly what you are paying for.'],
  ['Pay with Paystack, OPay or Flutterwave', 'Complete payment on the provider’s secure checkout page. The money goes to your lecturer or the course rep they appointed.'],
  ["The provider confirms", "Swint' waits for the payment provider to confirm the transaction. Returning from checkout alone is not enough."],
  ['Show your receipt', 'Keep your transaction ID and show the receipt QR code, which refreshes every 30 seconds.'],
];

const bankLogos = {
  'Access Bank': 'accesscorp.svg',
  GTBank: 'gtbank.svg',
  FirstBank: 'firstbank-official.svg',
  Moniepoint: 'moniepoint.svg',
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

function isUniversityOfUyo(institution) {
  return institution.short_name?.toUpperCase() === 'UNIUYO'
    || institution.name?.toUpperCase().includes('UNIVERSITY OF UYO');
}

function InstitutionLogo({ institution }) {
  const isNekede = isFederalPolytechnicNekede(institution);
  if (isNekede) {
    return (
      <>
        <img src="/bank-logos/fpno-crest.png" alt="" loading="lazy" />
        <span className="institution-logo-name">Federal Polytechnic Nekede</span>
      </>
    );
  }

  if (isUniversityOfUyo(institution)) {
    return (
      <>
        <img src="/institution-logos/uniuyo-crest.png" alt="" loading="lazy" />
        <span className="institution-logo-name">University of Uyo</span>
      </>
    );
  }

  const usesUrl = institution.landing_logo_source === 'url' && institution.landing_logo_url;
  const logoPath = usesUrl ? institution.landing_logo_url : institution.landing_logo_path;
  return (
    <>
      {logoPath && (
        <img
          src={logoPath}
          data-code-fallback={usesUrl ? institution.landing_logo_path || '' : ''}
          alt={institution.landing_logo_alt || institution.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(event) => {
            const fallback = event.currentTarget.dataset.codeFallback;
            if (fallback) event.currentTarget.src = fallback;
            else {
              event.currentTarget.style.display = 'none';
              event.currentTarget.nextElementSibling?.removeAttribute('hidden');
            }
          }}
        />
      )}
      <span className="institution-logo-name" hidden={Boolean(logoPath)}>
        {institution.short_name || institution.name}
      </span>
    </>
  );
}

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

function InstitutionTickerRow({ institutions, reverse = false }) {
  if (!institutions.length) return null;
  return (
    <div className="bank-ticker-row institution-ticker-row">
      <div className={'bank-ticker-track' + (reverse ? ' reverse' : '')}>
        {[0, 1].map((copy) => (
          <div className="bank-ticker-group" key={copy} aria-hidden={copy === 1}>
            {institutions.map((institution) => (
              <span className={`bank-logo institution-logo${isFederalPolytechnicNekede(institution) ? ' institution-logo-nekede' : isUniversityOfUyo(institution) ? ' institution-logo-uniuyo' : ''}`} key={`${copy}-${institution.id}`} title={institution.name}>
                <InstitutionLogo institution={institution} />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MixedTickerRow({ institutions, banks, reverse = false }) {
  if (!institutions.length && !banks.length) return null;
  return (
    <div className="bank-ticker-row mixed-ticker-row">
      <div className={'bank-ticker-track' + (reverse ? ' reverse' : '')}>
        {[0, 1].map((copy) => (
          <div className="bank-ticker-group" key={copy} aria-hidden={copy === 1}>
            {institutions.map((institution) => (
              <span className={`bank-logo institution-logo${isFederalPolytechnicNekede(institution) ? ' institution-logo-nekede' : isUniversityOfUyo(institution) ? ' institution-logo-uniuyo' : ''}`} key={`${copy}-institution-${institution.id}`} title={institution.name}>
                <InstitutionLogo institution={institution} />
              </span>
            ))}
            {banks.map((name) => (
              <span className="bank-logo" key={`${copy}-bank-${name}`} title={name}>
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

function TestimonialStory({ testimonial, index, direction }) {
  const [phase, setPhase] = useState('card');
  const [typedQuote, setTypedQuote] = useState('');
  const quote = testimonial.quote || '';

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('done');
      setTypedQuote(quote);
      return undefined;
    }

    let typingTimer;
    let cycleTimer;
    const nameTimer = window.setTimeout(() => setPhase('name'), 350);
    const institutionTimer = window.setTimeout(() => setPhase('institution'), 850);
    const startTyping = () => {
      setPhase(quote ? 'typing' : 'done');
      setTypedQuote('');
      if (!quote) return;
      let character = 0;
      const interval = Math.max(16, Math.min(34, 9000 / quote.length));
      typingTimer = window.setInterval(() => {
        character += 1;
        setTypedQuote(quote.slice(0, character));
        if (character >= quote.length) {
          window.clearInterval(typingTimer);
          setPhase('done');
          cycleTimer = window.setTimeout(() => {
            setPhase('typing');
            startTyping();
          }, 2200);
        }
      }, interval);
    };
    const quoteTimer = window.setTimeout(startTyping, 1350);

    return () => {
      window.clearTimeout(nameTimer);
      window.clearTimeout(institutionTimer);
      window.clearTimeout(quoteTimer);
      window.clearInterval(typingTimer);
      window.clearTimeout(cycleTimer);
    };
  }, [testimonial.id, quote]);

  return (
    <figure className="testimonial-story" data-direction={direction} data-phase={phase}>
      <div className="testimonial-card">
        <div className="testimonial-story-label">
          {(testimonial.role || 'Student').toUpperCase()} STORY {String(index + 1).padStart(2, '0')}
        </div>
        <blockquote aria-label={quote}>
          {(phase === 'typing' || phase === 'done') && `“${typedQuote}${phase === 'done' ? '”' : ''}`}
          {phase === 'typing' && <span className="testimonial-typing-cursor" aria-hidden="true" />}
        </blockquote>
        <div className="testimonial-divider" />
        <figcaption className="testimonial-attribution">
          <b className="testimonial-person-name">{testimonial.display_name}</b>
          <span className="testimonial-institution">{testimonial.institution}</span>
        </figcaption>
      </div>
    </figure>
  );
}

const journeySteps = [
  {
    label: 'Item details',
  },
  {
    label: 'Payment',
  },
  {
    label: 'Receipt',
  },
];

function PaymentJourneyPreview() {
  const [activeStep, setActiveStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(() => {
      if (activeStep === journeySteps.length - 1) {
        setActiveStep(0);
      } else {
        setActiveStep(activeStep + 1);
      }
    }, 2200);
    return () => clearTimeout(timer);
  }, [activeStep, playing]);

  const chooseStep = (index) => {
    setPlaying(false);
    setActiveStep(index);
  };

  return (
    <section id="preview" className="wrap section journey-preview" data-reveal>
      <div className="journey-intro">
        <p className="eyebrow">PAYMENT PREVIEW</p>
        <h2>From course item to verified receipt</h2>
        <p>Sample screens show the details students review before and after paying.</p>
      </div>
      <div className="journey-panel">
        <nav className="journey-steps" aria-label="Payment preview steps">
          {journeySteps.map((step, index) => (
            <button key={step.label} type="button" aria-current={activeStep === index ? 'step' : undefined}
              onClick={() => chooseStep(index)}>
              <span className="journey-step-number">0{index + 1}</span>
              <span>{step.label}</span>
            </button>
          ))}
        </nav>
        <div className="journey-content">
          <div className="journey-copy" aria-live="polite">
            <span className="journey-counter">STEP 0{activeStep + 1} / 03</span>
            <h3>{journeySteps[activeStep].label}</h3>
            <p>{[
              'Check the course, amount and due date before checkout.',
              "Choose a provider. Swint' waits for that provider to confirm the transaction before marking it paid.",
              'Find the paid item, receipt reference and verification status in your dashboard.',
            ][activeStep]}</p>
            <button className="btn btn-ghost btn-sm journey-play" type="button" aria-pressed={playing}
              onClick={() => setPlaying((current) => !current)}>
              {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              {playing ? 'Pause demo' : 'Play demo'}
            </button>
          </div>
          <div className="journey-screen" key={activeStep} role="group" aria-label={`Preview: ${journeySteps[activeStep].label}`}>
            <div className="journey-screen-top"><b>Swint'</b><small>{activeStep === 2 ? 'SAMPLE RECEIPT' : 'STUDENT DASHBOARD'}</small></div>
            {activeStep === 0 && (
              <div className="journey-screen-body">
                <div className="journey-screen-heading"><div><span>OPEN ITEM</span><b>Course handout</b></div><strong>₦1,500</strong></div>
                <div className="journey-detail"><BookOpen size={15} aria-hidden="true" /><span>GST 111 · General Studies</span></div>
                <div className="journey-detail"><CalendarDays size={15} aria-hidden="true" /><span>Due 12 Dec</span></div>
                <div className="journey-action"><CreditCard size={16} aria-hidden="true" />Continue to payment</div>
              </div>
            )}
            {activeStep === 1 && (
              <div className="journey-screen-body journey-payment">
                <span className="journey-screen-label">PAYMENT STATUS</span>
                <ul className="journey-providers" aria-label="Available payment providers">
                  <li className="journey-provider-card journey-provider-paystack">
                    <div className="journey-provider-row"><PaymentProviderLogo provider="paystack" /><strong>₦1,500</strong></div>
                    <div className="journey-status-row">
                      <ShieldCheck size={19} aria-hidden="true" />
                      <div><b>Awaiting confirmation</b><span>Swint' checks Paystack's response before marking this paid.</span></div>
                    </div>
                    <div className="journey-provider-foot"><Check size={14} aria-hidden="true" />Secure provider checkout</div>
                  </li>
                  <li className="journey-provider-card journey-provider-opay">
                    <div className="journey-provider-row"><PaymentProviderLogo provider="opay" /><strong>₦1,500</strong></div>
                    <div className="journey-status-row">
                      <ShieldCheck size={19} aria-hidden="true" />
                      <div><b>Awaiting confirmation</b><span>Swint' checks OPay's response before marking this paid.</span></div>
                    </div>
                    <div className="journey-provider-foot"><Check size={14} aria-hidden="true" />Secure provider checkout</div>
                  </li>
                  <li className="journey-provider-card journey-provider-flutterwave">
                    <div className="journey-provider-row"><PaymentProviderLogo provider="flutterwave" /><strong>₦1,500</strong></div>
                    <div className="journey-status-row">
                      <ShieldCheck size={19} aria-hidden="true" />
                      <div><b>Awaiting confirmation</b><span>Swint' checks Flutterwave's response before marking this paid.</span></div>
                    </div>
                    <div className="journey-provider-foot"><Check size={14} aria-hidden="true" />Secure provider checkout</div>
                  </li>
                </ul>
              </div>
            )}
            {activeStep === 2 && (
              <div className="journey-screen-body journey-receipt">
                <div className="journey-receipt-heading">
                  <div><ReceiptText size={17} aria-hidden="true" /><span>PAYMENT RECEIPT</span></div>
                  <span className="journey-paid"><CircleCheck size={14} aria-hidden="true" />Paid</span>
                </div>
                <b className="journey-receipt-item">Course handout</b>
                <span className="journey-receipt-course">GST 111 · General Studies</span>
                <div className="journey-receipt-total"><span>Amount paid</span><strong>₦1,500</strong></div>
                <div className="journey-reference"><span>Reference · SW-8F2A1C</span><Copy size={14} aria-hidden="true" /></div>
                <div className="journey-verified"><ShieldCheck size={14} aria-hidden="true" />Verified by Swint'</div>
              </div>
            )}
            <span className="journey-disclaimer">Sample data · no payment is made</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  const { settings } = useSiteSettings();
  const { user, profile, ready, needsOnboarding } = useAuth();
  const [isScrolled, setIsScrolled] = useState(() => window.scrollY > 0);
  const accountPath = user
    ? !user.emailVerified ? '/verify-email' : needsOnboarding ? '/onboarding' : '/dashboard'
    : '';
  const accountLabel = profile?.role === 'super_admin' ? 'Admin portal' : 'My account';
  const [testimonials, setTestimonials] = useState([]);
  const [testimonialsError, setTestimonialsError] = useState('');
  const [institutions, setInstitutions] = useState([]);
  const [activeTestimonial, setActiveTestimonial] = useState(0);
  const [testimonialDirection, setTestimonialDirection] = useState('next');

  useEffect(() => {
    const updateScrollState = () => setIsScrolled(window.scrollY > 0);
    window.addEventListener('scroll', updateScrollState, { passive: true });
    updateScrollState();
    return () => window.removeEventListener('scroll', updateScrollState);
  }, []);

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

  useEffect(() => {
    let active = true;
    sb.rpc('featured_institutions').then(({ data, error }) => {
      if (!active) return;
      if (error) {
        console.error('Could not load featured institutions:', error);
        setInstitutions([]);
      } else {
        setInstitutions(data || []);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setActiveTestimonial((index) => Math.min(index, Math.max(testimonials.length - 1, 0)));
  }, [testimonials.length]);

  const selectTestimonial = (index) => {
    setTestimonialDirection(index < activeTestimonial ? 'previous' : 'next');
    setActiveTestimonial(index);
  };
  const moveTestimonial = (offset) => {
    if (!testimonials.length) return;
    setTestimonialDirection(offset < 0 ? 'previous' : 'next');
    setActiveTestimonial((index) => (index + offset + testimonials.length) % testimonials.length);
  };

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return undefined;
    const landing = document.querySelector('.landing-page');
    if (!landing) return undefined;
    landing.classList.add('reveal-ready');
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle('is-visible', entry.isIntersecting);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });
    const targets = landing.querySelectorAll('[data-reveal]');
    targets.forEach((target) => observer.observe(target));
    return () => {
      observer.disconnect();
      landing.classList.remove('reveal-ready');
    };
  }, []);

  const banks = [...new Set((settings.banks || []).filter((name) => bankLogos[name]))];

  return (
    <div className={`landing-page${settings.ambientAudioEnabled ? ' ambient-audio-enabled' : ''}`}>
      <header className="wrap nav">
        <Logo animated scrolled={isScrolled} />
        <AmbientAudioToggle className="landing-audio-control" />
        <HamburgerMenu label="Open main menu" className="landing-menu">
          <nav className="menu-items" aria-label="Main navigation">
            <a className="menu-item" href="#how"><ExternalLink size={18} aria-hidden="true" />How it works</a>
            <a className="menu-item" href="#spaces"><ExternalLink size={18} aria-hidden="true" />Who it is for</a>
            {ready && user ? (
              <Link to={accountPath} className="menu-item"><LayoutDashboard size={18} aria-hidden="true" />{accountLabel}</Link>
            ) : (
              <>
                <Link to="/login" className="menu-item"><LogIn size={18} aria-hidden="true" />Log in</Link>
                <Link to="/signup" className="menu-item"><UserPlus size={18} aria-hidden="true" />Sign up</Link>
              </>
            )}
          </nav>
        </HamburgerMenu>
      </header>

      <main>
        <section className="wrap hero" data-reveal>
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
            <a className="hero-preview-link" href="#preview">View payment preview <span aria-hidden="true">↓</span></a>
          </div>
          <div className="hero-art">
            <img
              src={settings.illustrations.landing}
              alt="Swint' student mascot using a laptop beside a successful payment."
              width="1152"
              height="768"
            />
          </div>
        </section>

        {settings.banksEnabled && (institutions.length > 0 || banks.length > 0) && (
          <section className="bank-section" aria-label="Nigerian banks, payment providers and campus partners" data-reveal>
            <div className="wrap bank-intro">
              <h2>Universities, Polytechnics and campus payment methods<br></br> students trust.</h2>
              <p>See participating institutions and the familiar payment options available across campus.</p>
            </div>
            {institutions.length >= 7 ? (
              <>
                <InstitutionTickerRow institutions={institutions} />
                <TickerRow names={banks} reverse />
              </>
            ) : (
              <>
                <MixedTickerRow institutions={institutions} banks={banks} />
                <MixedTickerRow institutions={institutions} banks={banks} reverse />
              </>
            )}
          </section>
        )}

        <section id="how" className="wrap section" data-reveal>
          <h2>How a payment works</h2>
          <ul className="steps">
            {steps.map(([title, description]) => (
              <li key={title}>
                <div><h3>{title}</h3><p>{description}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <PaymentJourneyPreview />

        <section id="spaces" className="wrap section spaces" data-reveal>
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

        <section id="stories" className="wrap section testimonials" data-reveal>
          <p className="eyebrow">CAMPUS STORIES</p>
          <h2>Real voices. Real campus experiences.</h2>
          {testimonialsError ? <p className="error" role="status">{testimonialsError}</p> : testimonials.length ? (
            <div className="testimonial-carousel" aria-label="Campus stories">
              <div className="testimonial-stage">
                <TestimonialStory
                  key={testimonials[activeTestimonial].id}
                  testimonial={testimonials[activeTestimonial]}
                  index={activeTestimonial}
                  direction={testimonialDirection}
                />
              </div>
              <nav className="testimonial-controls" aria-label="Testimonial navigation">
                <button className="testimonial-arrow" type="button" aria-label="Previous story" onClick={() => moveTestimonial(-1)}>
                  <ArrowLeft size={18} aria-hidden="true" />
                </button>
                <div className="testimonial-pagination" role="group" aria-label="Choose a story">
                  {testimonials.map((testimonial, index) => (
                    <button
                      className={`testimonial-dot${index === activeTestimonial ? ' is-active' : ''}`}
                      key={testimonial.id}
                      type="button"
                      aria-label={`Show story ${index + 1}`}
                      aria-current={index === activeTestimonial ? 'true' : undefined}
                      onClick={() => selectTestimonial(index)}
                    />
                  ))}
                  <span className="testimonial-count" aria-live="polite">
                    {String(activeTestimonial + 1).padStart(2, '0')} / {String(testimonials.length).padStart(2, '0')}
                  </span>
                </div>
                <button className="testimonial-arrow" type="button" aria-label="Next story" onClick={() => moveTestimonial(1)}>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </nav>
            </div>
          ) : (
            <p className="testimonial-empty">We’re building Swint' alongside students and lecturers. Their real stories will appear here when they’re ready to share them.</p>
          )}
        </section>

        <section className="wrap cta-band" data-reveal>
          <h2>Ready for your first payment?</h2>
          <Link to="/signup" className="btn btn-gold">Create an account</Link>
        </section>
      </main>
      <Footer />
    </div>
  );
}
