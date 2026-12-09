import { useEffect, useRef, useState } from 'react';
import { sb } from '../supabase';
import { useAuth } from '../auth.jsx';
import { naira } from './DashShell.jsx';

function extractQrToken(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    const paramToken = url.searchParams.get('t');
    if (paramToken) return paramToken;
  } catch {
    // Raw JWT token or text
  }
  return trimmed;
}

export default function LecturerVerify() {
  const { profile } = useAuth();
  const videoRef = useRef(null);
  const [scanning, setScanning] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState(null);
  const [qrBusy, setQrBusy] = useState(false);

  const [queryRef, setQueryRef] = useState('');
  const [matches, setMatches] = useState(null);
  const [refBusy, setRefBusy] = useState(false);
  const [refErr, setRefErr] = useState('');

  const verifyTokenValue = async (rawValue) => {
    const token = extractQrToken(rawValue);
    if (!token) return;
    setQrBusy(true);
    setQrResult(null);
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-qr`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      setQrResult(data);
    } catch {
      setQrResult({ valid: false, reason: "Could not reach Swint' verification service." });
    } finally {
      setQrBusy(false);
    }
  };

  useEffect(() => {
    if (!scanning) return undefined;
    let cancelled = false;
    let stream;
    let rafId;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || typeof BarcodeDetector === 'undefined') {
          setQrResult({ valid: false, reason: 'Camera QR scanning is not supported on this browser. Paste the QR link or token instead.' });
          setScanning(false);
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const detector = new BarcodeDetector({ formats: ['qr_code'] });

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              setScanning(false);
              setQrInput(barcodes[0].rawValue);
              await verifyTokenValue(barcodes[0].rawValue);
              return;
            }
          } catch {
            // Keep scanning frame
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setQrResult({ valid: false, reason: 'Camera permission was denied or no camera is available.' });
          setScanning(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [scanning]);

  const trackStudent = async (e) => {
    e.preventDefault();
    const q = queryRef.trim();
    if (!q) return;
    setRefBusy(true);
    setRefErr('');
    setMatches(null);
    try {
      const { data, error } = await sb
        .from('payments')
        .select('id,tx_code,provider_ref,payer_id,payer_name,amount_kobo,total_kobo,status,paid_at,item:items(title),course:courses(code,title)')
        .eq('payee_id', profile.id)
        .or(`tx_code.ilike.%${q}%,provider_ref.ilike.%${q}%,payer_name.ilike.%${q}%,payer_id.ilike.%${q}%`)
        .order('created_at', { ascending: false })
        .limit(25);
      if (error) throw error;
      setMatches(data || []);
    } catch (error) {
      setRefErr(`Could not search payments: ${error.message}`);
    } finally {
      setRefBusy(false);
    }
  };

  return (
    <div className="scanner-grid">
      <section className="panel stack">
        <h3>QR receipt scanner</h3>
        <p className="note">Scan a student's live QR code or paste a scanned `/verify?t=...` link to check validity.</p>
        <div className="cta">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setScanning((s) => !s)}>
            {scanning ? 'Stop camera' : 'Start camera scan'}
          </button>
        </div>
        {scanning && <video ref={videoRef} className="scanner-video" muted playsInline />}
        <form className="stack" onSubmit={(e) => { e.preventDefault(); verifyTokenValue(qrInput); }}>
          <label className="field">
            <span>Scanned URL or QR token</span>
            <input className="input mono" placeholder="Paste https://.../verify?t=... or token" value={qrInput} onChange={(e) => setQrInput(e.target.value)} />
          </label>
          <button className="btn btn-ghost btn-sm" disabled={qrBusy || !qrInput.trim()}>
            {qrBusy ? 'Checking...' : 'Verify QR token'}
          </button>
        </form>
        {qrResult && (
          qrResult.valid ? (
            <div className="panel">
              <span className="badge ok-b">Valid receipt</span>
              <p style={{ marginTop: '.5rem' }}><b>{qrResult.receipt?.payer_name}</b> paid <b className="currency">{naira(qrResult.receipt?.total_kobo)}</b> for <b>{qrResult.receipt?.item?.title}</b>.</p>
              <small className="mono">Tx: {qrResult.receipt?.tx_code}</small>
            </div>
          ) : (
            <p className="error" role="alert">{qrResult.reason}</p>
          )
        )}
      </section>

      <section className="panel stack">
        <h3>Track by Student ID, Tx Code or Ref</h3>
        <p className="note">Look up payments sent to you by Transaction ID (`SW-...`), payment reference, student ID, or student name.</p>
        <form className="stack" onSubmit={trackStudent}>
          <input
            className="input track-input"
            placeholder="e.g. SW-AB12-CD34 or student ID/name"
            value={queryRef}
            onChange={(e) => setQueryRef(e.target.value)}
            required
          />
          <div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ marginTop: '0.75rem' }}
              disabled={refBusy}
            >
              {refBusy ? 'Searching...' : 'Track'}
            </button>
          </div>
        </form>
        {refErr && <p className="error" role="alert">{refErr}</p>}
        {matches !== null && (
          matches.length === 0 ? (
            <p className="empty">No matching payment records found for "{queryRef.trim()}".</p>
          ) : (
            <ul className="rows">
              {matches.map((m) => (
                <li key={m.id}>
                  <div>
                    <b>{m.payer_name || 'Student'} · <span className="badge">{m.status}</span></b>
                    <span>{m.item?.title}{m.course ? ` · ${m.course.code}` : ''}</span>
                    <small className="mono">Tx: {m.tx_code}{m.provider_ref ? ` · Ref: ${m.provider_ref}` : ''}</small>
                  </div>
                  <div className="side">
                    <b className="currency">{naira(m.amount_kobo)}</b>
                  </div>
                </li>
              ))}
            </ul>
          )
        )}
      </section>
    </div>
  );
}