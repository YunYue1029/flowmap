import { useState } from 'react';
import type { FlowSummary } from '../../server/flows.ts';
import { useChanges, useLoad } from './api.ts';
import type { Loaded } from './api.ts';
import { hrefFor } from './place.ts';
import type { Place } from './place.ts';
import { Failure } from './ui.tsx';

export function Sidebar({ projects, place }: { projects: Loaded<string[]>; place: Place }) {
  return (
    <nav className="sidebar" aria-label="Flows">
      <h1>flowmap</h1>
      {projects.error && <Failure message={projects.error} retry={projects.reload} />}
      {!projects.data && !projects.error && <p className="quiet" role="status">Loading…</p>}
      {projects.data?.length === 0 && <Connect />}
      {projects.data?.map((p) => <ProjectFlows key={p} project={p} place={place} />)}
    </nav>
  );
}

function ProjectFlows({ project, place }: { project: string; place: Place }) {
  const flows = useLoad<FlowSummary[]>(`/api/projects/${project}/flows`);
  useChanges((change) => { if (!change || change.project === project) flows.reload(); });
  return (
    <section>
      <h2>{project}</h2>
      {flows.error && <Failure message={flows.error} retry={flows.reload} />}
      {!flows.data && !flows.error && <p className="quiet" role="status">Loading…</p>}
      {flows.data?.length === 0 && <p className="quiet">No flows yet</p>}
      <ul>
        {flows.data?.map((f) => {
          const current = place.project === project && place.flow === f.id;
          return (
            <li key={f.id}>
              <a href={hrefFor(project, f.id)} aria-current={current ? 'page' : undefined}>
                <span className="flow-title">{f.title}</span>
                {f.error && <span className="badge">Invalid</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Connect() {
  // The page and MCP share a port, except in development.
  const port = import.meta.env.DEV ? '7630' : window.location.port;
  const command = `claude mcp add --transport http --scope user flowmap http://localhost:${port}/mcp`;
  const [label, setLabel] = useState('Copy connect command');
  const copy = () => navigator.clipboard.writeText(command).then(() => setLabel('Copied'), () => setLabel('Could not copy'));
  return (
    <div className="connect">
      <p className="quiet">No projects yet</p>
      <code>{command}</code>
      <button type="button" onClick={copy}>{label}</button>
    </div>
  );
}
