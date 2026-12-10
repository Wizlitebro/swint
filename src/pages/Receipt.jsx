import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { sb } from '../supabase';
import { fn } from '../api';
import { naira } from '../components/DashShell.jsx';
import Logo from '../components/Logo.jsx';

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
  const width = 320;
  const rawDark = getComputedStyle(document.documentElement).getPropertyValue('--plum');
  const dark = toHexColor(rawDark, '#120d1d');
  const qrData = await QRCode.toDataURL(value, {
    errorCorrectionLevel: 'H',
    margin: 1,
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
  context.drawImage(qrImage, 0, 0, width, width);
  context.beginPath();
  context.arc(width / 2, width / 2, 30, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();
  context.drawImage(logo, width / 2 - 22, width / 2 - 22, 44, 44);
  return canvas.toDataURL('image/png');
}

export default function Receipt() {
  const { id } = useParams();
  const [p, setP] = useState(null);
  const [paymentError, setPaymentError] = useState('');
  const [qr, setQr] = useState('');
  const [left, setLeft] = useState(30);
  const [err, setErr] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [qrRetry, setQrRetry] = useState(0);

  useEffect(() => {
    let active = true;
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
      })
      .catch((error) => {
        if (active) setPaymentError(`Could not load this receipt: ${error.message}`);
      });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (p?.status !== 'success') return;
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
        const result = await fn('qr-token', { payment_id: id });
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
  }, [p?.status, id, qrRetry]);

  if (paymentError) {
    return <main className="wrap" style={{ padding: '4rem 0' }}><p className="error" role="alert">{paymentError}</p><Link to="/student">Back to dashboard</Link></main>;
  }
  if (!p) return <main className="wrap" style={{ padding: '4rem 0' }}>Loading...</main>;
  if (p.status !== 'success') {
    return (
      <main className="wrap" style={{ padding: '4rem 0' }}>
        <p>This payment has not been confirmed yet.</p>
        <Link to="/student">Back</Link>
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
      <div className="wrap receipt-page-inner">
        <header className="page-top">
          <Logo />
          <Link to="/student" className="btn btn-ghost btn-sm">My dashboard</Link>
        </header>

        <div className="receipt big">
          <div className="receipt-heading">
            <span className="paid bg-success/15 text-success">Payment confirmed</span>
            <h1>Thank you<br />for your payment!</h1>
          </div>

          <div className="receipt-meta">
            <div><span>Payment date</span><b>{new Date(p.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</b></div>
            <div><span>Payment method</span><b>{p.provider === 'paystack' ? 'Paystack' : 'OPay'}</b></div>
          </div>

          <dl>
            <div><dt>Item</dt><dd>{p.item?.title}</dd></div>
            <div><dt>Paid by</dt><dd>{p.payer_name}</dd></div>
            <div><dt>Paid to</dt><dd>{p.item?.payee_name}</dd></div>
            {p.item?.course && (
              <div>
                <dt>Course / lecturer</dt>
                <dd>{p.item.course.code}: {p.item.course.title}{p.item.course.lecturer_name ? ` · ${p.item.course.lecturer_name}` : ''}</dd>
              </div>
            )}
            {academicPath && <div><dt>Academic group</dt><dd>{academicPath}</dd></div>}
            <div><dt>Transaction ID</dt><dd className="mono">{p.tx_code}</dd></div>
          </dl>

          <div className="receipt-total"><span>Total paid</span><b>{naira(p.total_kobo)}</b></div>

          <div className="receipt-qr">
            <div className="qr-bold-shell" aria-label="Receipt QR code">
              {qr
                ? <img className="qr-img" src={qr} alt={`Receipt QR code, valid for ${left} more seconds`} />
                : <div className="qr-img qr-placeholder" role="status">{qrBusy ? 'Refreshing code…' : 'QR code unavailable'}</div>}
            </div>
            <div className="receipt-qr-copy">
              <span className="ring" aria-label={`Refreshes in ${left} seconds`}><b>{left}s</b></span>
              <p>Show this live code to verify your payment. It refreshes automatically.</p>
              {err && <button className="btn btn-ghost btn-sm" type="button" onClick={() => setQrRetry((attempt) => attempt + 1)} disabled={qrBusy}>Refresh code</button>}
            </div>
          </div>

          {err && <p className="error" role="alert">{err}</p>}
          <Link to="/student" className="btn btn-primary receipt-dashboard-link">Back to my dashboard</Link>
        </div>

        <p className="receipt-back-link"><Link to="/student">Back to my items</Link></p>
      </div>
    </main>
  );
}