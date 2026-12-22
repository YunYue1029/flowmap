import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, PointerEvent, ReactNode } from 'react';
import type { ProjectTree } from '../../server/flows.ts';
import { send } from './api.ts';
import type { Loaded } from './api.ts';
import { Menu } from './Menu.tsx';
import { nestFlows } from './nest.ts';
import type { Nested } from './nest.ts';
import { hrefFor } from './place.ts';
import type { Place } from './place.ts';
import { searchTree } from './search.ts';
import type { Found } from './search.ts';
import { Failure, Tooltip } from './ui.tsx';
import { useFlowDrag } from './useFlowDrag.ts';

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
      {found.map((p) => (
        <Project
          key={p.project}
          shown={p}
          all={tree.data!.find((t) => t.project === p.project)!}
          searching={searching}
          place={place}
        />
      ))}
    </nav>
  );
}

type ProjectProps = { shown: Found; all: ProjectTree; searching: boolean; place: Place };

function Project({ shown, all, searching, place }: ProjectProps) {
  const { project, folders } = all;
  const counts = new Map(folders.map((name) => [name, all.flows.filter((f) => f.folder === name).length]));
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/projects/${project}`;

  const move = (flow: string, folder: string | null) => {
    setError(null);
    send('PUT', `${base}/flows/${flow}/folder`, { folder }).catch((err: Error) => setError(err.message));
  };
  const { drag, start } = useFlowDrag(project, (flow, folder) => {
    if (all.flows.find((f) => f.id === flow)?.folder !== folder) move(flow, folder);
  });
  const roots = nestFlows(project, shown.flows);
  const row = ({ flow: f, children }: Nested<Found['flows'][number]>) => (
    <FlowRow key={f.id} flow={f} project={project} folders={folders} place={place} move={(folder) => move(f.id, folder)} grab={(e) => start(e, f.id, f.title)}>
      {children.length > 0 && <ul className="nested">{children.map(row)}</ul>}
    </FlowRow>
  );
  return (
    <section className={drag?.over === null ? 'drop' : undefined} data-project={project}>
      <div className="row">
        <h2>{project}</h2>
        <Tooltip text="New folder">
          <button type="button" className="icon" aria-label={`New folder in ${project}`} onClick={() => setAdding(true)}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 12.5v-9h4l1.5 2h7.5v7zM8 7.5v3M6.5 9h3" fill="none" /></svg>
          </button>
        </Tooltip>
      </div>
      {error && <p className="problem" role="alert">{error}</p>}
      {adding && (
        <NameForm action="Create folder" save={(name) => send('POST', `${base}/folders`, { name })} close={() => setAdding(false)} />
      )}
      {shown.folders.map((name) => (
        <Folder
          key={name}
          project={project}
          name={name}
          searching={searching}
          count={counts.get(name) ?? 0}
          others={all.flows.filter((f) => f.folder !== name)}
          over={drag?.over === name}
          add={(flow) => move(flow, name)}
        >
          {roots.filter((n) => n.flow.folder === name).map(row)}
        </Folder>
      ))}
      <ul>{roots.filter((n) => n.flow.folder === null).map(row)}</ul>
      {drag && <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>{drag.title}</div>}
    </section>
  );
}

type FolderProps = {
  project: string; name: string; searching: boolean; count: number;
  others: ProjectTree['flows']; over: boolean; add: (flow: string) => void; children: ReactNode;
};

function Folder({ project, name, searching, count, others, over, add, children }: FolderProps) {
  const url = `/api/projects/${project}/folders/${encodeURIComponent(name)}`;
  const key = `flowmap:closed:${project}/${name}`;
  const [closed, setClosed] = useState(() => localStorage.getItem(key) !== null);
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const open = searching || !closed;
  const list = useId();

  const setOpen = (value: boolean) => {
    if (value) localStorage.removeItem(key); else localStorage.setItem(key, '1');
    setClosed(!value);
  };
  // A flow that was just added should be seen arriving.
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current) setOpen(true);
    before.current = count;
  });
  const remove = () => send('DELETE', url).then(() => localStorage.removeItem(key), (err: Error) => setError(err.message));

  if (renaming) {
    return <NameForm action="Rename folder" initial={name} save={(to) => send('PATCH', url, { name: to })} close={() => setRenaming(false)} />;
  }
  return (
    <div className={`folder${over ? ' drop' : ''}`} data-project={project} data-folder={name}>
      <div className="row item">
        <button type="button" className="folder-name" aria-expanded={open} aria-controls={list} onClick={() => setOpen(closed)}>
          <svg viewBox="0 0 16 16" aria-hidden="true" className={open ? 'open' : ''}><path d="M6 4l4 4-4 4" fill="none" /></svg>
          <span>{name}</span>
        </button>
        <Menu label={`Actions for folder ${name}`}>
          {(close) => (
            <FolderActions count={count} pick={() => { close(); setOpen(true); setPicking(true); }} rename={() => setRenaming(true)} remove={() => { close(); void remove(); }} cancel={close} />
          )}
        </Menu>
      </div>
      {error && <p className="problem" role="alert">{error}</p>}
      <div id={list} className="folder-body" hidden={!open}>
        <ul>{children}</ul>
        {picking && <FlowPicker flows={others} add={add} close={() => setPicking(false)} />}
        {!picking && count === 0 && <button type="button" className="add-flow" onClick={() => setPicking(true)}>Add flow</button>}
      </div>
    </div>
  );
}

// Stays open until it is closed, so several flows can be added in a row.
function FlowPicker({ flows, add, close }: { flows: ProjectTree['flows']; add: (flow: string) => void; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const title = useId();
  useEffect(() => { box.current?.querySelector('button')?.focus(); }, []);
  return (
    <div className="picker" ref={box} role="group" aria-labelledby={title} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <h3 id={title}>Add flow</h3>
      {flows.length === 0 && <p className="quiet">No other flows</p>}
      <ul>
        {flows.map((f) => (
          <li key={f.id}>
            <button type="button" onClick={() => add(f.id)}>
              <span className="flow-title">{f.title}</span>
              {f.folder && <span className="quiet">{f.folder}</span>}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={close}>Done</button>
    </div>
  );
}

// Mounted only while the menu is open, so a confirmation left behind is gone the
// next time.
type FolderActionsProps = { count: number; pick: () => void; rename: () => void; remove: () => void; cancel: () => void };

function FolderActions({ count, pick, rename, remove, cancel }: FolderActionsProps) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <>
        <button type="button" className="danger" onClick={remove}>Delete folder, keep flows</button>
        <button type="button" autoFocus onClick={cancel}>Cancel</button>
      </>
    );
  }
  return (
    <>
      <button type="button" onClick={pick}>Add flow</button>
      <button type="button" onClick={rename}>Rename folder</button>
      <button type="button" onClick={count ? () => setConfirming(true) : remove}>Delete folder</button>
    </>
  );
}

type FlowRowProps = {
  flow: Found['flows'][number]; project: string; folders: string[]; place: Place;
  move: (folder: string | null) => void; grab: (e: PointerEvent) => void; children?: ReactNode;
};

function FlowRow({ flow, project, folders, place, move, grab, children }: FlowRowProps) {
  const current = place.project === project && place.flow === flow.id;
  const targets = [...(flow.folder === null ? [] : [null]), ...folders.filter((f) => f !== flow.folder)];
  return (
    <li>
      <div className="row item">
        <a href={hrefFor(project, flow.id)} aria-current={current ? 'page' : undefined} draggable={false} onPointerDown={folders.length > 0 ? grab : undefined}>
          <span className="flow-title">{flow.title}</span>
          {flow.error && <span className="badge">Invalid</span>}
        </a>
        {targets.length > 0 && (
          <Menu label={`Move ${flow.title}`}>
            {(close) => targets.map((t) => (
              <button key={t ?? ''} type="button" onClick={() => { close(); move(t); }}>{t === null ? 'Move out of folder' : `Move to ${t}`}</button>
            ))}
          </Menu>
        )}
      </div>
      {flow.hits.length > 0 && (
        <ul className="hits">
          {flow.hits.map((s) => <li key={s.id}><a href={hrefFor(project, flow.id, s.id)}>{s.title}</a></li>)}
        </ul>
      )}
      {children}
    </li>
  );
}

type NameFormProps = { action: string; initial?: string; save: (name: string) => Promise<unknown>; close: () => void };

function NameForm({ action, initial = '', save, close }: NameFormProps) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    save(name).then(close, (err: Error) => {
      setError(err.message);
      setSaving(false);
      input.current?.focus();
    });
  };
  return (
    <form className="name-form" onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <label htmlFor={id}>Folder name</label>
      <input
        id={id}
        ref={input}
        autoFocus
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onFocus={(e) => e.target.select()}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && <p className="problem" id={`${id}-error`} role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" disabled={saving}>{action}</button>
        <button type="button" onClick={close}>Cancel</button>
        {saving && <span className="quiet" role="status">Saving…</span>}
      </div>
    </form>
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
