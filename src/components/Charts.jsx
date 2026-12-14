// Thin campus lines retain the exact payer count beside each institution.
export function Bars({ rows, empty = 'No data yet.' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <p className="empty">{empty}</p>;
  return (
    <ul className="bars">{rows.map((r) => (
      <li key={r.label} aria-label={`${r.description || r.label}: ${r.value.toLocaleString('en-NG')} student payers`}><span className="bar-l" title={r.description || r.label}>{r.label}</span>
        <span className="bar-t"><i style={{ width: `${(r.value / max) * 100}%` }} /></span><b>{r.value.toLocaleString('en-NG')}</b></li>))}</ul>
  );
}

const money = (kobo) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

export function Candlesticks({ rows, empty = 'No payments in the last 14 days.' }) {
  if (!rows.length) return <p className="empty">{empty}</p>;

  const values = rows.flatMap((row) => [row.low, row.high]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || Math.max(max * 0.1, 1);
  const domainMin = min - range * 0.08;
  const domainMax = max + range * 0.08;
  const domainRange = domainMax - domainMin;
  const chartTop = 22;
  const chartBottom = 218;
  const chartHeight = chartBottom - chartTop;
  const y = (value) => chartBottom - ((value - domainMin) / domainRange) * chartHeight;
  const slot = 640 / rows.length;

  return (
    <div className="candlestick-chart">
      <svg viewBox="0 0 720 270" role="img" aria-label="Daily payment amount candlestick chart">
        {[0, 1, 2, 3].map((step) => {
          const value = domainMin + (domainRange * (3 - step)) / 3;
          const lineY = chartTop + (chartHeight * step) / 3;
          return (
            <g key={step} className="candle-grid-line">
              <line x1="52" x2="710" y1={lineY} y2={lineY} />
              <text x="44" y={lineY + 4} textAnchor="end">{money(value)}</text>
            </g>
          );
        })}
        {rows.map((row, index) => {
          const center = 62 + slot * (index + 0.5);
          const up = row.close >= row.open;
          const bodyTop = Math.min(y(row.open), y(row.close));
          const bodyHeight = Math.max(3, Math.abs(y(row.close) - y(row.open)));
          return (
            <g className={`candle${up ? ' is-up' : ' is-down'}`} key={row.label} style={{ '--candle-index': index }}>
              <title>{`${row.label}: open ${money(row.open)}, high ${money(row.high)}, low ${money(row.low)}, close ${money(row.close)}; ${row.count} payment${row.count === 1 ? '' : 's'}`}</title>
              <line className="candle-wick" x1={center} x2={center} y1={y(row.high)} y2={y(row.low)} />
              <rect className="candle-body" x={center - Math.min(15, slot * 0.3)} y={bodyTop} width={Math.min(30, slot * 0.6)} height={bodyHeight} rx="2" />
              <text className="candle-date" x={center} y="246" textAnchor="middle">{row.shortLabel}</text>
            </g>
          );
        })}
      </svg>
      <div className="candle-key" aria-hidden="true">
        <span><i className="candle-key-up" />Close at or above open</span>
        <span><i className="candle-key-down" />Close below open</span>
        <span>Each candle = one day</span>
      </div>
    </div>
  );
}

export function CollectionLine({ rows, empty = 'No confirmed collections in this period.' }) {
  if (!rows.length || rows.every((row) => !row.amount_kobo)) return <p className="empty">{empty}</p>;

  const width = 760;
  const height = 270;
  const left = 74;
  const right = 18;
  const top = 18;
  const bottom = 220;
  const max = Math.max(1, ...rows.map((row) => row.amount_kobo));
  const plotWidth = width - left - right;
  const plotHeight = bottom - top;
  const x = (index) => rows.length === 1 ? left + plotWidth / 2 : left + (plotWidth * index) / (rows.length - 1);
  const y = (value) => bottom - (value / max) * plotHeight;
  const points = rows.map((row, index) => `${x(index)},${y(row.amount_kobo)}`);
  const line = `M ${points.join(' L ')}`;
  const area = `${line} L ${x(rows.length - 1)},${bottom} L ${x(0)},${bottom} Z`;
  const labelStep = Math.max(1, Math.ceil(rows.length / 7));

  return (
    <div className="collection-line-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Confirmed collections by day">
        <defs>
          <linearGradient id="collection-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#10a66a" stopOpacity=".24" />
            <stop offset="100%" stopColor="#10a66a" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((step) => {
          const value = (max * (3 - step)) / 3;
          const lineY = top + (plotHeight * step) / 3;
          return (
            <g key={step} className="collection-grid-line">
              <line x1={left} x2={width - right} y1={lineY} y2={lineY} />
              <text x={left - 10} y={lineY + 4} textAnchor="end">{money(value)}</text>
            </g>
          );
        })}
        <path className="collection-area" d={area} />
        <path className="collection-line" d={line} />
        {rows.map((row, index) => (
          <g key={row.label}>
            <title>{`${row.label}: ${money(row.amount_kobo)} from ${row.count} payment${row.count === 1 ? '' : 's'}`}</title>
            <circle className="collection-point" cx={x(index)} cy={y(row.amount_kobo)} r={rows.length > 45 ? 2.5 : 3.5} />
            {(index % labelStep === 0 || index === rows.length - 1) && (
              <text className="collection-date" x={x(index)} y="246" textAnchor="middle">{row.shortLabel}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function CollectionBars({ rows, empty = 'No confirmed collections in this period.' }) {
  if (!rows.length || rows.every((row) => !row.amount_kobo)) return <p className="empty">{empty}</p>;

  const width = Math.max(760, rows.length * 22);
  const height = 270;
  const left = 74;
  const right = 18;
  const top = 18;
  const bottom = 220;
  const maxValue = Math.max(1, ...rows.map((row) => row.amount_kobo));
  const tickStep = Math.max(1, Math.ceil(maxValue / 4));
  const max = tickStep * 4;
  const plotWidth = width - left - right;
  const plotHeight = bottom - top;
  const slot = plotWidth / rows.length;
  const barWidth = Math.min(28, slot * 0.64);
  const labelStep = Math.max(1, Math.ceil(rows.length / 7));

  return (
    <div className="collection-bar-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Confirmed collections by day" style={{ minWidth: `${width}px` }}>
        {[0, 1, 2, 3, 4].map((step) => {
          const value = max * (4 - step) / 4;
          const lineY = top + (plotHeight * step) / 4;
          return (
            <g key={step} className="collection-grid-line">
              <line x1={left} x2={width - right} y1={lineY} y2={lineY} />
              <text x={left - 10} y={lineY + 4} textAnchor="end">{money(value)}</text>
            </g>
          );
        })}
        {rows.map((row, index) => {
          const value = Number(row.amount_kobo) || 0;
          const barHeight = (value / max) * plotHeight;
          const center = left + slot * (index + 0.5);
          return (
            <g key={row.label}>
              <title>{`${row.label}: ${money(value)} from ${row.count} payment${row.count === 1 ? '' : 's'}`}</title>
              <rect className="collection-bar" x={center - barWidth / 2} y={bottom - barHeight} width={barWidth} height={barHeight} rx="3" />
              {(index % labelStep === 0 || index === rows.length - 1) && (
                <text className="collection-date" x={center} y="246" textAnchor="middle">{row.shortLabel}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
