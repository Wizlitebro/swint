import { useLayoutEffect, useRef } from 'react';

export default function PillSelect({ children, ...props }) {
  const selectRef = useRef(null);

  useLayoutEffect(() => {
    if (typeof CSS === 'undefined' || !CSS.supports('appearance', 'base-select')) return undefined;
    const select = selectRef.current;
    if (!select) return undefined;

    // Add customizable-select markup after React renders to avoid invalid-nesting warnings.
    const button = document.createElement('button');
    button.type = 'button';
    const selectedContent = document.createElement('selectedcontent');
    button.append(selectedContent);
    select.prepend(button);
    return () => button.remove();
  }, []);

  return (
    <select {...props} ref={selectRef}>
      {children}
    </select>
  );
}
