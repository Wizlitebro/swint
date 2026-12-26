import { useEffect, useState } from 'react';
import ConfirmDialog, { useConfirmDialog } from './ConfirmDialog.jsx';
import { sb } from '../supabase';

const percentageValue = (basisPoints) => (Number(basisPoints || 0) / 100).toFixed(2);
const percentBasisPoints = (value) => Math.round(Number(value) * 100);

function ActivePolicy({ request }) {
  if (!request?.active_mode) return <p className="note">No institution-specific fee is active; the platform default applies.</p>;
  return <p className="note">
    Active institution fee: {request.active_mode === 'flat'
      ? `₦50 after ${Number(request.active_free_successful_sales).toLocaleString('en-NG')} successful sales per collector`
      : `${percentageValue(request.active_percent_bps)}% per successful payment`}. Payee bears the fee.
  </p>;
}

export function InstitutionFeeRequest({ schoolId }) {
  const [request, setRequest] = useState(null);
  const [mode, setMode] = useState('flat');
  const [freeSales, setFreeSales] = useState('100');
  const [percent, setPercent] = useState('0.10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    const { data, error: loadError } = await sb.from('institution_fee_requests')
      .select('*').eq('school_id', schoolId).maybeSingle();
    if (loadError) {
      setError(`Could not load the fee request: ${loadError.message}`);
      return;
    }
    setRequest(data);
    if (data) {
      setMode(data.requested_mode || 'flat');
      setFreeSales(String(data.requested_free_successful_sales ?? 100));
      setPercent(percentageValue(data.requested_percent_bps ?? 10));
    }
  };

  useEffect(() => { load(); }, [schoolId]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const freeThreshold = Number(freeSales);
    const percentBps = percentBasisPoints(percent);
    if (!Number.isInteger(freeThreshold) || freeThreshold < 0 || freeThreshold > 10000) {
      setError('The free-sales threshold must be a whole number from 0 to 10,000.');
      setBusy(false);
      return;
    }
    if (!Number.isFinite(Number(percent)) || percentBps < 0 || percentBps > 500) {
      setError('The percentage fee must be between 0% and 5%.');
      setBusy(false);
      return;
    }
    try {
      const { error: submitError } = await sb.rpc('submit_institution_fee_request', {
        p_mode: mode,
        p_free_successful_sales: freeThreshold,
        p_percent_bps: percentBps,
      });
      if (submitError) throw submitError;
      setMessage('Fee preference sent to the Super Admin for review. Current fees remain unchanged until approval.');
      await load();
    } catch (submitError) {
      setError(`Could not send the fee request: ${submitError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="institution-fee-request">
      <h3>Swint' fee preference</h3>
      <p className="note">Request either ₦50 after your free-sales threshold per collector, or a percentage of each successful payment. The payee continues to bear the fee. The current setting stays in effect until the Super Admin approves a request.</p>
      <ActivePolicy request={request} />
      {request?.request_status && <p className="note">Request status: <b>{request.request_status}</b>{request.review_note ? ` — ${request.review_note}` : ''}</p>}
      <form className="stack institution-fee-request-form" onSubmit={submit}>
        <label className="field"><span>Requested fee type</span>
          <select className="input" value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="flat">₦50 flat fee after free successful sales</option>
            <option value="percentage">Percentage per successful payment</option>
          </select>
        </label>
        <label className="field"><span>Free successful sales per collector</span>
          <input className="input" type="number" min="0" max="10000" step="1" value={freeSales} onChange={(event) => setFreeSales(event.target.value)} required />
        </label>
        <label className="field"><span>Percentage fee (0% to 5%)</span>
          <input className="input" type="number" min="0" max="5" step="0.01" value={percent} onChange={(event) => setPercent(event.target.value)} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="ok" role="status">{message}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Sending request...' : 'Request fee setting'}</button>
      </form>
    </section>
  );
}

export function InstitutionFeeReviewCard({ schoolName, request, onReviewed }) {
  const [mode, setMode] = useState(request?.requested_mode || 'flat');
  const [freeSales, setFreeSales] = useState(String(request?.requested_free_successful_sales ?? 100));
  const [percent, setPercent] = useState(percentageValue(request?.requested_percent_bps ?? 10));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirmDialog();

  useEffect(() => {
    setMode(request?.requested_mode || 'flat');
    setFreeSales(String(request?.requested_free_successful_sales ?? 100));
    setPercent(percentageValue(request?.requested_percent_bps ?? 10));
    setNote('');
    setError('');
  }, [request]);

  const review = async (decision) => {
    setError('');
    const freeThreshold = Number(freeSales);
    const percentBps = percentBasisPoints(percent);
    if (decision === 'approve') {
      if (!Number.isInteger(freeThreshold) || freeThreshold < 0 || freeThreshold > 10000
        || !Number.isFinite(Number(percent)) || percentBps < 0 || percentBps > 500) {
        setError('Enter a free-sales threshold from 0 to 10,000 and a percentage from 0% to 5%.');
        return;
      }
      const confirmed = await confirm({
        title: `Approve ${schoolName}'s fee policy?`,
        message: `This will activate ${mode === 'flat'
          ? `the ₦50 fee after ${freeThreshold} successful sales per collector`
          : `${percentageValue(percentBps)}% per successful payment`}. Payees will bear the fee.`,
        confirmLabel: 'Approve fee policy',
        cancelLabel: 'Cancel',
      });
      if (!confirmed) return;
    } else if (note.trim().length < 5) {
      setError('Enter at least 5 characters explaining why this request was rejected.');
      return;
    }

    setBusy(true);
    try {
      const { error: reviewError } = await sb.rpc('admin_review_institution_fee_request', {
        p_school_id: request.school_id,
        p_decision: decision,
        p_mode: mode,
        p_free_successful_sales: freeThreshold,
        p_percent_bps: percentBps,
        p_review_note: note.trim() || null,
      });
      if (reviewError) throw reviewError;
      setNote('');
      await onReviewed();
    } catch (reviewError) {
      setError(`Could not ${decision} this institution fee request: ${reviewError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="institution-fee-review">
      <h3>Institution fee policy</h3>
      <ActivePolicy request={request} />
      {!request ? <p className="note">No institution-specific fee request.</p> : (
        <>
          <p className="note">Request status: <b>{request.request_status}</b>. Requested: {request.requested_mode === 'flat'
            ? `₦50 after ${Number(request.requested_free_successful_sales).toLocaleString('en-NG')} successful sales per collector`
            : `${percentageValue(request.requested_percent_bps)}% per successful payment`}.</p>
          {request.request_status === 'pending' && (
            <>
              <label className="field"><span>Fee type to approve (you may adjust)</span>
                <select className="input" value={mode} onChange={(event) => setMode(event.target.value)}>
                  <option value="flat">₦50 flat fee</option>
                  <option value="percentage">Percentage</option>
                </select>
              </label>
              <label className="field"><span>Free successful sales per collector</span>
                <input className="input" type="number" min="0" max="10000" step="1" value={freeSales} onChange={(event) => setFreeSales(event.target.value)} />
              </label>
              <label className="field"><span>Percentage to approve (0% to 5%)</span>
                <input className="input" type="number" min="0" max="5" step="0.01" value={percent} onChange={(event) => setPercent(event.target.value)} />
              </label>
              <label className="field"><span>Review note</span>
                <textarea className="input area" rows="2" maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              {error && <p className="error" role="alert">{error}</p>}
              <div className="inline-form">
                <button className="btn btn-primary" type="button" disabled={busy} onClick={() => review('approve')}>{busy ? 'Saving...' : 'Approve policy'}</button>
                <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => review('reject')}>{busy ? 'Saving...' : 'Reject request'}</button>
              </div>
            </>
          )}
          {request.request_status === 'rejected' && request.review_note && <p className="note">Review note: {request.review_note}</p>}
        </>
      )}
      {dialog}
    </section>
  );
}
