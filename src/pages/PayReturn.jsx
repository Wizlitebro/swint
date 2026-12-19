import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sb } from '../supabase';
import { fn } from '../api';
import Logo from '../components/Logo.jsx';

export default function PayReturn() {
  const [searchParams] = useSearchParams();
  const ref = searchParams.get('ref');
  const transactionId = searchParams.get('transaction_id');
  const flutterwaveStatus = searchParams.get('status');
  const [pay, setPay] = useState(null);
  const [waited, setWaited] = useState(0);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    if (!ref) return;
    let stop = false;
    let timer = null;
    let inFlight = false;

    const readRow = async () => {
      try {
        const { data, error } = await sb
          .from('payments')
          .select('id,status,tx_code')
          .eq('provider_ref', ref)
          .maybeSingle();
        if (error) throw error;
        if (!stop) setPay(data);
        return data?.status;
      } catch (error) {
        if (!stop) setStatusError(`Could not load the payment status: ${error.message}`);
        return null;
      }
    };

    const syncAndRead = async () => {
      if (stop || inFlight) return pay?.status;
      inFlight = true;
      try {
        await fn('pay-status', { ref, transaction_id: transactionId, status_hint: flutterwaveStatus });
        if (!stop) setStatusError('');
      } catch (error) {
        if (!stop) setStatusError(`Could not confirm with the payment provider: ${error.message}`);
      } finally {
        inFlight = false;
      }
      if (stop) return;
      return await readRow();
    };

    const start = async () => {
      if (['cancelled', 'failed', 'failure', 'error'].includes(String(flutterwaveStatus || '').toLowerCase())) {
        try {
          await fn('pay-status', { ref, transaction_id: transactionId, status_hint: flutterwaveStatus });
        } catch (error) {
          setStatusError(`The payment was cancelled, but Swint could not confirm the cancellation with the gateway: ${error.message}`);
        }
        const cancelledStatus = await readRow();
        if (cancelledStatus !== 'success' && cancelledStatus !== 'failed') {
          setPay((current) => current ? { ...current, status: 'failed' } : { id: null, status: 'failed', tx_code: null });
        }
        return;
      }
      const initialStatus = await readRow();
      if (stop || ['success', 'failed'].includes(initialStatus)) return;

      const afterFirstSync = await syncAndRead();
      if (stop || ['success', 'failed'].includes(afterFirstSync)) return;

      const poll = async () => {
        if (stop) return;
        setWaited((w) => w + 4);
        const nextStatus = await syncAndRead();
        if (!stop && !['success', 'failed'].includes(nextStatus)) {
          timer = setTimeout(poll, 1500);
        }
      };

      timer = setTimeout(poll, 1500);
    };

    start();

    const paymentChannel = sb
      .channel(`payment-return:${ref}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: `provider_ref=eq.${ref}` }, () => readRow())
      .subscribe();

    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
      sb.removeChannel(paymentChannel);
    };
  }, [ref, transactionId]);

  const recheck = async () => {
    if (!ref || busy) return;
    setBusy(true);
    try {
      await fn('pay-status', { ref, transaction_id: transactionId, status_hint: flutterwaveStatus });
      const { data, error } = await sb
        .from('payments')
        .select('id,status,tx_code')
        .eq('provider_ref', ref)
        .maybeSingle();
      if (error) throw error;
      setPay(data);
      setStatusError('');
    } catch (error) {
      setStatusError(`Could not check the payment status: ${error.message}`);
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
          {statusError && <p className="error" role="alert">{statusError}</p>}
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