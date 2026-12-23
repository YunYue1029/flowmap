// The whole chart as one SVG that needs nothing around it: no stylesheet, no page.
// The PNG, SVG and PDF exports are all this picture. Always light, for paper.
import type { FlowView } from '../../server/flows.ts';
import { rounded, sourceLines } from './FlowChart.tsx';
import { layoutFlow } from './layout.ts';
import type { Mark } from './layout.ts';
import type { Box } from './route.ts';

const COLOR = { page: '#ffffff', box: '#f6f7f9', border: '#8d929c', line: '#5c616b', text: '#17181a', muted: '#565a63', decision: '#6d4fd0', accent: '#1d4ed8', start: '#15803d', end: '#3f434b' };
const FAMILY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', sans-serif";
const TITLE = { size: 13, weight: 600, leading: 17 };
const SMALL = { size: 12, weight: 400, leading: 16 };
type Font = typeof TITLE;

export type PictureSize = { w: number; h: number };

export function pictureSize({ flow, positions }: FlowView, margin = 0): PictureSize {
  const { bounds } = layoutFlow(flow, positions);
  return { w: bounds.w + 2 * margin, h: bounds.h + 2 * margin };
}

export function Picture({ view, margin = 0, scale = 1 }: { view: FlowView; margin?: number; scale?: number }) {
  const { flow, positions } = view;
  const { boxes, marks, arrows, bounds } = layoutFlow(flow, positions);
  const { w, h } = pictureSize(view, margin);
  const [x, y] = [bounds.x - margin, bounds.y - margin];
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={w * scale} height={h * scale} viewBox={`${x} ${y} ${w} ${h}`} fontFamily={FAMILY} textAnchor="middle">
      <marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" fill={COLOR.line} />
      </marker>
      <rect x={x} y={y} width={w} height={h} fill={COLOR.page} />
      {arrows.map((a, i) => <path key={i} d={rounded(a.points)} fill="none" stroke={COLOR.line} strokeWidth="1.5" markerEnd="url(#tip)" />)}
      {arrows.map((a, i) => a.label && (
        <g key={i}>
          <rect x={a.label.x} y={a.label.y} width={a.label.w} height={a.label.h} fill={COLOR.page} />
          <Lines lines={wrap(a.edge.label, a.label.w - 8, 1, SMALL)} font={SMALL} fill={COLOR.muted} x={a.label.x + a.label.w / 2} top={a.label.y + 2} />
        </g>
      ))}
      {flow.nodes.map((n) => {
        const box = boxes.get(n.id);
        return box && <Step key={n.id} box={box} kind={n.kind} title={n.title} sources={sourceLines(flow, n.id)} expands={Boolean(n.subflow)} />;
      })}
      {[...marks].map(([id, mark]) => <Badge key={id} mark={mark} />)}
    </svg>
  );
}

function Step({ box, kind, title, sources, expands }: { box: Box; kind: string; title: string; sources: string[]; expands: boolean }) {
  const { x, y, w, h } = box;
  const decision = kind === 'decision';
  const width = w - (decision ? 88 : 24);
  const head = wrap(title, width, 2, TITLE);
  const below = sources.flatMap((s) => wrap(s, width, 2, SMALL));
  const top = y + (h - head.length * TITLE.leading - below.length * SMALL.leading) / 2;
  const middle = x + w / 2;
  return (
    <g>
      {decision
        ? <polygon points={`${middle},${y + 1} ${x + w - 1},${y + h / 2} ${middle},${y + h - 1} ${x + 1},${y + h / 2}`} fill={COLOR.box} stroke={COLOR.decision} />
        : <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx={kind === 'start' || kind === 'end' ? h / 2 : 8} fill={COLOR.box} stroke={COLOR.border} />}
      <Lines lines={head} font={TITLE} fill={COLOR.text} x={middle} top={top} />
      <Lines lines={below} font={SMALL} fill={COLOR.muted} x={middle} top={top + head.length * TITLE.leading} />
      {expands && (
        <>
          <rect x={x + w - 70} y={y - 10} width="62" height="20" rx="10" fill={COLOR.page} stroke={COLOR.accent} />
          <text x={x + w - 39} y={y + 4} fontSize="11" fill={COLOR.accent}>Sub-flow</text>
        </>
      )}
    </g>
  );
}

function Badge({ mark: { text, box } }: { mark: Mark }) {
  return (
    <>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={box.h / 2} fill={text === 'Start' ? COLOR.start : COLOR.end} />
      <text x={box.x + box.w / 2} y={box.y + 14} fontSize="11" fontWeight="600" fill={COLOR.page}>{text}</text>
    </>
  );
}

function Lines({ lines, font, fill, x, top }: { lines: string[]; font: Font; fill: string; x: number; top: number }) {
  return (
    <>
      {lines.map((line, i) => (
        <text key={i} x={x} y={top + i * font.leading + font.leading * 0.76} fontSize={font.size} fontWeight={font.weight} fill={fill}>{line}</text>
      ))}
    </>
  );
}

// SVG does not wrap text. Breaks between words, or between any two characters of
// a script written without spaces, and ends the last line with "…" if cut.
function wrap(text: string, width: number, max: number, font: Font): string[] {
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = `${font.weight} ${font.size}px ${FAMILY}`;
  const fits = (s: string) => pen.measureText(s).width <= width;
  const pieces = (text.match(/[\u2e80-\uffff]|[^\s\u2e80-\uffff]+|\s+/g) ?? []).flatMap((p) => (fits(p) ? [p] : [...p]));

  const lines = [''];
  for (const p of pieces) {
    const last = lines.length - 1;
    if (fits(lines[last]! + p.trimEnd())) lines[last] += p;
    else lines.push(p.trimStart());
  }
  const clean = lines.map((l) => l.trim()).filter(Boolean);
  if (clean.length <= max) return clean;
  let end = clean[max - 1]!;
  while (end && !fits(`${end}…`)) end = [...end].slice(0, -1).join('');
  return [...clean.slice(0, max - 1), `${end}…`];
}
