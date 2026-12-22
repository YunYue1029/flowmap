import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { Tooltip } from './ui.tsx';

// A "⋯" button with a few actions behind it. Closes on Escape, or when focus or
// a click goes elsewhere.
export function Menu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); button.current?.focus(); };

  useEffect(() => {
    if (!open) return undefined;
    box.current?.querySelector<HTMLElement>('.menu-items button')?.focus();
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); close(); }
  };
  const onBlur = (e: FocusEvent) => {
    if (e.relatedTarget && !box.current?.contains(e.relatedTarget as Node)) setOpen(false);
  };
  return (
    <div className="menu" ref={box} onKeyDown={onKeyDown} onBlur={onBlur}>
      <Tooltip text={label}>
        <button type="button" className="icon" ref={button} aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h.01M8 8h.01M13 8h.01" strokeLinecap="round" strokeWidth="2.5" /></svg>
        </button>
      </Tooltip>
      {open && <div className="menu-items">{children(close)}</div>}
    </div>
  );
}
