import { useEffect, useMemo, useRef, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { sb } from '../supabase';
import { useAuth } from '../auth.jsx';
import FilePicker from './FilePicker.jsx';
import PaymentProviderLogo from './PaymentProviderLogo.jsx';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_COMPRESSED_IMAGE_BYTES = 1024 * 1024;
const MAX_IMAGE_EDGE = 800;
const WEBP_QUALITY = 0.7;
const blank = { title: '', description: '', amount: '', deadline: '', course_id: '', payee: 'me', platform_fee_bearer: 'payee', provider_fee_bearer: 'payee' };
const PROVIDER_LABELS = { opay: 'OPay', paystack: 'Paystack', flutterwave: 'Flutterwave' };

function webpFileName(name) {
  return `${name.replace(/\.[^.]+$/, '') || name}.webp`;
}

function formatBytes(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function optimizeItemImage(file, { maxEdge = MAX_IMAGE_EDGE, quality = WEBP_QUALITY } = {}) {
  let bitmap;
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('This browser does not support local image compression.');
    bitmap = await createImageBitmap(file);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'The image could not be decoded.';
    throw new Error(`Could not compress ${file.name}. ${detail} Try another image.`);
  }

  const canvas = document.createElement('canvas');
  try {
    const longestSide = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(1, maxEdge / longestSide);
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context || typeof canvas.toBlob !== 'function') {
      throw new Error(`This browser could not compress ${file.name}. Try another image or browser.`);
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let blob;
    try {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    } catch (error) {
      const detail = error instanceof Error ? ` ${error.message}` : '';
      throw new Error(`Could not compress ${file.name}.${detail} Try another image.`);
    }
    if (!blob || blob.type !== 'image/webp') {
      throw new Error(`This browser could not create a WebP image from ${file.name}. Try another image or browser.`);
    }
    return new File([blob], webpFileName(file.name), { type: 'image/webp', lastModified: file.lastModified });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    bitmap.close();
  }
}

// courses are scoped to a programme and cohort; reps are keyed by course id.
export default function ItemForm({ courses = [], reps = {}, courseRequired, onCreated }) {
  const { profile } = useAuth();
  const formRef = useRef(null);
  const [f, setF] = useState({ ...blank, course_id: courseRequired ? courses[0]?.id || '' : '' });
  const [paymentMethods, setPaymentMethods] = useState(null);
  const [feeSettings, setFeeSettings] = useState(null);
  const [paymentAccounts, setPaymentAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [selectedProviders, setSelectedProviders] = useState([]);
  const [preferredGateway, setPreferredGateway] = useState('');
  const [files, setFiles] = useState([]);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [optimizingImages, setOptimizingImages] = useState(false);
  const [photoNotice, setPhotoNotice] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const rep = reps[f.course_id];
  const payeeId = f.payee === 'rep' && rep ? rep.student_id : profile.id;
  const configuredProviders = useMemo(() => paymentAccounts
    .filter((account) => (
      (account.gateway === 'paystack' && paymentMethods?.paystack_enabled !== false)
      || (account.gateway === 'opay' && paymentMethods?.opay_enabled === true)
      || (account.gateway === 'flutterwave' && paymentMethods?.flutterwave_enabled === true)
    )), [paymentAccounts, paymentMethods]);

  useEffect(() => {
    let active = true;
    setAccountsLoading(true);
    sb.rpc('get_creator_payment_options', { p_creator_id: payeeId })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr(`Could not load this collector’s payment options: ${error.message}`);
          setPaymentAccounts([]);
        } else {
          setPaymentAccounts(data || []);
        }
        setAccountsLoading(false);
      });
    return () => { active = false; };
  }, [payeeId]);

  useEffect(() => {
    Promise.all([
      sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle(),
      sb.from('platform_settings').select('value').eq('key', 'fee').maybeSingle(),
    ]).then(([methodsResult, feeResult]) => {
      if (methodsResult.error || !methodsResult.data) {
        setErr(`Could not load active payment methods${methodsResult.error ? `: ${methodsResult.error.message}` : '.'}`);
        return;
      }
      if (feeResult.error || !feeResult.data) {
        setErr(`Could not load fee settings${feeResult.error ? `: ${feeResult.error.message}` : '.'}`);
        return;
      }
      setPaymentMethods(methodsResult.data.value);
      setFeeSettings(feeResult.data.value);
    }).catch((loadError) => setErr(`Could not load payment settings: ${loadError.message}`));
  }, []);

  useEffect(() => {
    const available = configuredProviders.map((account) => account.gateway);
    setSelectedProviders((current) => {
      const retained = current.filter((gateway) => available.includes(gateway));
      return retained.length ? retained : available;
    });
    setPreferredGateway((current) => available.includes(current) ? current : available[0] || '');
  }, [configuredProviders]);

  const pick = async (e) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';
    setFiles([]);
    setErr('');
    setPhotoNotice('');
    if (list.length > 3) return setErr('Add at most 3 photos.');
    if (list.some((x) => !TYPES.includes(x.type))) return setErr('Photos must be JPG, PNG or WebP.');
    if (list.some((x) => x.size > MAX_IMAGE_BYTES)) return setErr('Each photo must be under 3 MB.');
    if (list.length === 0) {
      return;
    }

    setOptimizingImages(true);
    try {
      const optimizedFiles = [];
      for (const file of list) {
        let optimizedFile = await optimizeItemImage(file);
        if (optimizedFile.size > MAX_COMPRESSED_IMAGE_BYTES) {
          setErr(`${file.name} is over 1 MB after compression. Retrying once with stronger compression...`);
          setPhotoNotice('Retrying automatically; the original image will not be uploaded.');
          await new Promise((resolve) => window.setTimeout(resolve, 900));
          setErr('');
          optimizedFile = await optimizeItemImage(file, { maxEdge: 640, quality: 0.55 });
        }
        if (optimizedFile.size > MAX_COMPRESSED_IMAGE_BYTES) {
          throw new Error(`${file.name} is still over 1 MB after the one retry. Choose another image.`);
        }
        optimizedFiles.push(optimizedFile);
      }
      setFiles(optimizedFiles);
      const originalSize = list.reduce((total, file) => total + file.size, 0);
      const optimizedSize = optimizedFiles.reduce((total, file) => total + file.size, 0);
      setPhotoNotice(`Optimized ${optimizedFiles.length} photo${optimizedFiles.length === 1 ? '' : 's'} to WebP (${formatBytes(originalSize)} → ${formatBytes(optimizedSize)} total).`);
    } catch (processingError) {
      const detail = processingError instanceof Error ? processingError.message : String(processingError);
      setErr(`Could not optimize the selected photos: ${detail}`);
    } finally {
      setOptimizingImages(false);
    }
  };

  const submit = async (mode = 'published') => {
    setErr('');
    if (optimizingImages) return setErr('Wait for photo optimization to finish, then publish the item.');
    if (!paymentMethods) return setErr('Wait for the payment methods to finish loading, then try again.');
    if (!feeSettings) return setErr('Wait for fee settings to finish loading, then try again.');
    if (accountsLoading) return setErr('Wait for the collector’s payment options to finish loading.');
    const kobo = Math.round(parseFloat(f.amount) * 100);
    if (!(kobo >= 10000)) return setErr('The price must be at least ₦100.');
    if (f.deadline && new Date(f.deadline) <= new Date()) return setErr('Choose a deadline in the future.');
    const acceptedProviders = selectedProviders.filter((gateway) => configuredProviders.some((account) => account.gateway === gateway));
    if (mode === 'published' && !acceptedProviders.length) return setErr('Connect at least one enabled payment option before publishing.');
    if (courseRequired && !f.course_id) return setErr('Choose a course.');
    setBusy(true);
    try {
      const urls = [];
      for (const file of files) {
        const path = `${profile.id}/${crypto.randomUUID()}.${file.type.split('/')[1]}`;
        const { error } = await sb.storage.from('item-images').upload(path, file, { contentType: file.type });
        if (error) throw new Error(`Could not upload ${file.name}. Try a smaller photo.`);
        urls.push(sb.storage.from('item-images').getPublicUrl(path).data.publicUrl);
      }
      const { error } = await sb.from('items').insert({
        school_id: profile.school_id, created_by: profile.id,
        course_id: f.course_id || null,
        payee_id: payeeId,
        title: f.title.trim(), description: f.description.trim() || null, image_urls: urls,
        amount_kobo: kobo, deadline: f.deadline ? new Date(f.deadline).toISOString() : null,
        providers: acceptedProviders,
        platform_fee_bearer: f.platform_fee_bearer,
        provider_fee_bearer: f.provider_fee_bearer,
        selected_gateway: acceptedProviders.includes(preferredGateway) ? preferredGateway : acceptedProviders[0] || null,
        status: mode === 'draft' ? 'closed' : 'open',
        is_draft: mode === 'draft',
      });
      if (error) throw new Error('Could not save the item. Check the details and try again.');
      setF({ ...blank, course_id: f.course_id });
      setFiles([]); setPhotoNotice(''); formRef.current?.reset(); onCreated?.();
      setErr(mode === 'draft' ? 'Draft saved. Only you can see it until you publish it.' : '');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  const resetForm = () => {
    setF({ ...blank, course_id: courseRequired ? courses[0]?.id || '' : '' });
    setSelectedProviders(configuredProviders.map((account) => account.gateway));
    setPreferredGateway(configuredProviders[0]?.gateway || '');
    setFiles([]);
    setErr('');
    setPhotoNotice('');
    formRef.current?.reset();
  };

  return (
    <form ref={formRef} onSubmit={(event) => { event.preventDefault(); submit('published'); }} className="panel form-grid">
      <label className="field wide"><span>What are people paying for?</span><input className="input" value={f.title} onChange={set('title')} placeholder="e.g. CSC 301 lab manual" required /></label>
      <label className="field"><span>Price (₦)</span><input className="input" type="number" min="100" step="0.01" placeholder="e.g. 2500" value={f.amount} onChange={set('amount')} required /></label>
      <label className="field"><span>Pay before</span><input className="input deadline" type="datetime-local" value={f.deadline} onChange={set('deadline')} /></label>
      {courses.length > 0 && (
        <label className="field"><span>Course{courseRequired ? '' : ' (optional)'}</span>
          <PillSelect className="input" title={courses.find((c) => c.id === f.course_id)?.title || 'Select course'} value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value, payee: 'me' })} required={courseRequired}>
            {!courseRequired && <option value="">Not for a course</option>}
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code}: {c.title} · {c.programme?.name} · {c.cohort?.name}</option>)}
          </PillSelect></label>)}
      {courseRequired && (
        <label className="field"><span>Money goes to</span>
          <PillSelect className="input" value={f.payee} onChange={set('payee')}>
            <option value="me">Me</option>
            {rep && <option value="rep">Course rep: {rep.name}</option>}
          </PillSelect></label>)}
      <section className="wide payment-options-card" aria-labelledby="item-fee-bearers-title">
        <h3 id="item-fee-bearers-title">Who pays the fees?</h3>
        <div className="form-grid">
          <label className="field"><span>Swint' fee</span>
            <PillSelect className="input" value={f.platform_fee_bearer} onChange={set('platform_fee_bearer')}>
              <option value="payee">The collector (deducted from their payout)</option>
              <option value="payer">The student (added to the item price)</option>
            </PillSelect>
          </label>
          <label className="field"><span>Payment provider fee</span>
            <PillSelect className="input" value={f.provider_fee_bearer} onChange={set('provider_fee_bearer')}>
              <option value="payee">The collector (deducted from their payout)</option>
              <option value="payer">The student (estimated and added at checkout)</option>
            </PillSelect>
          </label>
        </div>
        <small className="note">Provider fees are estimates configured by the Super Admin. The collector absorbs any difference from the actual gateway fee.</small>
      </section>
      <label className="field wide"><span>Details (optional)</span><textarea className="input area" rows="3" placeholder="Add payment instructions or extra details" value={f.description} onChange={set('description')} /></label>
      <div className="field wide">
        <span>Photos of the item (up to 3)</span>
        <FilePicker accept={TYPES.join(',')} multiple onChange={pick} selectedFiles={files} buttonLabel="Choose photos" disabled={busy || optimizingImages} />
        <small className="note">Images are resized to 800 px and compressed to WebP before upload (max 1 MB each).</small>
        {optimizingImages && <small className="note" role="status">Optimizing photos on this device...</small>}
        {photoNotice && <small className="note" role="status">{photoNotice}</small>}
      </div>
      <section className="wide payment-options-card" aria-labelledby="item-payment-options-title">
        <h3 id="item-payment-options-title">Payment Options</h3>
        <p>Select an online payment option to get paid</p>
        <div className="payment-option-list" role="group" aria-label="Choose accepted payment options">
          {configuredProviders.map((account) => {
            const checked = selectedProviders.includes(account.gateway);
            return (
              <div className="payment-option-row" key={account.gateway}>
                <label className="payment-option-accept">
                  <input type="checkbox" checked={checked} onChange={() => setSelectedProviders((current) => checked
                    ? current.filter((gateway) => gateway !== account.gateway)
                    : [...current, account.gateway])} />
                  <PaymentProviderLogo provider={account.gateway} />
                </label>
                <label className="payment-option-preferred">
                  <span>{preferredGateway === account.gateway ? 'Payment Preferred' : `Set ${PROVIDER_LABELS[account.gateway]} preferred`}</span>
                  <input type="radio" name="preferred-gateway" value={account.gateway}
                    checked={preferredGateway === account.gateway} disabled={!checked}
                    onChange={() => setPreferredGateway(account.gateway)} />
                </label>
              </div>
            );
          })}
        </div>
        {accountsLoading && <p className="note" role="status">Loading this collector’s configured gateways...</p>}
        {!accountsLoading && !configuredProviders.length && <p className="note">No enabled gateway is configured for this collector yet. Connect a gateway in Where your money goes.</p>}
        {!paymentMethods && <p className="note">Loading gateway availability...</p>}
        <div className="payment-options-actions">
          <button type="button" className="btn btn-ghost" onClick={resetForm} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-ghost" onClick={() => {
            if (formRef.current?.reportValidity()) submit('draft');
          }} disabled={busy || accountsLoading}>{busy ? 'Saving...' : 'Save as Draft'}</button>
          <button type="button" className="btn btn-primary" onClick={() => {
            if (formRef.current?.reportValidity()) submit('published');
          }} disabled={busy || optimizingImages || !paymentMethods || accountsLoading}>{busy ? 'Saving...' : 'Save'}</button>
        </div>
        {err && <p className={`wide ${err.startsWith('Draft saved') ? 'ok' : 'error'}`} role={err.startsWith('Draft saved') ? 'status' : 'alert'}>{err}</p>}
      </section>
    </form>
  );
}