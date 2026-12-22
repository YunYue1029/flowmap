// A flow on paper: the whole chart on one page, then the details of every step.
// The browser makes the PDF, so text stays text, in any language.
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { FlowView } from '../../server/flows.ts';
import type { Flow, Node } from '../../server/model.ts';
import { mainPath } from '../../server/order.ts';
import { rounded, sourceLines, StepFace } from './FlowChart.tsx';
import { layoutFlow } from './layout.ts';

// What is left of an A4 landscape page inside its margins and under the title,
// in CSS pixels. The margins are set in styles.css.
const PAGE = { w: 1030, h: 630 };

export function ExportPdf({ view }: { view: FlowView }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return undefined;
    // The browser names the file after the page's title.
    const title = document.title;
    document.title = `${view.project} - ${view.flow.title}`;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    return () => {
      document.title = title;
      window.removeEventListener('afterprint', done);
    };
  }, [printing, view]);

  const print = () => {
    flushSync(() => setPrinting(true));
    window.print();
  };
  return (
    <>
      <button type="button" onClick={print}>Export PDF</button>
      {printing && createPortal(<PrintSheet view={view} />, document.body)}
    </>
  );
}

function PrintSheet({ view: { project, flow } }: { view: FlowView }) {
  const main = mainPath(flow);
  const steps = [...main.map((id) => flow.nodes.find((n) => n.id === id)!), ...flow.nodes.filter((n) => n.kind !== 'source' && !main.includes(n.id))];
  const sources = flow.nodes.filter((n) => n.kind === 'source');
  const details = (n: Node) => <Details key={n.id} project={project} flow={flow} node={n} />;
  return (
    <div className="print-sheet">
      <section className="print-chart">
        <h1>{flow.title} <span className="quiet">{project}{flow.commit && ` · commit ${flow.commit.slice(0, 7)}`}</span></h1>
        <Chart flow={flow} />
      </section>
      {flow.description && <p className="description">{flow.description}</p>}
      <h2>Steps</h2>
      <div className="print-details">{steps.map(details)}</div>
      {sources.length > 0 && (
        <>
          <h2>Data sources</h2>
          <div className="print-details">{sources.map(details)}</div>
        </>
      )}
    </div>
  );
}

function Chart({ flow }: { flow: Flow }) {
  const { boxes, arrows, bounds } = useMemo(() => layoutFlow(flow), [flow]);
  const scale = Math.min(1, PAGE.w / bounds.w, PAGE.h / bounds.h);
  const at = (b: { x: number; y: number; w: number; h: number }) => ({ left: b.x - bounds.x, top: b.y - bounds.y, width: b.w, height: b.h });
  // zoom, not a transform: pages are broken by layout size, which a transform leaves alone.
  return (
    <div className="print-frame" style={{ width: bounds.w * scale, height: bounds.h * scale }}>
      <div className="print-canvas" style={{ width: bounds.w, height: bounds.h, zoom: scale }}>
        <svg width={bounds.w} height={bounds.h} viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`} overflow="visible">
          <marker id="print-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" />
          </marker>
          {arrows.map((a, i) => <path key={i} className="print-line" d={rounded(a.points)} markerEnd="url(#print-arrow)" />)}
        </svg>
        {arrows.map((a, i) => a.label && <span key={i} className="line-label" style={at(a.label)}>{a.edge.label}</span>)}
        {flow.nodes.map((n) => {
          const box = boxes.get(n.id);
          return box && (
            <div key={n.id} className="print-box" style={at(box)}>
              <div className={`node ${n.kind}`}>
                <StepFace title={n.title} kind={n.kind} sources={sourceLines(flow, n.id)} expands={Boolean(n.subflow)} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Details({ project, flow, node }: { project: string; flow: Flow; node: Node }) {
  const title = new Map(flow.nodes.map((n) => [n.id, n.title]));
  const to = (type: string) => flow.edges.filter((e) => e.type === type && e.from === node.id)
    .map((e) => `${title.get(e.to)}${e.label ? ` (${e.label})` : ''}`).join(', ');
  return (
    <article>
      <h3>{node.title}</h3>
      <code className="quiet">{project}/{flow.id}/{node.id}</code>
      {node.description && <p className="description">{node.description}</p>}
      <dl>
        <Row name="Needs">{node.needs}</Row>
        <Row name="Produces">{node.produces}</Row>
        <Row name="Reads">{to('reads')}</Row>
        <Row name="Writes">{to('writes')}</Row>
        <Row name="Next">{to('next')}</Row>
        <Row name="Code">
          {node.locations.length > 0 && node.locations.map((l, i) => (
            <code key={i}>{project}/{l.file} <span className="code-name">{l.symbol ?? l.line_text}</span></code>
          ))}
        </Row>
      </dl>
    </article>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return children ? <div><dt>{name}</dt><dd>{children}</dd></div> : null;
}
