// Dragging a flow into a folder, by following the pointer. Drop targets carry
// data-project, and data-folder when they are a folder; a flow can only land in
// its own project.
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

export type Drag = { flow: string; title: string; x: number; y: number; over: string | null | undefined };

const THRESHOLD = 5; // less than this is a click

export function useFlowDrag(project: string, onDrop: (flow: string, folder: string | null) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = (e: ReactPointerEvent, flow: string, title: string) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const from = { x: e.clientX, y: e.clientY };
    let current: Drag | null = null;

    const move = (ev: PointerEvent) => {
      if (!current && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < THRESHOLD) return;
      current = { flow, title, x: ev.clientX, y: ev.clientY, over: targetAt(ev.clientX, ev.clientY, project) };
      setDrag(current);
    };
    const end = () => {
      stop.current?.();
      if (!current) return;
      // Letting go also clicks whatever is under the pointer; that click is not meant.
      const swallow = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      if (current.over !== undefined) onDrop(flow, current.over);
    };
    const cancel = () => stop.current?.();
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && current) { ev.stopPropagation(); cancel(); } };

    stop.current?.();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, { capture: true });
    stop.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, { capture: true });
      stop.current = null;
      setDrag(null);
    };
  };
  return { drag, start };
}

// The folder under the pointer, null for the project itself, undefined for
// anywhere a flow cannot go.
function targetAt(x: number, y: number, project: string): string | null | undefined {
  const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-project]');
  if (!target || target.dataset.project !== project) return undefined;
  return target.dataset.folder ?? null;
}
