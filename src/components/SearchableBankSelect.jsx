import { useMemo, useState } from 'react';

export default function SearchableBankSelect({
  banks = [],
  value,
  onChange,
  disabled = false,
  loading = false,
  placeholder = 'Choose a bank',
  label = 'Search and choose a bank',
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const selected = banks.find((bank) => String(bank.code) === String(value));
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return banks;
    return banks.filter((bank) => `${bank.name} ${bank.code}`.toLowerCase().includes(needle));
  }, [banks, query]);

  return (
    <div className="searchable-bank-select">
      <button
        type="button"
        className="searchable-bank-trigger"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        <span>{loading ? 'Loading banks...' : selected?.name || placeholder}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && !disabled && (
        <div className="searchable-bank-popover">
          <input
            className="input searchable-bank-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={label}
            aria-label={label}
            autoFocus
          />
          <div className="searchable-bank-options" role="listbox" aria-label={label}>
            {filtered.map((bank) => (
              <button
                type="button"
                role="option"
                aria-selected={String(bank.code) === String(value)}
                className={String(bank.code) === String(value) ? 'is-selected' : ''}
                key={bank.code}
                onClick={() => {
                  onChange({ target: { value: String(bank.code) } });
                  setOpen(false);
                  setQuery('');
                }}
              >
                {bank.name}
              </button>
            ))}
            {!filtered.length && <p className="empty">No matching bank found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
