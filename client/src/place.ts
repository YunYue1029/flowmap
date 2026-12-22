// What is on screen lives in the address (#/project/flow/node), so a reload, the
// back button and a bookmark all work, and it reads the same as a reference.
import { useSyncExternalStore } from 'react';

export type Place = { project: string | null; flow: string | null; node: string | null };

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export function usePlace(): Place {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [project, flow, node] = hash.replace(/^#\/?/, '').split('/');
  return { project: project || null, flow: flow || null, node: node || null };
}

export const hrefFor = (...parts: string[]) => `#/${parts.join('/')}`;
export const go = (...parts: string[]) => { window.location.hash = hrefFor(...parts); };
