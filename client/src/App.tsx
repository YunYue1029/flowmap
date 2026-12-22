import { ReactFlowProvider } from '@xyflow/react';
import type { FlowView, ProjectTree } from '../../server/flows.ts';
import { useChanges, useLoad } from './api.ts';
import { CommitTag } from './CommitTag.tsx';
import { FlowChart } from './FlowChart.tsx';
import { usePlace } from './place.ts';
import { ExportPdf } from './PrintSheet.tsx';
import { Sidebar } from './Sidebar.tsx';
import { Failure } from './ui.tsx';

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
            <FlowChart view={flow.data} selected={place.node} />
            <div className="chart-actions">
              <ExportPdf view={flow.data} />
              <CommitTag commit={flow.data.flow.commit} />
            </div>
          </ReactFlowProvider>
        )}
      </main>
    </div>
  );
}
