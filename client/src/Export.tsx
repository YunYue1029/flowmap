import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { FlowView, ProjectTree } from '../../server/flows.ts';
import { PrintSheet } from './PrintSheet.tsx';
import { fileName, saveImage } from './saveImage.tsx';

export function Export({ view, tree }: { view: FlowView; tree: ProjectTree[] }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [printing, setPrinting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    box.current?.querySelector<HTMLElement>('.menu button')?.focus();
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside, { capture: true });
    return () => document.removeEventListener('pointerdown', outside, { capture: true });
  }, [open]);

  useEffect(() => {
    if (!printing) return undefined;
    // The browser names the PDF after the page's title.
    const title = document.title;
    document.title = fileName(view);
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    return () => {
      document.title = title;
      window.removeEventListener('afterprint', done);
    };
  }, [printing, view]);

  const close = () => { setOpen(false); button.current?.focus(); };
  const print = () => {
    close();
    flushSync(() => setPrinting(true));
    window.print();
  };
  const save = (type: 'png' | 'svg') => {
    close();
    setFailed(false);
    saveImage(view, type).catch((err) => { console.error(err); setFailed(true); });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); close(); }
  };
  const onBlur = (e: FocusEvent) => {
    if (e.relatedTarget && !box.current?.contains(e.relatedTarget as Node)) setOpen(false);
  };
  return (
    <div className="export" ref={box} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button type="button" ref={button} aria-expanded={open} onClick={() => setOpen(!open)}>
        Export
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" /></svg>
      </button>
      {open && (
        <div className="menu">
          <button type="button" onClick={print}>PDF</button>
          <button type="button" onClick={() => save('png')}>PNG image</button>
          <button type="button" onClick={() => save('svg')}>SVG image</button>
        </div>
      )}
      {failed && <span className="export-failed" role="alert">Could not make the image</span>}
      {printing && createPortal(<PrintSheet view={view} tree={tree} />, document.body)}
    </div>
  );
}
