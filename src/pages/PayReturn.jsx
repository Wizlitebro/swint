import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sb } from '../supabase';
import { fn } from '../api';
import Logo from '../components/Logo.jsx';

export default function PayReturn() {
  const ref = useSearchParams()[0].get('ref');
  const [pay, setPay] = useState(null);
  const [waited, setWaited] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ref) return;
    let stop = false;
    let timer = null;
    let inFlight = false;

    const readRow = async () => {
      const { data } = await sb
        .from('payments')
        .select('id,status,tx_code')
        .eq('provider_ref', ref)
        .maybeSingle();
      if (!stop) setPay(data);
      return data?.status;
    };

    const syncAndRead = async () => {
      if (stop || inFlight) return pay?.status;
      inFlight = true;
      try {
        await fn('pay-status', { ref });
      } catch {
        // Will retry on next interval; user can also click Check again
      } finally {
        inFlight = false;
      }
      if (stop) return;
      return await readRow();
    };

    const start = async () => {
      const initialStatus = await readRow();
      if (stop || ['success', 'failed'].includes(initialStatus)) return;

      const afterFirstSync = await syncAndRead();
      if (stop || ['success', 'failed'].includes(afterFirstSync)) return;

      const poll = async () => {
        if (stop) return;
        setWaited((w) => w + 4);
        const nextStatus = await syncAndRead();
        if (!stop && !['success', 'failed'].includes(nextStatus)) {
          timer = setTimeout(poll, 4000);
        }
      };

      timer = setTimeout(poll, 4000);
    };

    start();

    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [ref]);

  const recheck = async () => {
    if (!ref || busy) return;
    setBusy(true);
    try {
      await fn('pay-status', { ref });
      const { data } = await sb
        .from('payments')
        .select('id,status,tx_code')
        .eq('provider_ref', ref)
        .maybeSingle();
      setPay(data);
    } finally {
      setBusy(false);
    }
  };

  const s = pay?.status;

  return (
    <main className="auth-card" style={{ margin: '2rem auto', padding: '0 1.25rem', textAlign: 'center' }}>
      <header className="page-top">
        <Logo />
        <Link to="/" className="btn btn-ghost btn-sm">Back to home</Link>
      </header>

      {s === 'success' ? (
        <>
          <h1 style={{ marginTop: '2rem' }}>Payment confirmed</h1>
          <p className="sub">Your transaction ID is <b className="mono">{pay.tx_code}</b>.</p>
          <Link className="btn btn-primary" to={`/receipt/${pay.id}`}>Open receipt</Link>
        </>
      ) : s === 'failed' ? (
        <>
          <h1 style={{ marginTop: '2rem' }}>Payment did not go through</h1>
          <p className="sub">No money was taken or the payment link expired. You can start a fresh payment.</p>
          <Link className="btn btn-primary" to="/student">Back to items</Link>
        </>
      ) : (
        <>
          <h1 style={{ marginTop: '2rem' }}>Confirming with the bank</h1>
          <p className="sub">Verifying your payment status with the gateway. Keep this page open.</p>
          {waited >= 12 && (
            <button className="btn btn-ghost" onClick={recheck} disabled={busy}>
              {busy ? 'Checking...' : 'Check again'}
            </button>
          )}
        </>
      )}
    </main>
  );
}