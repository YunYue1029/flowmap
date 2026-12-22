import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ProjectTree } from '../../server/flows.ts';
import type { Loaded } from './api.ts';
import { nestFlows } from './nest.ts';
import type { Nested } from './nest.ts';
import { hrefFor } from './place.ts';
import type { Place } from './place.ts';
import { searchTree } from './search.ts';
import type { Found } from './search.ts';
import { Failure } from './ui.tsx';

export function Sidebar({ tree, place }: { tree: Loaded<ProjectTree[]>; place: Place }) {
  const [query, setQuery] = useState('');
  const found = useMemo(() => searchTree(tree.data ?? [], query), [tree.data, query]);
  const searching = query.trim() !== '';
  return (
    <nav className="sidebar" aria-label="Flows">
      <h1>flowmap</h1>
      {tree.data && tree.data.length > 0 && (
        <input
          type="search"
          className="search"
          aria-label="Search flows and steps"
          placeholder="Search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); } }}
        />
      )}
      {tree.error && <Failure message={tree.error} retry={tree.reload} />}
      {!tree.data && !tree.error && <p className="quiet" role="status">Loading…</p>}
      {tree.data?.length === 0 && <Connect />}
      {searching && tree.data && found.length === 0 && (
        <div className="no-match">
          <p className="quiet" role="status">No matches</p>
          <button type="button" onClick={() => setQuery('')}>Clear search</button>
        </div>
      )}
      {found.map((p) => <Project key={p.project} found={p} searching={searching} place={place} />)}
    </nav>
  );
}

function Project({ found: { project, flows }, searching, place }: { found: Found; searching: boolean; place: Place }) {
  const [kept, setOpen] = useOpen(project);
  const open = searching || kept;
  const list = useId();
  // Jumping to a flow in a folded project should show where it is.
  const here = place.project === project ? place.flow : null;
  const before = useRef(here);
  useEffect(() => {
    if (here && here !== before.current) setOpen(true);
    before.current = here;
  });

  const row = ({ flow, children }: Nested<Found['flows'][number]>) => (
    <FlowRow key={flow.id} flow={flow} project={project} current={here === flow.id}>
      {children.length > 0 && <ul className="nested">{children.map(row)}</ul>}
    </FlowRow>
  );
  return (
    <section className={open ? undefined : 'closed'}>
      <h2>
        <button type="button" className="row" aria-expanded={open} aria-controls={list} onClick={() => setOpen(!kept)}>
          <svg viewBox="0 0 16 16" aria-hidden="true" className={open ? 'open' : ''}><path d="M6 4l4 4-4 4" fill="none" /></svg>
          <span>{project}</span>
        </button>
      </h2>
      <ul id={list} hidden={!open}>{nestFlows(project, flows).map(row)}</ul>
    </section>
  );
}

// Whether a project is unfolded, remembered in this browser.
function useOpen(project: string): [boolean, (open: boolean) => void] {
  const key = `flowmap:closed:${project}`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) === null);
  const set = (value: boolean) => {
    if (value) localStorage.removeItem(key); else localStorage.setItem(key, '1');
    setOpen(value);
  };
  return [open, set];
}

type FlowRowProps = { flow: Found['flows'][number]; project: string; current: boolean; children?: ReactNode };

function FlowRow({ flow, project, current, children }: FlowRowProps) {
  return (
    <li>
      <a className="row" href={hrefFor(project, flow.id)} aria-current={current ? 'page' : undefined}>
        <span className="flow-title">{flow.title}</span>
        {flow.error && <span className="badge">Invalid</span>}
      </a>
      {flow.hits.length > 0 && (
        <ul className="hits">
          {flow.hits.map((s) => <li key={s.id}><a href={hrefFor(project, flow.id, s.id)}>{s.title}</a></li>)}
        </ul>
      )}
      {children}
    </li>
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
