import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { BookOpen, Printer, Share2 } from 'lucide-react';
import { sb } from '../supabase';
import { fn, publicFn } from '../api';
import { naira } from '../components/DashShell.jsx';
import PaymentProviderLogo from '../components/PaymentProviderLogo.jsx';
import Logo from '../components/Logo.jsx';
import { useAuth } from '../auth.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import CaptureProtection from '../components/CaptureProtection.jsx';
import RefreshExperience from '../components/RefreshExperience.jsx';

const OFFLINE_RECEIPT_PREFIX = 'swint:offline-receipt:';
const OFFLINE_RECEIPT_LIMIT = 25;

function toHexColor(value, fallback = '#120d1d') {
  const v = (value || '').trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) {
    if (v.length === 4) {
      return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`.toLowerCase();
    }
    return v.toLowerCase();
  }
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

function relativeLuminance(hex) {
  const clean = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => {
    const srgb = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${src}`));
    image.src = src;
  });
}

async function qrWithLogo(value) {
  const rawDark = getComputedStyle(document.documentElement).getPropertyValue('--plum');
  const candidateDark = toHexColor(rawDark, '#120d1d');
  // Guarantee high module-to-white contrast regardless of active institution theme.
  const dark = relativeLuminance(candidateDark) <= 0.14 ? candidateDark : '#120d1d';

  const qrMatrix = QRCode.create(value, { errorCorrectionLevel: 'H' });
  const moduleCount = qrMatrix.modules.size;
  const quietModules = 5;
  const totalModules = moduleCount + quietModules * 2;
  const modulePx = Math.max(10, Math.ceil(640 / totalModules));
  const canvasSize = totalModules * modulePx;

  const canvas = document.createElement('canvas');
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the branded receipt QR code.');

  // Solid white background ensures an unobstructed quiet zone around all four edges.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvasSize, canvasSize);

  const finderPositions = [
    { row: 0, col: 0 },
    { row: 0, col: moduleCount - 7 },
    { row: moduleCount - 7, col: 0 },
  ];
  const inFinderZone = (row, col) => finderPositions.some(({ row: startRow, col: startCol }) => (
    row >= startRow - 1 && row <= startRow + 7
    && col >= startCol - 1 && col <= startCol + 7
  ));

  context.fillStyle = dark;
  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qrMatrix.modules.get(row, col) || inFinderZone(row, col)) continue;
      const centerX = (col + quietModules + 0.5) * modulePx;
      const centerY = (row + quietModules + 0.5) * modulePx;
      context.beginPath();
      context.arc(centerX, centerY, modulePx * 0.39, 0, Math.PI * 2);
      context.fill();
    }
  }

  const drawRoundedSquare = (x, y, size, radius, color) => {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + size, y, x + size, y + size, radius);
    context.arcTo(x + size, y + size, x, y + size, radius);
    context.arcTo(x, y + size, x, y, radius);
    context.arcTo(x, y, x + size, y, radius);
    context.closePath();
    context.fillStyle = color;
    context.fill();
  };
  for (const { row, col } of finderPositions) {
    const x = (col + quietModules) * modulePx;
    const y = (row + quietModules) * modulePx;
    drawRoundedSquare(x, y, modulePx * 7, modulePx * 0.9, dark);
    drawRoundedSquare(x + modulePx, y + modulePx, modulePx * 5, modulePx * 0.65, '#ffffff');
    drawRoundedSquare(x + modulePx * 2, y + modulePx * 2, modulePx * 3, modulePx * 0.42, dark);
  }

  const logo = await loadImage('/favicon.png');
  const matrixPx = moduleCount * modulePx;
  const clearRadius = Math.floor(matrixPx * 0.075);
  const center = canvasSize / 2;
  context.beginPath();
  context.arc(center, center, clearRadius, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();

  const logoDrawSize = Math.floor(clearRadius * 1.55);
  context.drawImage(
    logo,
    center - logoDrawSize / 2,
    center - logoDrawSize / 2,
    logoDrawSize,
    logoDrawSize
  );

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
  const { user, profile } = useAuth();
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
  const [confirmDisableShare, setConfirmDisableShare] = useState(false);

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
      .select('id,tx_code,status,total_kobo,amount_kobo,fee_kobo,swint_fee_displayed_kobo,vat_gross_up_kobo,split_commission_kobo,who_pays_swint_fee,estimated_gateway_fee_kobo,payer_name,payer_identifier,paid_at,provider,item:items(title,image_urls,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))')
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
    const paymentChannel = sb
      .channel(`receipt-live:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: `id=eq.${id}` }, () => {
        sb.from('payments')
          .select('id,tx_code,status,total_kobo,amount_kobo,fee_kobo,swint_fee_displayed_kobo,vat_gross_up_kobo,split_commission_kobo,who_pays_swint_fee,estimated_gateway_fee_kobo,payer_name,payer_identifier,paid_at,provider,item:items(title,image_urls,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))')
          .eq('id', id)
          .maybeSingle()
          .then(({ data, error }) => {
            if (!active || error) return;
            if (data) setP(data);
          });
      })
      .subscribe();
    return () => { active = false; sb.removeChannel(paymentChannel); };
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

  useEffect(() => {
    if (!referenceCopied) return undefined;
    const timer = setTimeout(() => setReferenceCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [referenceCopied]);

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
    setShareBusy(true);
    setShareError('');
    setShareMessage('');
    try {
      await fn('receipt-share', { action: 'revoke', payment_id: id });
      setShareUrl('');
      setShareMessage('All public share links for this receipt are disabled.');
      setConfirmDisableShare(false);
    } catch (error) {
      setShareError(`Could not disable the share links: ${error.message}`);
      setConfirmDisableShare(false);
    } finally {
      setShareBusy(false);
    }
  };

  if (paymentError) {
    return (
      <main className="wrap receipt-state-page">
        <p className="error" role="alert">{paymentError}</p>
        <Link to={shared ? '/' : '/student'}>{shared ? "Back to Swint'" : 'Back to dashboard'}</Link>
      </main>
    );
  }
  if (!p) return <RefreshExperience label="Loading payment receipt" />;
  if (p.status !== 'success') {
    return (
      <main className="wrap receipt-state-page">
        <p>This payment has not been confirmed yet.</p>
        <Link to={shared ? '/' : '/student'}>{shared ? "Back to Swint'" : 'Back'}</Link>
      </main>
    );
  }

  const rawAcademicParts = [
    p.item?.programme?.department?.school?.short_name || p.item?.programme?.department?.school?.name,
    p.item?.programme?.department?.academic_unit?.name,
    p.item?.programme?.department?.name,
    p.item?.programme?.name,
    p.item?.cohort?.name,
  ].filter(Boolean);
  const academicParts = rawAcademicParts.filter(
    (part, index, list) => index === 0 || part.trim().toLowerCase() !== list[index - 1].trim().toLowerCase()
  );

  const payeeName = p.item?.payee_name?.trim() || '';
  const lecturerName = p.item?.course?.lecturer_name?.trim() || '';
  const paidToDisplay = payeeName || lecturerName;
  const showLecturer = Boolean(
    lecturerName && payeeName && lecturerName.toLowerCase() !== payeeName.toLowerCase()
  );
  const itemImage = p.item?.image_urls?.[0];
  const payerProviderFee = Number(p.estimated_gateway_fee_kobo || 0);
  const displayedSwintFee = Number(p.swint_fee_displayed_kobo ?? p.fee_kobo ?? 0);
  const legacyPayerSwintFee = Math.min(
    displayedSwintFee,
    Math.max(0, Number(p.total_kobo || 0) - Number(p.amount_kobo || 0) - payerProviderFee),
  );
  const payerSwintFee = p.who_pays_swint_fee === 'payer'
    ? displayedSwintFee
    : p.who_pays_swint_fee === 'payee' ? 0 : legacyPayerSwintFee;
  const payerVatGrossUp = p.who_pays_swint_fee === 'payer'
    ? Number(p.vat_gross_up_kobo || 0)
    : p.who_pays_swint_fee == null && p.provider === 'flutterwave' && payerSwintFee > 0
      ? Math.max(0, Number(p.split_commission_kobo || 0) - displayedSwintFee)
      : 0;
  const flutterwaveCustomerFee = p.provider === 'flutterwave' ? payerProviderFee : 0;
  const studentTotalKobo = Number(p.total_kobo || 0) + flutterwaveCustomerFee;

  return (
    <CaptureProtection label={p.payer_name || p.tx_code} className="receipt-capture-protected">
    <main className={`receipt-page${shared ? ' receipt-page--shared' : ''}`}>
      <div className="wrap receipt-page-inner">
        <header className="page-top">
          <Logo />
          <Link to={shared ? '/' : '/student'} className="btn btn-ghost btn-sm">{shared ? "Visit Swint'" : 'My dashboard'}</Link>
        </header>

        <header className="receipt-header">
          <div className="receipt-seal">
            <div className="seal-circle" aria-hidden="true">
              <span className="seal-check">✓</span>
            </div>
            <div className="receipt-seal-copy">
              <h2>Settlement Complete</h2>
              <p className="receipt-status">Payment confirmed · Verified by <PaymentProviderLogo provider={p.provider} className="payment-provider-logo--compact" /></p>
            </div>
          </div>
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
        {shared && <p className="shared-receipt-notice">View-only shared receipt. Transaction reference actions are disabled for viewers.</p>}

        <article className="receipt-card">
          <div className="receipt-card-inner receipt-card-layout">
            <div className="receipt-details-pane">
              <div className="receipt-brand">
                <span className="receipt-type">Swint' Payment Receipt</span>
                <span className="receipt-status-badge">Confirmed</span>
              </div>

              <div className="receipt-item">
                <div className="receipt-item-image">
                  {itemImage
                    ? <img src={itemImage} alt={`${p.item?.title || 'Payment item'} image`} />
                    : <BookOpen size={22} aria-hidden="true" />}
                </div>
                <div className="item-details">
                  <div className="item-title">{p.item?.title}</div>
                  <div className="item-subtitle">{p.item?.course ? `${p.item.course.code} · ${p.item.course.title}` : 'Campus dues payment'}</div>
                </div>
                <div className="item-amount" style={{ color: 'rgb(var(--receipt-amount-color))', WebkitTextFillColor: 'rgb(var(--receipt-amount-color))' }}>{naira(studentTotalKobo)}</div>
              </div>

              <div className="receipt-divider"></div>

              <div className="receipt-rows">
                <div className="receipt-row">
                  <span className="row-label">Item price</span>
                  <span className="row-value currency">{naira(p.amount_kobo)}</span>
                </div>
                {payerSwintFee > 0 && (
                  <div className="receipt-row">
                    <span className="row-label">Swint' fee</span>
                    <span className="row-value currency">{naira(payerSwintFee)}</span>
                  </div>
                )}
                {payerVatGrossUp > 0 && (
                  <div className="receipt-row">
                    <span className="row-label">VAT gross-up</span>
                    <span className="row-value currency">{naira(payerVatGrossUp)}</span>
                  </div>
                )}
                {payerProviderFee > 0 && (
                  <div className="receipt-row">
                    <span className="row-label">{p.provider === 'flutterwave' ? 'Flutterwave gateway fee' : 'Estimated provider fee'}</span>
                    <span className="row-value currency">{naira(payerProviderFee)}</span>
                  </div>
                )}
                <div className="receipt-row">
                  <span className="row-label">Paid by</span>
                  <span className="row-value">{p.payer_name}</span>
                </div>
                {!shared && (p.payer_identifier || profile?.matric_number) && (
                  <div className="receipt-row">
                    <span className="row-label">Matric / application number</span>
                    <span className="row-value">{p.payer_identifier || profile.matric_number}</span>
                  </div>
                )}
                {paidToDisplay && (
                  <div className="receipt-row">
                    <span className="row-label">Paid to</span>
                    <span className="row-value">{paidToDisplay}</span>
                  </div>
                )}
                {showLecturer && (
                  <div className="receipt-row">
                    <span className="row-label">Lecturer</span>
                    <span className="row-value">{lecturerName}</span>
                  </div>
                )}
                <div className="receipt-row">
                  <span className="row-label">Date</span>
                  <span className="row-value">{new Date(p.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </div>
                <div className="receipt-row">
                  <span className="row-label">Method</span>
                  <span className="row-value receipt-provider-value"><PaymentProviderLogo provider={p.provider} /></span>
                </div>
                {academicParts.length > 0 && (
                  <div className="receipt-row receipt-row--academic">
                    <span className="row-label">Academic group</span>
                    <div className="row-value academic-group-list">
                      {academicParts.map((part, index) => (
                        <span className="academic-group-item" key={`${index}-${part}`}>{part}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="receipt-total-row">
                <span className="total-label">Total paid</span>
                <span className="total-amount" style={{ color: 'rgb(var(--receipt-amount-color))', WebkitTextFillColor: 'rgb(var(--receipt-amount-color))' }}>{naira(studentTotalKobo)}</span>
              </div>

              <div className="receipt-copy-section">
                <span className="copy-label">Transaction ID</span>
                <div className="copy-value">
                  <span className="mono">{p.tx_code}</span>
                  {!shared && (
                    <button
                      className={`copy-reference-button${referenceCopied ? ' is-copied' : ''}`}
                      type="button"
                      onClick={copyReference}
                      aria-label={referenceCopied ? 'Transaction reference copied' : 'Copy transaction reference'}
                      title={referenceCopied ? 'Copied' : 'Copy transaction reference'}
                    >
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

            <aside className="receipt-qr-section" aria-label="Live receipt verification">
              <div className="qr-quiet-zone" aria-label="Receipt QR code">
                <div className="qr-frame">
                  {offlineReceipt
                    ? <div className="qr-img qr-placeholder" role="status">Live QR needs internet</div>
                    : qr
                    ? <img className="qr-img" src={qr} alt={`Receipt QR code, valid for ${left} more seconds`} />
                    : <div className="qr-img qr-placeholder" role="status">{qrBusy ? 'Refreshing code…' : 'QR code unavailable'}</div>}
                </div>
              </div>
              <div className="qr-info">
                <span className="ring" aria-label={offlineReceipt ? 'Offline receipt copy' : `Refreshes in ${left} seconds`}><b>{offlineReceipt ? '—' : `${left}s`}</b></span>
                <p className="qr-note">{offlineReceipt ? 'Your transaction reference is available offline. Reconnect to load a live verification code.' : 'Show this live code to verify your payment. It refreshes automatically.'}</p>
                {!offlineReceipt && err && (
                  <button className="btn btn-ghost btn-sm qr-refresh-btn" type="button" onClick={() => setQrRetry((attempt) => attempt + 1)} disabled={qrBusy}>
                    Refresh code
                  </button>
                )}
              </div>
            </aside>
          </div>
        </article>

        {!shared && (
          <section className="receipt-actions">
            <button className="btn btn-outline" type="button" onClick={() => window.print()}>
              <Printer size={18} aria-hidden="true" />
              Print receipt
            </button>
            <button className="btn btn-primary" type="button" onClick={shareReceipt} disabled={shareBusy || offlineReceipt}>
              <Share2 size={18} aria-hidden="true" />
              {shareBusy ? 'Preparing link…' : 'Share receipt'}
            </button>
          </section>
        )}

        {!shared && (shareUrl || shareMessage || shareError) && (
          <section className="receipt-share-panel" aria-live="polite">
            {shareMessage && <p className="ok">{shareMessage}</p>}
            {shareError && <p className="error" role="alert">{shareError}</p>}
            {shareUrl && (
              <div className="receipt-share-link">
                <label htmlFor="receipt-share-url">Public share link</label>
                <div>
                  <input
                    id="receipt-share-url"
                    className="input mono"
                    type="text"
                    readOnly
                    value={shareUrl}
                    onFocus={(event) => event.target.select()}
                  />
                  <button className="btn btn-ghost btn-sm" type="button" onClick={copyShareLink}>Copy link</button>
                  <button className="btn btn-ghost btn-sm receipt-revoke-btn" type="button" onClick={() => setConfirmDisableShare(true)} disabled={shareBusy}>Revoke</button>
                </div>
              </div>
            )}
          </section>
        )}

        {shared && shareError && <p className="error receipt-qr-error" role="alert">{shareError}</p>}
        {!shared && err && <p className="error receipt-qr-error" role="alert">{err}</p>}
        {!shared && <Link to="/student" className="btn btn-primary receipt-dashboard-link">Back to my dashboard</Link>}
      </div>
      <p className="receipt-back-link"><Link to={shared ? '/' : '/student'}>{shared ? "Back to Swint'" : 'Back to my items'}</Link></p>
      {!shared && (
        <ConfirmDialog
          open={confirmDisableShare}
          title="Revoke receipt share links?"
          message="Anyone using an existing public link will lose access to this receipt. You can create a new link later."
          confirmLabel="Revoke links"
          busyLabel="Revoking…"
          cancelLabel="Keep links"
          busy={shareBusy}
          onConfirm={disableShareLinks}
          onCancel={() => setConfirmDisableShare(false)}
        />
      )}
    </main>
    </CaptureProtection>
  );
}