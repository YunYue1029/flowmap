import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BaseEdge, ControlButton, Controls, EdgeLabelRenderer, Handle, Position, ReactFlow, useReactFlow } from '@xyflow/react';
import type { Edge, EdgeProps, Node, NodeProps } from '@xyflow/react';
import type { FlowView, ProjectTree } from '../../server/flows.ts';
import type { Flow, Kind } from '../../server/model.ts';
import type { Positions } from '../../server/positions.ts';
import { layoutFlow } from './layout.ts';
import type { Arrow, Layout, Mark } from './layout.ts';
import { subflowOf } from './links.ts';
import type { Link } from './links.ts';
import { settle, snap } from './moved.ts';
import { NodeNote } from './NodeNote.tsx';
import { go } from './place.ts';
import type { Point } from './route.ts';

type StepData = {
  title: string; kind: string; sources: string[]; expands: boolean; subflow: Link | null;
  mark: (Mark['box'] & { text: string }) | null; selected: boolean; open: () => void;
};
type StepNode = Node<StepData, 'step'>;
type ArrowEdge = Edge<{ arrow: Arrow; lit: boolean }, 'arrow'>;

type FlowChartProps = {
  view: FlowView; tree: ProjectTree[]; selected: string | null;
  arranged: number; // changes when all steps moved at once, to show the whole flow again
  onMove: (positions: Positions) => void;
};

const EXTENT: [[number, number], [number, number]] = [[-3000, -3000], [3000, 3000]];

const nodeTypes = { step: StepBox };
const edgeTypes = { arrow: ArrowLine };

export function FlowChart({ view, tree, selected, arranged, onMove }: FlowChartProps) {
  const { flow, project, positions } = view;
  const { setViewport, getViewport } = useReactFlow();
  const stage = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLElement>(null);
  const settled = useMemo(() => layoutFlow(flow, positions), [flow, positions]);

  // While a step is dragged it follows the mouse, and the arrows follow it as
  // fast as they can be drawn.
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [id, x, y] = [drag?.id, snap(drag?.x ?? 0), snap(drag?.y ?? 0)];
  const target = useDeferredValue(useMemo(() => (id === undefined ? null : { id, x, y }), [id, x, y]));
  const dragged = useMemo(() => (target ? layoutFlow(flow, { ...positionsOf(settled), [target.id]: { x: target.x, y: target.y } }) : null), [flow, settled, target]);
  const layout = (drag && dragged) || settled;
  const drop = (moved: { id: string; position: { x: number; y: number } }) => {
    setDrag(null);
    const others = [...settled.boxes].filter(([other]) => other !== moved.id).map(([, box]) => box);
    const to = settle({ ...settled.boxes.get(moved.id)!, ...moved.position }, others);
    onMove({ ...positionsOf(settled), [moved.id]: { x: to.x, y: to.y } });
  };
  const known = selected !== null && flow.nodes.some((n) => n.id === selected);

  const nodes = useMemo<StepNode[]>(() => {
    return flow.nodes.filter((n) => layout.boxes.has(n.id)).map((n) => {
      const box = layout.boxes.get(n.id)!;
      const mark = layout.marks.get(n.id);
      return {
        id: n.id,
        type: 'step',
        position: drag?.id === n.id ? { x: drag.x, y: drag.y } : { x: box.x, y: box.y },
        width: box.w,
        height: box.h,
        data: {
          title: n.title,
          kind: n.kind,
          sources: sourceLines(flow, n.id),
          expands: Boolean(n.subflow),
          subflow: subflowOf(tree, project, flow.id, n.id),
          mark: mark ? { text: mark.text, ...mark.box, x: mark.box.x - box.x, y: mark.box.y - box.y } : null,
          selected: n.id === selected,
          open: () => go(project, flow.id, n.id),
        },
      };
    });
  }, [flow, project, tree, layout, drag, selected]);

  const edges = useMemo<ArrowEdge[]>(() => layout.arrows.map((arrow, i) => {
    const lit = selected !== null && (arrow.edge.from === selected || arrow.edge.to === selected);
    return { id: String(i), type: 'arrow', source: arrow.edge.from, target: arrow.edge.to, data: { arrow, lit }, zIndex: lit ? 1 : 0 };
  }), [layout, selected]);

  // Moving a step must not move the view, so these read the layout when called.
  const latest = useRef(settled);
  latest.current = settled;

  // Puts the selected step in the middle of the space the note leaves free.
  const center = useCallback((duration: number) => {
    const box = selected ? latest.current.boxes.get(selected) : undefined;
    if (!box || !stage.current) return;
    const area = stage.current.getBoundingClientRect();
    const free = freeSpace(area, note.current?.getBoundingClientRect());
    const zoom = Math.max(getViewport().zoom, 0.8);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void setViewport({
      x: (free.left + free.right) / 2 - (box.x + box.w / 2) * zoom,
      y: area.height / 2 - (box.y + box.h / 2) * zoom,
      zoom,
    }, { duration: still ? 0 : duration });
  }, [selected, setViewport, getViewport]);
  useEffect(() => { center(350); }, [center, flow]);

  const fit = useCallback(() => {
    if (!stage.current) return;
    const { width, height } = stage.current.getBoundingClientRect();
    const { x, y, w, h } = latest.current.bounds;
    const margin = 48;
    const zoom = Math.min(1, Math.max(0.2, Math.min((width - 2 * margin) / w, (height - 2 * margin) / h)));
    void setViewport({ x: width / 2 - (x + w / 2) * zoom, y: height / 2 - (y + h / 2) * zoom, zoom });
  }, [setViewport]);
  useEffect(() => { if (arranged) fit(); }, [arranged, fit]);

  const close = useCallback(() => go(project, flow.id), [project, flow.id]);

  return (
    <div className="chart" ref={stage}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={() => { fit(); if (known) center(0); }}
        minZoom={0.2}
        maxZoom={2}
        nodesDraggable
        nodeDragThreshold={5}
        nodeClickDistance={5}
        nodeExtent={EXTENT}
        onNodeDrag={(_, n) => setDrag({ id: n.id, ...n.position })}
        onNodeDragStop={(_, n) => drop(n)}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        paneClickDistance={5}
        colorMode="dark"
      >
        <Background gap={20} />
        <Controls showInteractive={false} showFitView={false} position="bottom-left">
          <ControlButton onClick={fit} aria-label="Show the whole flow" title="Show the whole flow">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4v1.5H3.5V6zM10 2h4v4h-1.5V3.5H10zM2 10h1.5v2.5H6V14H2zM12.5 10H14v4h-4v-1.5h2.5z" /></svg>
          </ControlButton>
        </Controls>
        <svg className="defs" aria-hidden="true">
          <defs>
            {['arrow', 'arrow-lit'].map((id) => (
              <marker key={id} id={id} className={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" />
              </marker>
            ))}
          </defs>
        </svg>
      </ReactFlow>
      {selected !== null && (
        <NodeNote key={flow.id} ref={note} view={view} tree={tree} id={selected} onClose={close} />
      )}
    </div>
  );
}

function positionsOf({ boxes }: Layout): Positions {
  return Object.fromEntries([...boxes].map(([id, { x, y }]) => [id, { x, y }]));
}

// The wider side of the stage next to the note, or all of it when the note
// leaves too little on either side.
function freeSpace(area: DOMRect, note: DOMRect | undefined): { left: number; right: number } {
  if (!note) return { left: 0, right: area.width };
  const left = note.left - area.left;
  const right = area.right - note.right;
  if (Math.max(left, right) < 240) return { left: 0, right: area.width };
  return left >= right ? { left: 0, right: left } : { left: note.right - area.left, right: area.width };
}

// The data a step touches, as shown under its title.
export function sourceLines(flow: Flow, id: string): string[] {
  const names = (type: string) => flow.edges.filter((e) => e.type === type && e.from === id)
    .map((e) => flow.nodes.find((n) => n.id === e.to)!.title).join(' · ');
  const reads = names('reads');
  const writes = names('writes');
  return [...(reads ? [reads] : []), ...(writes ? [`Writes ${writes}`] : [])];
}

function StepBox({ data }: NodeProps<StepNode>) {
  const kind = data.kind as Kind;
  const { mark } = data;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <button type="button" className={`node ${kind}`} aria-pressed={data.selected} onClick={data.open}>
        {kind === 'decision' && (
          <svg className="diamond" viewBox="0 0 200 120" aria-hidden="true"><polygon points="100,1 199,60 100,119 1,60" /></svg>
        )}
        {mark && (
          <span className={`flow-mark ${mark.text.toLowerCase()}`} style={{ left: mark.x, top: mark.y, width: mark.w, height: mark.h }}>{mark.text}</span>
        )}
        <span className="node-title">{data.title}</span>
        {data.sources.map((s) => <span key={s} className="node-sources">{s}</span>)}
        {data.expands && !data.subflow && <span className="node-mark">Sub-flow</span>}
      </button>
      {data.subflow && (
        <a className="node-mark nodrag" draggable={false} href={data.subflow.href} title={data.subflow.title} aria-label={`Open sub-flow ${data.subflow.title}`}>Sub-flow</a>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
}

function ArrowLine({ id, data }: EdgeProps<ArrowEdge>) {
  const { arrow, lit } = data!;
  const label = arrow.label;
  return (
    <>
      <BaseEdge id={id} path={rounded(arrow.points)} className={lit ? 'line lit' : 'line'} markerEnd={`url(#${lit ? 'arrow-lit' : 'arrow'})`} />
      {label && (
        <EdgeLabelRenderer>
          <span
            className={lit ? 'line-label lit' : 'line-label'}
            style={{ transform: `translate(${label.x}px, ${label.y}px)`, width: label.w, height: label.h }}
          >
            {arrow.edge.label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export function rounded(points: Point[], radius = 8): string {
  let d = `M${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const before = toward(b, a, radius);
    const after = toward(b, c, radius);
    d += ` L${before.x} ${before.y} Q${b.x} ${b.y} ${after.x} ${after.y}`;
  }
  const end = points[points.length - 1]!;
  return `${d} L${end.x} ${end.y}`;
}

const toward = (from: Point, to: Point, by: number): Point =>
  ({ x: from.x + Math.sign(to.x - from.x) * by, y: from.y + Math.sign(to.y - from.y) * by });
