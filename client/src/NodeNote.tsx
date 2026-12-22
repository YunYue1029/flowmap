import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import type { FlowView, Neighbour, NodeLocation, NodeView, ProjectTree } from '../../server/flows.ts';
import { useChanges, useLoad } from './api.ts';
import { subflowOf, withLinks } from './links.ts';
import { hrefFor } from './place.ts';
import { Failure, Tooltip } from './ui.tsx';

type Props = { view: FlowView; tree: ProjectTree[]; id: string; onClose: () => void };

// Floats over the chart: it scrolls inside itself and can be dragged by its
// header, and the chart underneath keeps its full size.
export const NodeNote = forwardRef<HTMLElement, Props>(function NodeNote({ view, tree, id, onClose }, outer) {
  const ref = `${view.project}/${view.flow.id}/${id}`;
  const node = useLoad<NodeView>(`/api/projects/${view.project}/flows/${view.flow.id}/nodes/${id}`);
  const box = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useImperativeHandle(outer, () => box.current!, []);
  const drag = useDrag(box);

  const { reload } = node;
  useChanges((change) => {
    if (!change || (change.project === view.project && change.flow === view.flow.id)) reload();
  });
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = view.flow.nodes.find((n) => n.id === id);
  return (
    <aside className="note" ref={box} aria-label="Node details">
      <header {...drag}>
        <h2>{shown?.title ?? id}</h2>
        <Tooltip text="Close">
          <button type="button" className="icon" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </Tooltip>
      </header>
      <div className="note-body" ref={body} tabIndex={0} role="group" aria-label="Details">
        {node.error && <Failure message={node.error} retry={reload} />}
        {!node.data && !node.error && <p className="quiet" role="status">Loading…</p>}
        {node.data && <Details key={ref} view={node.data} tree={tree} project={view.project} />}
      </div>
    </aside>
  );
});

function Details({ view, tree, project }: { view: NodeView; tree: ProjectTree[]; project: string }) {
  const { node } = view;
  const subflow = subflowOf(tree, project, view.flow.id, node.id);
  return (
    <>
      {node.description && (
        <p className="description">
          {withLinks(tree, node.description).map((part, i) => (typeof part === 'string' ? part : <a key={i} href={part.href}>{part.title}</a>))}
        </p>
      )}
      <CopyReference value={view.ref} />
      {node.subflow && (
        <Part title="Sub-flow">{subflow ? <a href={subflow.href}>{subflow.title}</a> : <p className="quiet">{node.subflow} is not drawn yet</p>}</Part>
      )}
      {node.needs && <Part title="Needs"><p>{node.needs}</p></Part>}
      {node.produces && <Part title="Produces"><p>{node.produces}</p></Part>}
      <Links title="Reads" items={view.reads} />
      <Links title="Writes" items={view.writes} />
      <Links title="Used by" items={view.used_by} />
      {view.locations.length > 0 && (
        <Part title="Code">{view.locations.map((l) => <Code key={`${l.file} ${l.symbol ?? l.line_text ?? ''}`} at={l} />)}</Part>
      )}
      <Links title="Before" items={view.before} />
      <Links title="After" items={view.after} />
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3>{title}</h3>{children}</section>;
}

function Links({ title, items }: { title: string; items: Neighbour[] }) {
  if (!items.length) return null;
  return (
    <Part title={title}>
      <ul>
        {items.map((n, i) => (
          <li key={i}>
            <a href={hrefFor(n.ref)}>{n.title}</a>
            {n.label && <span className="quiet"> {n.label}</span>}
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Code({ at }: { at: NodeLocation }) {
  const name = at.symbol ?? at.line_text;
  return (
    <div className="code">
      <code>{at.path}</code>
      {name && <code className="code-name">{name}</code>}
    </div>
  );
}

function CopyReference({ value }: { value: string }) {
  const [label, setLabel] = useState('Copy');
  const copy = () => navigator.clipboard.writeText(value).then(() => setLabel('Copied'), () => setLabel('Could not copy'));
  return (
    <div className="reference">
      <h3>ID</h3>
      <code>{value}</code>
      <button type="button" onClick={copy} aria-label={`${label} ID`}>{label}</button>
    </div>
  );
}

// Moves the note within its stage. It stays wherever it is left while other
// nodes are opened.
function useDrag(box: React.RefObject<HTMLElement | null>) {
  const grab = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if ((e.target as Element).closest('button') || !box.current) return;
      grab.current = { x: e.clientX - box.current.offsetLeft, y: e.clientY - box.current.offsetTop };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const el = box.current;
      if (!grab.current || !el) return;
      const stage = el.offsetParent as HTMLElement;
      const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
      el.style.right = 'auto';
      el.style.left = `${clamp(e.clientX - grab.current.x, stage.clientWidth - el.offsetWidth)}px`;
      el.style.top = `${clamp(e.clientY - grab.current.y, stage.clientHeight - el.offsetHeight)}px`;
    },
    onPointerUp() { grab.current = null; },
    onPointerCancel() { grab.current = null; },
  };
}
