import { useState, useRef, useEffect, useCallback } from 'react';
import { ChevronDown } from 'lucide-react';

export default function FancySelect({ 
  value, 
  onChange, 
  options, 
  placeholder = 'Select an option',
  disabled = false,
  className = '',
  required = false,
  'aria-label': ariaLabel = ''
}) {
  const [open, setOpen] = useState(false);
  const [selectedValue, setSelectedValue] = useState(value || '');
  const selectRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    setSelectedValue(value || '');
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (optValue) => {
    setSelectedValue(optValue);
    setOpen(false);
    onChange(optValue);
  };

  const selectedOption = options.find((o) => o.value === selectedValue) || { label: placeholder, value: '' };

  return (
    <div ref={containerRef} className={`fancy-select-container ${className}`} onClick={(e) => {
      if (e.target.closest('.fancy-select-trigger')) {
        setOpen(!open);
      }
    }}>
      <div className="fancy-select-trigger">
        <span className="fancy-select-label">{selectedOption.label}</span>
        <ChevronDown size={16} className={`fancy-select-chevron ${open ? 'rotate' : ''}`} />
      </div>
      {open && (
        <div className="fancy-select-dropdown">
          {options.map((opt) => (
            <div
              key={opt.value}
              className={`fancy-select-option ${selectedValue === opt.value ? 'selected' : ''}`}
              onClick={() => handleSelect(opt.value)}
            >
              {opt.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}