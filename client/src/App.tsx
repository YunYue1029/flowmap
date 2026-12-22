import { ReactFlowProvider } from '@xyflow/react';
import type { FlowView, ProjectTree } from '../../server/flows.ts';
import { useChanges, useLoad } from './api.ts';
import { CommitTag } from './CommitTag.tsx';
import { Export } from './Export.tsx';
import { FlowChart } from './FlowChart.tsx';
import { usedIn } from './links.ts';
import type { Link } from './links.ts';
import { usePlace } from './place.ts';
import { Sidebar } from './Sidebar.tsx';
import { Failure } from './ui.tsx';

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
            <FlowChart view={flow.data} tree={tree.data ?? NO_TREE} selected={place.node} />
            <div className="chart-actions">
              <Export view={flow.data} tree={tree.data ?? NO_TREE} />
              <CommitTag commit={flow.data.flow.commit} />
              <UsedIn links={usedIn(tree.data ?? NO_TREE, flow.data.project, flow.data.flow.id)} />
            </div>
          </ReactFlowProvider>
        )}
      </main>
    </div>
  );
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
