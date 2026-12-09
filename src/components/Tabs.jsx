export default function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => <button key={t} role="tab" aria-selected={value === t} className={'btn btn-sm ' + (value === t ? 'btn-primary' : 'btn-ghost')} onClick={() => onChange(t)}>{t}</button>)}
    </div>
  );
}
