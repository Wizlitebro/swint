import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sb } from '../supabase';
import { fn } from '../api';
import Logo from '../components/Logo.jsx';

export default function PayReturn() {
  const [searchParams] = useSearchParams();
  const ref = searchParams.get('ref');
  const transactionId = searchParams.get('transaction_id');
  const terminalStatuses = ['success', 'failed', 'cancelled'];
  const [pay, setPay] = useState(null);
  const [waited, setWaited] = useState(0);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    if (!ref) return;
    let stop = false;
    let timer = null;

    const readRow = async () => {
      try {
        const { data, error } = await sb
          .from('payments')
          .select('id,status,tx_code,item_id')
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
      if (stop) return pay?.status;
      let result = null;
      try {
        result = await fn('pay-status', { ref, transaction_id: transactionId }, { timeoutMs: 12000 });
        if (!stop) setStatusError('');
      } catch (error) {
        if (!stop) setStatusError(`Could not confirm with the payment provider: ${error.message}`);
      }
      if (stop) return;
      if (result && typeof result.status === 'string') {
        setPay((current) => ({
          ...(current || {}),
          id: result.id || current?.id,
          status: result.status,
          tx_code: result.tx_code || current?.tx_code,
        }));
        return result.status;
      }
      return await readRow();
    };

    const start = async () => {
      const initialStatus = await readRow();
      if (stop || terminalStatuses.includes(initialStatus)) return;

      const afterFirstSync = await syncAndRead();
      if (stop || terminalStatuses.includes(afterFirstSync)) return;

      let databaseChecks = 0;
      const poll = async () => {
        if (stop) return;
        databaseChecks += 1;
        setWaited(databaseChecks);
        const nextStatus = await readRow();
        if (!stop && !terminalStatuses.includes(nextStatus)) {
          timer = setTimeout(poll, 1000);
        }
      };

      timer = setTimeout(poll, 1000);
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
      const data = await fn('pay-status', { ref, transaction_id: transactionId }, { timeoutMs: 12000 });
      setPay((current) => ({
        ...(current || {}),
        id: data.id || current?.id,
        status: data.status,
        tx_code: data.tx_code || current?.tx_code,
      }));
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
          <Link className="btn btn-primary" to={pay?.item_id ? `/student?pay_item=${encodeURIComponent(pay.item_id)}&cancelled=1` : '/student'}>Back to items</Link>
        </>
      ) : s === 'cancelled' ? (
        <>
          <h1 style={{ marginTop: '2rem' }}>Payment attempt cancelled</h1>
          <p className="sub">This attempt was cancelled in Swint when you chose another payment method. If you completed the provider checkout and were charged, it may still confirm; contact support if that happens.</p>
          <Link className="btn btn-primary" to={pay?.item_id ? `/student?pay_item=${encodeURIComponent(pay.item_id)}&ref=${encodeURIComponent(ref)}&cancelled=1` : '/student'}>Back to payment options</Link>
        </>
      ) : (
        <>
          <h1 style={{ marginTop: '2rem' }}>Confirming with the bank</h1>
          <p className="sub">Verifying your payment status with the gateway. You can choose another method; Swint will mark this open attempt as cancelled.</p>
          {statusError && <p className="error" role="alert">{statusError}</p>}
          {waited >= 6 && (
            <button className="btn btn-ghost" onClick={recheck} disabled={busy}>
              {busy ? 'Checking...' : 'Check again'}
            </button>
          )}
        </>
      )}
    </main>
  );
}