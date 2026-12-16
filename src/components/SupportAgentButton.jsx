import { useEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';

const STORAGE_KEY = 'swint-support-agent-position';

export default function SupportAgentButton({ onClick }) {
  const buttonRef = useRef(null);
  const holdTimer = useRef(null);
  const dragState = useRef({ active: false, moved: false, side: 'right', top: null });
  const [position, setPosition] = useState(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && (saved.side === 'left' || saved.side === 'right') && Number.isFinite(saved.top)) {
        setPosition(saved);
      }
    } catch (error) {
      console.error('Could not restore the support shortcut position:', error);
    }
  }, []);

  useEffect(() => () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
  }, []);

  const startDrag = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragState.current.moved = false;
    dragState.current.active = event.pointerType === 'mouse';
    dragState.current.side = position?.side || (event.clientX < window.innerWidth / 2 ? 'left' : 'right');
    dragState.current.top = position?.top ?? (window.innerHeight - 78);
    if (event.pointerType !== 'mouse') {
      holdTimer.current = window.setTimeout(() => {
        dragState.current.active = true;
        setDragging(true);
        buttonRef.current?.setPointerCapture?.(event.pointerId);
      }, 220);
    } else {
      setDragging(true);
      buttonRef.current?.setPointerCapture?.(event.pointerId);
    }
  };

  const moveDrag = (event) => {
    if (!dragState.current.active) return;
    dragState.current.moved = true;
    const size = 58;
    const margin = 20;
    const top = Math.max(margin, Math.min(window.innerHeight - size - margin, event.clientY - size / 2));
    const side = event.clientX < window.innerWidth / 2 ? 'left' : 'right';
    dragState.current.side = side;
    dragState.current.top = top;
    setPosition({ side, top });
  };

  const endDrag = (event) => {
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (!dragState.current.active) return;
    const snapped = {
      side: dragState.current.side,
      top: dragState.current.top,
    };
    setPosition(snapped);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapped));
    } catch (error) {
      console.error('Could not save the support shortcut position:', error);
    }
    setDragging(false);
    dragState.current.active = false;
    try {
      buttonRef.current?.releasePointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture may already have been released by the browser.
    }
  };

  const style = position
    ? position.side === 'left'
      ? { left: '20px', right: 'auto', top: `${position.top}px`, bottom: 'auto' }
      : { right: '20px', left: 'auto', top: `${position.top}px`, bottom: 'auto' }
    : undefined;

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`support-agent-button${position?.side === 'left' ? ' is-left' : ''}${dragging ? ' is-dragging' : ''}`}
      style={style}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClick={(event) => {
        if (dragState.current.moved) {
          event.preventDefault();
          dragState.current.moved = false;
          return;
        }
        onClick();
      }}
      aria-label="Open Support"
    >
      <MessageCircle size={23} strokeWidth={2.5} aria-hidden="true" />
      <span className="support-agent-button-label">Support</span>
    </button>
  );
}
