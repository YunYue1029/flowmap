import { useCallback, useEffect, useRef, useState } from 'react';
import type { Change } from '../../server/flows.ts';

// Sends a change. The server announces it, and useChanges reloads what shows it.
export function send(method: string, url: string, body?: object): Promise<unknown> {
  return request(url, { method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error('flowmap is not running.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message || `flowmap answered ${res.status}.`);
  return body as T;
}

export type Loaded<T> = { data: T | null; error: string | null; reload: () => void };

// Loads a url and keeps what is on screen while loading it again. Data for one
// url is never shown under another.
export function useLoad<T>(url: string | null): Loaded<T> {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null }>({ url: null, data: null, error: null });
  const latest = useRef(0);
  const reload = useCallback(() => {
    if (!url) return;
    const turn = ++latest.current;
    request<T>(url).then(
      (data) => {
        if (turn !== latest.current) return;
        // The same answer keeps the same object, so a refresh that changed
        // nothing does not lay the chart out again or move it.
        setState((s) => {
          const same = s.url === url && JSON.stringify(s.data) === JSON.stringify(data);
          return same && !s.error ? s : { url, data: same ? s.data : data, error: null };
        });
      },
      (err: Error) => {
        if (turn !== latest.current) return;
        setState((s) => ({ url, data: s.url === url ? s.data : null, error: err.message }));
      },
    );
  }, [url]);
  useEffect(() => { reload(); return () => { latest.current += 1; }; }, [reload]);
  const current = state.url === url;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}

// Calls back when a flow is saved, and whenever something may have been missed:
// the connection came back, or the page was looked at again (files can also
// change under flowmap, by switching a git branch).
export function useChanges(onChange: (change: Change | null) => void): void {
  const handler = useRef(onChange);
  handler.current = onChange;
  useEffect(() => {
    const events = new EventSource('/api/events');
    let opened = false;
    events.onopen = () => { if (opened) handler.current(null); opened = true; };
    events.onmessage = (e) => handler.current(JSON.parse(e.data) as Change);
    const seen = () => { if (document.visibilityState === 'visible') handler.current(null); };
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('focus', seen);
    return () => {
      events.close();
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('focus', seen);
    };
  }, []);
}
