import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import { naira } from '../components/DashShell.jsx';
import { applyInstitutionTheme } from '../lib/themes.ts';

export default function VerifyQr() {
  const t = useSearchParams()[0].get('t');
  const [r, setR] = useState(null);
  useEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.dataset.theme;
    const themeProperties = ['--color-primary', '--color-primary-fg', '--color-accent', '--color-accent-fg'];
    const previousProperties = Object.fromEntries(themeProperties.map((property) => [property, root.style.getPropertyValue(property)]));
    let active = true;
    fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-qr`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON_KEY }, body: JSON.stringify({ token: t }) })
      .then((x) => x.json()).then((data) => {
        if (!active) return;
        setR(data);
        if (data.valid && data.receipt?.item?.institution) applyInstitutionTheme(data.receipt.item.institution);
      }).catch(() => {
        if (active) setR({ valid: false, reason: "Could not reach Swint'. Check your connection." });
      });
    return () => {
      active = false;
      if (previousTheme) root.dataset.theme = previousTheme;
      else delete root.dataset.theme;
      for (const property of themeProperties) {
        if (previousProperties[property]) root.style.setProperty(property, previousProperties[property]);
        else root.style.removeProperty(property);
      }
    };
  }, [t]);
  const academicPath = [
    r?.receipt?.item?.programme?.department?.school?.short_name || r?.receipt?.item?.programme?.department?.school?.name,
    r?.receipt?.item?.programme?.department?.academic_unit?.name,
    r?.receipt?.item?.programme?.department?.name,
    r?.receipt?.item?.programme?.name,
    r?.receipt?.item?.cohort?.name,
  ].filter(Boolean).join(' · ');
  return (
    <main className="auth-card" style={{ margin: '3rem auto', padding: '0 1.25rem' }}>
      <header className="page-top"><Logo /><Link to="/" className="btn btn-ghost btn-sm">Back to home</Link></header>
      {!r ? <p style={{ marginTop: '2rem' }}>Checking...</p> : r.valid ? (
        <div className="panel" style={{ marginTop: '2rem' }}>
          <span className="paid bg-success/15 text-success">Valid receipt</span>
          <h2 style={{ marginTop: '1rem' }}>{r.receipt.item?.title}</h2>
          <dl className="sum"><div><dt>Paid by</dt><dd>{r.receipt.payer_name}</dd></div><div><dt>Paid to</dt><dd>{r.receipt.item?.payee_name}</dd></div>
            {r.receipt.item?.course && <div><dt>Course / lecturer</dt><dd>{r.receipt.item.course.code}: {r.receipt.item.course.title}{r.receipt.item.course.lecturer_name ? ` · ${r.receipt.item.course.lecturer_name}` : ''}</dd></div>}
            {academicPath && <div><dt>Academic group</dt><dd>{academicPath}</dd></div>}
            <div><dt>Amount</dt><dd className="currency">{naira(r.receipt.total_kobo)}</dd></div><div><dt>Transaction ID</dt><dd className="mono">{r.receipt.tx_code}</dd></div></dl>
        </div>) : <p className="error" style={{ marginTop: '2rem' }} role="alert">{r.reason}</p>}
    </main>
  );
}
