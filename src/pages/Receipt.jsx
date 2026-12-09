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
  const [qr, setQr] = useState('');
  const [left, setLeft] = useState(30);
  const [err, setErr] = useState('');

  useEffect(() => {
    sb.from('payments')
      .select('id,tx_code,status,total_kobo,paid_at,provider,item:items(title,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setP(data));
  }, [id]);

  useEffect(() => {
    if (p?.status !== 'success') return;
    let stop = false;
    const refresh = async () => {
      try {
        const { token } = await fn('qr-token', { payment_id: id });
        const img = await qrWithLogo(`${window.location.origin}/verify?t=${token}`);
        if (!stop) { setQr(img); setLeft(30); setErr(''); }
      } catch (e) {
        if (!stop) setErr(e.message);
      }
    };
    refresh();
    const r = setInterval(refresh, 30000);
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => { stop = true; clearInterval(r); clearInterval(t); };
  }, [p?.status, id]);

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
    <main className="wrap" style={{ padding: '1.2rem 0 4rem' }}>
      <header className="page-top">
        <Logo />
        <Link to="/" className="btn btn-ghost btn-sm">Back to home</Link>
      </header>

      <div className="receipt big">
        <div className="receipt-top">
          <span className="paid bg-success/15 text-success">Paid</span>
          <b className="amount">{naira(p.total_kobo)}</b>
        </div>

        <dl>
          <div><dt>Item</dt><dd>{p.item?.title}</dd></div>
          <div><dt>Paid to</dt><dd>{p.item?.payee_name}</dd></div>
          {p.item?.course && (
            <div>
              <dt>Course / lecturer</dt>
              <dd>{p.item.course.code}: {p.item.course.title}{p.item.course.lecturer_name ? ` · ${p.item.course.lecturer_name}` : ''}</dd>
            </div>
          )}
          {academicPath && <div><dt>Academic group</dt><dd>{academicPath}</dd></div>}
          <div><dt>Transaction ID</dt><dd className="mono">{p.tx_code}</dd></div>
          <div>
            <dt>Time</dt>
            <dd>{new Date(p.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</dd>
          </div>
        </dl>

        <div className="receipt-qr">
          <div className="qr-bold-shell" aria-label="Receipt QR code">
            {qr
              ? <img className="qr-img" src={qr} alt="Receipt QR code, refreshes every 30 seconds" />
              : <div className="qr-img" />}
          </div>
          <div className="ring" aria-label={`Refreshes in ${left} seconds`}>
            <b>{left}s</b>
          </div>
        </div>

        {err
          ? <p className="error" role="alert">{err}</p>
          : <p className="receipt-note">Show this screen. The code changes every 30 seconds, so a screenshot stops working.</p>}
      </div>

      <p style={{ textAlign: 'center', marginTop: '1.5rem' }}><Link to="/student">Back to my items</Link></p>
    </main>
  );
}