const COLORS = ['#3B1B4A', '#E0607E', '#C9A24B', '#1F8F6B', '#8A5AA0', '#B3362F'];

// Horizontal bars. Every bar carries its number, so nothing depends on colour alone.
export function Bars({ rows, empty = 'No data yet.' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <p className="empty">{empty}</p>;
  return (
    <ul className="bars">{rows.map((r) => (
      <li key={r.label}><span className="bar-l">{r.label}</span>
        <span className="bar-t"><i style={{ width: `${(r.value / max) * 100}%` }} /></span><b>{r.value.toLocaleString('en-NG')}</b></li>))}</ul>
  );
}

export function Pie({ rows, empty = 'No data yet.' }) {
  const total = rows.reduce((a, r) => a + r.value, 0);
  if (!total) return <p className="empty">{empty}</p>;
  const R = 70, C = 80; let a0 = -Math.PI / 2;
  const slices = rows.map((r, i) => {
    const frac = r.value / total, a1 = a0 + frac * 2 * Math.PI;
    const d = `M${C},${C} L${C + R * Math.cos(a0)},${C + R * Math.sin(a0)} A${R},${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${C + R * Math.cos(a1)},${C + R * Math.sin(a1)} Z`;
    a0 = a1; return { ...r, d, frac, color: COLORS[i % COLORS.length] };
  });
  return (
    <div className="pie">
      <svg viewBox="0 0 160 160" width="170" height="170" role="img" aria-label="Pie chart">
        {slices.length === 1 ? <circle cx={C} cy={C} r={R} fill={slices[0].color} /> : slices.map((s) => <path key={s.label} d={s.d} fill={s.color} stroke="#F4EFE8" strokeWidth="2" />)}
      </svg>
      <ul>{slices.map((s) => <li key={s.label}><i style={{ background: s.color }} />{s.label}<b>{s.value.toLocaleString('en-NG')} ({Math.round(s.frac * 100)}%)</b></li>)}</ul>
    </div>
  );
}
