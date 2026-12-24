import { useEffect, useRef } from 'react';

export default function PrismCursor() {
  const cursorRef = useRef(null);

  useEffect(() => {
    if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return undefined;
    const cursor = cursorRef.current;
    if (!cursor) return undefined;

    const followPointer = (event) => {
      if (event.pointerType === 'touch') return;
      cursor.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0) translate(-50%,-50%)`;
      cursor.style.opacity = '1';
    };
    const hideCursor = () => { cursor.style.opacity = '0'; };

    window.addEventListener('pointermove', followPointer, { passive: true });
    window.addEventListener('blur', hideCursor);
    document.addEventListener('mouseleave', hideCursor);
    return () => {
      window.removeEventListener('pointermove', followPointer);
      window.removeEventListener('blur', hideCursor);
      document.removeEventListener('mouseleave', hideCursor);
    };
  }, []);

  return <span ref={cursorRef} className="swint-prism-cursor" aria-hidden="true" />;
}
