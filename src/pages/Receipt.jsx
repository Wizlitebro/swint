import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { sb } from '../supabase';
import { fn, publicFn } from '../api';
import { naira } from '../components/DashShell.jsx';
import Logo from '../components/Logo.jsx';
import { useAuth } from '../auth.jsx';
import FancySelect from '../components/FancySelect.jsx';

const OFFLINE_RECEIPT_PREFIX = 'swint:offline-receipt:';
const OFFLINE_RECEIPT_LIMIT = 25;

function toHexColor(value, fallback = '#120d1d') {
  const v = (value || '').trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) return v;
  const nums = v.match(/\d+/g);
  if (nums && nums.length >= 3) {
    return (
      '#' +
      nums
        .slice(0, 3)
        .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
        .join('')
    );
  }
  return fallback;
}

async function qrWithLogo(value) {
  const width = 400;
  const rawDark = getComputedStyle(document.documentElement).getPropertyValue('--plum');
  const dark = toHexColor(rawDark, '#120d1d');
  const qrData = await QRCode.toDataURL(value, {
    errorCorrectionLevel: 'H',
    margin: 0,
    width,
    color: { dark, light: '#ffffff' },
  });
  const [qrImage, logo] = await Promise.all([
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not load the QR code image.'));
      image.src = qrData;
    }),
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not load Swint' logo for the receipt QR code."));
      image.src = '/favicon.svg';
    }),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = width;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the branded receipt QR code.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, width);
  context.drawImage(qrImage, 0, 0, width, width);
  const pad = width * 0.085;
  const patternSize = width * 0.14;
  const innerSize = width * 0.062;
  context.fillStyle = dark;
  context.strokeStyle = '#ffffff';
  context.lineWidth = width * 0.012;
  const corners = [
    { x: pad, y: pad },
    { x: width - pad - patternSize, y: pad },
    { x: pad, y: width - pad - patternSize },
  ];
  for (const { x, y } of corners) {
    context.strokeRect(x, y, patternSize, patternSize);
    context.stroke();
    context.fillRect(x + (patternSize - innerSize) / 2, y + (patternSize - innerSize) / 2, innerSize, innerSize);
    context.fill();
  }
  const logoSize = width * 0.185;
  context.beginPath();
  context.arc(width / 2, width / 2, logoSize / 2 + width * 0.018, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();
  context.drawImage(logo, width / 2 - logoSize / 2.6, width / 2 - logoSize / 2.6, logoSize / 1.3, logoSize / 1.3);
  return canvas.toDataURL('image/png');
}

function readOfflineReceipt(id, ownerUid) {
  if (!ownerUid) return null;
  const raw = localStorage.getItem(`${OFFLINE_RECEIPT_PREFIX}${id}`);
  if (!raw) return null;
  const snapshot = JSON.parse(raw);
  if (snapshot.ownerUid !== ownerUid || snapshot.payment?.id !== id || snapshot.payment?.status !== 'success') return null;
  return snapshot;
}

function saveOfflineReceipt(payment, ownerUid) {
  if (!ownerUid) return;
  const key = `${OFFLINE_RECEIPT_PREFIX}${payment.id}`;
  const existing = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const storedKey = localStorage.key(index);
    if (!storedKey?.startsWith(OFFLINE_RECEIPT_PREFIX) || storedKey === key) continue;
    let savedAt = 0;
    try {
      savedAt = Number(JSON.parse(localStorage.getItem(storedKey)).savedAt) || 0;
    } catch (error) {
      console.warn('Could not read the timestamp for a saved offline receipt:', error);
    }
    existing.push({ key: storedKey, savedAt });
  }
  existing.sort((first, second) => first.savedAt - second.savedAt);
  while (existing.length >= OFFLINE_RECEIPT_LIMIT) {
    localStorage.removeItem(existing.shift().key);
  }
  localStorage.setItem(key, JSON.stringify({ ownerUid, savedAt: Date.now(), payment }));
}

export default function Receipt({ shared = false }) {
  const { id, token } = useParams();
  const { user } = useAuth();
  const [online, setOnline] = useState(navigator.onLine);
  const [p, setP] = useState(null);
  const [paymentError, setPaymentError] = useState('');
  const [offlineReceipt, setOfflineReceipt] = useState(false);
  const [offlineSavedAt, setOfflineSavedAt] = useState(null);
  const [offlineCacheError, setOfflineCacheError] = useState('');
  const [qr, setQr] = useState('');
  const [left, setLeft] = useState(30);
  const [err, setErr] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [qrRetry, setQrRetry] = useState(0);
  const [referenceCopied, setReferenceCopied] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [shareError, setShareError] = useState('');

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  useEffect(() => {
    if (!shared) return undefined;
    const previousTitle = document.title;
    const existingRobots = document.querySelector('meta[name="robots"]');
    const previousRobotsContent = existingRobots?.content;
    const robotsMeta = existingRobots || document.createElement('meta');
    robotsMeta.name = 'robots';
    robotsMeta.content = 'noindex, nofollow, noarchive';
    if (!existingRobots) document.head.appendChild(robotsMeta);
    document.title = "Shared Swint' payment receipt";
    return () => {
      document.title = previousTitle;
      if (existingRobots) robotsMeta.content = previousRobotsContent;
      else robotsMeta.remove();
    };
  }, [shared]);

  useEffect(() => {
    let active = true;
    setP(null);
    setPaymentError('');
    setOfflineReceipt(false);
    setOfflineSavedAt(null);
    setOfflineCacheError('');
    if (shared) {
      publicFn('receipt-share-view', { token })
        .then(({ receipt }) => {
          if (active) setP(receipt);
        })
        .catch((error) => {
          if (active) setPaymentError(`Could not load this shared receipt: ${error.message}`);
        });
      return () => { active = false; };
    }
    const showCachedReceipt = () => {
      const cached = readOfflineReceipt(id, user?.uid);
      if (!cached) return false;
      setP(cached.payment);
      setOfflineReceipt(true);
      setOfflineSavedAt(cached.savedAt);
      return true;
    };
    if (!online) {
      try {
        if (!showCachedReceipt()) {
          setPaymentError('You are offline and this receipt has not been saved on this device yet.');
        }
      } catch (error) {
        setPaymentError(`Could not read the saved offline receipt: ${error.message}`);
      }
      return () => { active = false; };
    }
    sb.from('payments')
      .select('id,tx_code,status,total_kobo,amount_kobo,payer_name,paid_at,provider,item:items(title,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        if (!data) {
          setPaymentError('We could not find this receipt.');
          return;
        }
        setP(data);
        if (data.status === 'success' && user?.uid) {
          try {
            saveOfflineReceipt(data, user.uid);
          } catch (cacheError) {
            console.error('Could not save an offline receipt copy:', cacheError);
            setOfflineCacheError(cacheError.message);
          }
        }
      })
      .catch((error) => {
        if (!active) return;
        try {
          if (showCachedReceipt()) return;
        } catch (cacheError) {
          setPaymentError(`Could not load this receipt: ${error.message}. Could not read its saved offline copy: ${cacheError.message}`);
          return;
        }
        setPaymentError(`Could not load this receipt: ${error.message}. No saved offline copy is available for this account.`);
      });
    return () => { active = false; };
  }, [id, online, shared, token, user?.uid]);

  useEffect(() => {
    if (p?.status !== 'success') return;
    if (offlineReceipt) {
      setQr('');
      setLeft(0);
      setErr('');
      return;
    }
    let stop = false;
    let inFlight = false;
    let expiresAt = 0;
    let retrying = false;
    let timer;
    const refresh = async () => {
      if (stop || document.visibilityState === 'hidden' || inFlight) return;
      inFlight = true;
      setQrBusy(true);
      try {
        const result = shared
          ? await publicFn('qr-token', { share_token: token })
          : await fn('qr-token', { payment_id: id });
        const tokenExpiresAt = Number(result.expires_at) || Date.now() + 30000;
        const image = await qrWithLogo(`${window.location.origin}/verify?t=${result.token}`);
        if (tokenExpiresAt <= Date.now()) throw new Error('The QR code expired while loading. Refreshing it now.');
        if (!stop) {
          expiresAt = tokenExpiresAt;
          retrying = false;
          setQr(image);
          setLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
          setErr('');
        }
      } catch (error) {
        if (!stop) {
          retrying = true;
          setErr(error.message);
          if (expiresAt <= Date.now()) {
            setQr('');
            setLeft(0);
          }
        }
      } finally {
        inFlight = false;
        if (!stop) {
          setQrBusy(false);
          clearTimeout(timer);
          if (document.visibilityState === 'visible') {
            const delay = retrying
              ? 5000
              : expiresAt > Date.now() ? Math.max(1000, expiresAt - Date.now() - 10000) : 5000;
            timer = setTimeout(refresh, delay);
          }
        }
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(timer);
      } else if (expiresAt <= Date.now() + 15000) {
        refresh();
      }
    };
    const countdown = setInterval(() => {
      if (!expiresAt) return;
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) setQr('');
    }, 1000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    refresh();
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(countdown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [p?.status, id, qrRetry, shared, token, offlineReceipt]);

  const copyReference = async () => {
    setShareError('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(p.tx_code);
      setReferenceCopied(true);
    } catch (error) {
      setShareError(`Could not copy the transaction reference: ${error.message}`);
    }
  };

  const copyShareLink = async () => {
    setShareError('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(shareUrl);
      setShareMessage('Share link copied.');
    } catch (error) {
      setShareError(`Could not copy the share link: ${error.message}`);
    }
  };

  const shareReceipt = async () => {
    setShareBusy(true);
    setShareError('');
    setShareMessage('');
    try {
      const { token: shareToken } = await fn('receipt-share', { action: 'create', payment_id: id });
      const url = new URL(`/shared-receipt/${shareToken}`, window.location.origin).href;
      setShareUrl(url);
      if (navigator.share) {
        try {
          await navigator.share({ title: "Swint' payment receipt", text: 'View my verified payment receipt.', url });
          setShareMessage('Receipt link shared.');
        } catch (error) {
          if (error.name === 'AbortError') setShareMessage('Share link is ready below. Sharing was cancelled.');
          else throw error;
        }
      } else {
        try {
          if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
          await navigator.clipboard.writeText(url);
          setShareMessage('Share link copied.');
        } catch {
          setShareMessage('Share link created. Copy it from the field below.');
        }
      }
    } catch (error) {
      setShareError(`Could not create a share link: ${error.message}`);
    } finally {
      setShareBusy(false);
    }
  };

  const disableShareLinks = async () => {
    if (!window.confirm('Disable every public share link for this receipt? Anyone using an old link will lose access.')) return;
    setShareBusy(true);
    setShareError('');
    setShareMessage('');
    try {
      await fn('receipt-share', { action: 'revoke', payment_id: id });
      setShareUrl('');
      setShareMessage('All public share links for this receipt are disabled.');
    } catch (error) {
      setShareError(`Could not disable the share links: ${error.message}`);
    } finally {
      setShareBusy(false);
    }
  };

  if (paymentError) {
    return <main className="wrap" style={{ padding: '4rem 0' }}><p className="error" role="alert">{paymentError}</p><Link to={shared ? '/' : '/student'}>{shared ? 'Back to Swint' : 'Back to dashboard'}</Link></main>;
  }
  if (!p) return <main className="wrap" style={{ padding: '4rem 0' }}>Loading...</main>;
  if (p.status !== 'success') {
    return (
      <main className="wrap" style={{ padding: '4rem 0' }}>
        <p>This payment has not been confirmed yet.</p>
        <Link to={shared ? '/' : '/student'}>{shared ? 'Back to Swint' : 'Back'}</Link>
      </main>
    );
  }

  const academicPath = [
    p.item?.programme?.department?.school?.short_name || p.item?.programme?.department?.school?.name,
    p.item?.programme?.department?.academic_unit?.name,
    p.item?.programme?.department?.name,
    p.item?.programme?.name,
    p.item?.cohort?.name,
  ].filter(Boolean).join(' · ');

  return (
    <main className="receipt-page">
      <header className="receipt-header">
        <div className="receipt-seal">
          <div className="seal-circle">
            <span className="seal-check">✓</span>
          </div>
          <h2>Settlement Complete</h2>
          <p className="receipt-status">Payment confirmed · Verified by {p.provider === 'paystack' ? 'Paystack' : 'OPay'}</p>
        </div>
      </header>
      <div className="wrap receipt-page-inner">
        <header className="page-top">
          <Logo />
          <Link to={shared ? '/' : '/student'} className="btn btn-ghost btn-sm">{shared ? 'Visit Swint' : 'My dashboard'}</Link>
        </header>

        {offlineReceipt && (
          <p className="offline-receipt-notice" role="status">
            Saved on this device{offlineSavedAt ? ` on ${new Date(offlineSavedAt).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}. This is the last confirmed copy; live verification requires an internet connection.
          </p>
        )}
        {!shared && !offlineReceipt && p.status === 'success' && !offlineCacheError && (
          <p className="offline-receipt-notice" role="status">This receipt and transaction reference are saved on this device for offline viewing.</p>
        )}
        {offlineCacheError && <p className="note" role="status">Could not save an offline copy of this receipt: {offlineCacheError}</p>}
        {shared && <p className="shared-receipt-notice">Shared receipt: anyone with this link can view the full receipt and its live verification QR.</p>}
        <article className="receipt-card">
          <div className="receipt-card-inner">
            <div className="receipt-brand">
              <span className="receipt-type">Swint' Payment Receipt</span>
              <span className="receipt-id">{p.tx_code}</span>
            </div>

            <div className="receipt-item">
              <div className="item-icon">💳</div>
              <div className="item-details">
                <div className="item-title">{p.item?.title}</div>
                <div className="item-subtitle">{p.item?.course ? `${p.item.course.code} · ${p.item.course.title}` : 'Campus dues payment'}</div>
              </div>
              <div className="item-amount">{naira(p.total_kobo)}</div>
            </div>

            <div className="receipt-divider"></div>

            <div className="receipt-row">
              <span className="row-label">Paid by</span>
              <span className="row-value">{p.payer_name}</span>
            </div>
            <div className="receipt-row">
              <span className="row-label">Paid to</span>
              <span className="row-value">{p.item?.payee_name}</span>
            </div>
            <div className="receipt-row">
              <span className="row-label">Date</span>
              <span className="row-value">{new Date(p.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
            </div>
            <div className="receipt-row">
              <span className="row-label">Method</span>
              <span className="row-value">{p.provider === 'paystack' ? 'Paystack' : 'OPay'}</span>
            </div>
            {academicPath && (
              <div className="receipt-row">
                <span className="row-label">Academic group</span>
                <span className="row-value">{academicPath}</span>
              </div>
            )}
            {p.item?.course?.lecturer_name && (
              <div className="receipt-row">
                <span className="row-label">Lecturer</span>
                <span className="row-value">{p.item.course.lecturer_name}</span>
              </div>
            )}

            <div className="receipt-divider"></div>

            <div className="receipt-total-row">
              <span className="total-label">Total paid</span>
              <span className="total-amount">{naira(p.total_kobo)}</span>
            </div>

            <div className="receipt-qr-section">
              <div className="qr-with-corners" aria-label="Receipt QR code">
                {offlineReceipt
                  ? <div className="qr-img qr-placeholder" role="status">Live QR needs internet</div>
                  : qr
                  ? <img className="qr-img" src={qr} alt={`Receipt QR code, valid for ${left} more seconds`} />
                  : <div className="qr-img qr-placeholder" role="status">{qrBusy ? 'Refreshing code…' : 'QR code unavailable'}</div>}
              </div>
              <div className="qr-info">
                <span className="ring" aria-label={offlineReceipt ? 'Offline receipt copy' : `Refreshes in ${left} seconds`}><b>{offlineReceipt ? '—' : `${left}s`}</b></span>
                <p className="qr-note">{offlineReceipt ? 'Your transaction reference is available offline. Reconnect to load a live verification code.' : 'Show this live code to verify your payment. It refreshes automatically.'}</p>
                {!offlineReceipt && err && <button className="btn btn-ghost btn-sm" type="button" onClick={() => setQrRetry((attempt) => attempt + 1)} disabled={qrBusy}>Refresh code</button>}
              </div>
            </div>

            <div className="receipt-copy-section">
              <span className="copy-label">Transaction ID</span>
              <div className="copy-value">
                <span className="mono">{p.tx_code}</span>
                {!shared && (
                  <button className="copy-reference-button" type="button" onClick={copyReference}
                    aria-label={referenceCopied ? 'Transaction reference copied' : 'Copy transaction reference'}
                    title={referenceCopied ? 'Copied' : 'Copy transaction reference'}>
                    {referenceCopied ? (
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
                    ) : (
                      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </article>
        {!shared && (
          <section className="receipt-actions">
            <button className="btn btn-outline" type="button" onClick={() => window.print()}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19 8H5c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-6h-2v6h-4v-6h2v6c0 1.1-.9 2-2 2H5c-1.1 0-2-.9-2-2v-6c0-1.1.9-2 2-2h2V2h6v6z" /><path d="M16 14H4v-4h12v4z" /></svg>
              Print receipt
            </button>
            <button className="btn btn-primary" type="button" onClick={shareReceipt} disabled={shareBusy || offlineReceipt}>
              {shareBusy ? 'Preparing link…' : 'Share receipt'}
            </button>
          </section>
        )}

        {!shared && err && <p className="error" role="alert">{err}</p>}
        {!shared && <Link to="/student" className="btn btn-primary receipt-dashboard-link mt-4">Back to my dashboard</Link>}
      </div>
      <p className="receipt-back-link"><Link to={shared ? '/' : '/student'}>{shared ? 'Back to Swint' : 'Back to my items'}</Link></p>
    </main>
  );
}