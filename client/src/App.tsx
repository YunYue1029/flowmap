import { ReactFlowProvider } from '@xyflow/react';
import type { FlowView } from '../../server/flows.ts';
import { useChanges, useLoad } from './api.ts';
import { FlowChart } from './FlowChart.tsx';
import { usePlace } from './place.ts';
import { Sidebar } from './Sidebar.tsx';
import { Failure } from './ui.tsx';

export function App() {
  const place = usePlace();
  const projects = useLoad<string[]>('/api/projects');
  const flow = useLoad<FlowView>(place.project && place.flow ? `/api/projects/${place.project}/flows/${place.flow}` : null);

  useChanges((change) => {
    projects.reload();
    if (!change || (change.project === place.project && change.flow === place.flow)) flow.reload();
  });

  return (
    <div className="app">
      <Sidebar projects={projects} place={place} />
      <main className="stage">
        {!place.flow && <p className="quiet center">No flow selected</p>}
        {place.flow && !flow.data && !flow.error && <p className="quiet center" role="status">Loading…</p>}
        {place.flow && flow.error && <div className={flow.data ? 'stage-alert' : 'center'}><Failure message={flow.error} retry={flow.reload} /></div>}
        {flow.data && (
          <ReactFlowProvider key={`${place.project}/${place.flow}`}>
            <FlowChart view={flow.data} selected={place.node} />
          </ReactFlowProvider>
        )}
      </main>
    </div>
  );
}
