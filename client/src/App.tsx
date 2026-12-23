import { useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import type { FlowView, ProjectTree } from '../../server/flows.ts';
import type { Positions } from '../../server/positions.ts';
import { useChanges, useLoad } from './api.ts';
import { CommitTag } from './CommitTag.tsx';
import { Export } from './Export.tsx';
import { FlowChart } from './FlowChart.tsx';
import { usedIn } from './links.ts';
import type { Link } from './links.ts';
import { usePlace } from './place.ts';
import { Sidebar } from './Sidebar.tsx';
import { Failure } from './ui.tsx';
import { usePositions } from './usePositions.ts';

const NO_TREE: ProjectTree[] = [];

export function App() {
  const place = usePlace();
  const tree = useLoad<ProjectTree[]>('/api/tree');
  const flow = useLoad<FlowView>(place.project && place.flow ? `/api/projects/${place.project}/flows/${place.flow}` : null);

  useChanges((change) => {
    tree.reload();
    if (!change || (change.project === place.project && change.flow === place.flow)) flow.reload();
  });

  return (
    <div className="app">
      <Sidebar tree={tree} place={place} />
      <main className="stage">
        {!place.flow && <p className="quiet center">No flow selected</p>}
        {place.flow && !flow.data && !flow.error && <p className="quiet center" role="status">Loading…</p>}
        {place.flow && flow.error && <div className={flow.data ? 'stage-alert' : 'center'}><Failure message={flow.error} retry={flow.reload} /></div>}
        {flow.data && (
          <ReactFlowProvider key={`${place.project}/${place.flow}`}>
            <OpenFlow stored={flow.data} tree={tree.data ?? NO_TREE} selected={place.node} />
          </ReactFlowProvider>
        )}
      </main>
    </div>
  );
}

function OpenFlow({ stored, tree, selected }: { stored: FlowView; tree: ProjectTree[]; selected: string | null }) {
  const { positions, save, failed } = usePositions(stored);
  const flow = useSame(stored.flow);
  const view = useMemo(() => ({ project: stored.project, flow, positions }), [stored.project, flow, positions]);
  const [undo, setUndo] = useState<Positions | null>(null);
  const [arranged, setArranged] = useState(0);
  // Swaps the user's arrangement for the automatic one, and back.
  const swap = () => {
    save(positions ? null : undo);
    setUndo(positions);
    setArranged(arranged + 1);
  };
  return (
    <>
      <FlowChart view={view} tree={tree} selected={selected} arranged={arranged} onMove={(p) => { setUndo(null); save(p); }} />
      <div className="chart-actions">
        <Export view={view} tree={tree} />
        {(positions || undo) && <button type="button" onClick={swap}>{positions ? 'Auto arrange' : 'Undo arrange'}</button>}
        <CommitTag commit={view.flow.commit} />
        <UsedIn links={usedIn(tree, view.project, view.flow.id)} />
      </div>
      {failed && <div className="move-alert"><Failure message={`The steps were not moved. ${failed.message}`} retry={() => save(failed.positions)} /></div>}
    </>
  );
}

// Keeps the object while its content is the same: moving steps loads the flow
// again, and that alone must not lay it out or center it again.
function useSame<T>(value: T): T {
  const kept = useRef(value);
  if (kept.current !== value && JSON.stringify(kept.current) !== JSON.stringify(value)) kept.current = value;
  return kept.current;
}

// The way back out of a sub-flow.
function UsedIn({ links }: { links: Link[] }) {
  if (!links.length) return null;
  return (
    <span className="used-in">
      <span className="quiet">Used in</span>
      {links.map((l) => <a key={l.href} href={l.href}>{l.title}</a>)}
    </span>
  );
}
