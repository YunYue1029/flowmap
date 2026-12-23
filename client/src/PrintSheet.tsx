// A flow on paper: the whole chart on one page, then what each step does. Written
// for people, so code locations and IDs stay out. The browser makes the PDF, so
// text stays text, in any language.
import type { FlowView, ProjectTree } from '../../server/flows.ts';
import type { Node } from '../../server/model.ts';
import { mainPath } from '../../server/order.ts';
import { withLinks } from './links.ts';
import { Picture, pictureSize } from './Picture.tsx';

// What is left of an A4 landscape page inside its margins and under the title,
// in CSS pixels. The margins are set in styles.css.
const PAGE = { w: 1030, h: 630 };

export function PrintSheet({ view, tree }: { view: FlowView; tree: ProjectTree[] }) {
  const { project, flow } = view;
  const { w, h } = pictureSize(view);
  const main = mainPath(flow);
  const described = flow.nodes.filter((n) => n.description);
  const place = (n: Node) => (main.includes(n.id) ? main.indexOf(n.id) : main.length);
  const steps = described.filter((n) => n.kind !== 'source').sort((a, b) => place(a) - place(b));
  const sources = described.filter((n) => n.kind === 'source');
  // A reference to another flow reads as that flow's title.
  const text = (s: string) => withLinks(tree, s).map((part) => (typeof part === 'string' ? part : part.title)).join('');
  const list = (title: string, nodes: Node[]) => nodes.length > 0 && (
    <>
      <h2>{title}</h2>
      <div className="print-details">
        {nodes.map((n) => <article key={n.id}><h3>{n.title}</h3><p className="description">{text(n.description)}</p></article>)}
      </div>
    </>
  );
  return (
    <div className="print-sheet">
      <h1>{flow.title} <span className="quiet">{project}{flow.commit && ` · commit ${flow.commit.slice(0, 7)}`}</span></h1>
      <Picture view={view} scale={Math.min(1, PAGE.w / w, PAGE.h / h)} />
      {(flow.description || described.length > 0) && (
        <div className="print-text">
          {flow.description && <p className="description">{text(flow.description)}</p>}
          {list('Steps', steps)}
          {list('Data sources', sources)}
        </div>
      )}
    </div>
  );
}
