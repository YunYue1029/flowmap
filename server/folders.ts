// Which folder each flow is filed in: data/folders.json. Kept apart from the
// flows, so an agent replacing a flow cannot lose its place.
import path from 'node:path';
import { z } from 'zod';
import { config } from './config.ts';
import { AppError } from './errors.ts';
import { readJson, writeJson } from './files.ts';

const Folders = z.object({ names: z.array(z.string()), flows: z.record(z.string(), z.string()) });
type Folders = z.infer<typeof Folders>;
const Name = z.string().trim().min(1, 'cannot be empty').max(60, 'is longer than 60 characters');

const file = () => path.join(config.dataDir, 'folders.json');

function readAll(): Map<string, Folders> {
  const json = readJson(file());
  return new Map(Object.entries(json === undefined ? {} : z.record(z.string(), Folders).parse(json)));
}

const foldersOf = (all: Map<string, Folders>, project: string): Folders => all.get(project) ?? { names: [], flows: {} };

export function listFolders(project: string): { names: string[]; folderOf: (flow: string) => string | null } {
  const { names, flows } = foldersOf(readAll(), project);
  const filed = new Map(Object.entries(flows));
  return { names, folderOf: (flow) => filed.get(flow) ?? null };
}

export function createFolder(project: string, input: string): string {
  return change(project, (f) => {
    const name = newName(f, input);
    f.names.push(name);
    return name;
  });
}

export function renameFolder(project: string, from: string, input: string): string {
  return change(project, (f) => {
    const old = known(f, from);
    const name = newName(f, input, old);
    f.names = f.names.map((n) => (n === old ? name : n));
    f.flows = Object.fromEntries(Object.entries(f.flows).map(([id, n]) => [id, n === old ? name : n]));
    return name;
  });
}

// The flows in it are kept; they are just not in a folder any more.
export function deleteFolder(project: string, input: string): void {
  change(project, (f) => {
    const name = known(f, input);
    f.names = f.names.filter((n) => n !== name);
    f.flows = Object.fromEntries(Object.entries(f.flows).filter(([, n]) => n !== name));
  });
}

export function fileFlow(project: string, flow: string, folder: string | null): void {
  change(project, (f) => {
    const rest = Object.entries(f.flows).filter(([id]) => id !== flow);
    f.flows = Object.fromEntries(folder === null ? rest : [...rest, [flow, known(f, folder)]]);
  });
}

// For an agent, which names a folder without first creating it.
export function ensureFolder(project: string, input: string): string {
  return find(foldersOf(readAll(), project), input) ?? createFolder(project, input);
}

export function checkFolderName(input: string): string {
  const name = Name.safeParse(input);
  if (name.success) return name.data;
  const message = `A folder name ${name.error.issues[0]!.message}.`;
  throw new AppError(400, 'invalid_folder', message, { name: message });
}

function change<T>(project: string, edit: (f: Folders) => T): T {
  const all = readAll();
  const folders = foldersOf(all, project);
  const result = edit(folders);
  folders.names.sort((a, b) => a.localeCompare(b));
  all.set(project, folders);
  writeJson(file(), Object.fromEntries(all));
  return result;
}

const find = (f: Folders, name: string) => f.names.find((n) => n.toLowerCase() === name.trim().toLowerCase());

function known(f: Folders, name: string): string {
  const found = find(f, name);
  if (!found) throw new AppError(404, 'folder_not_found', `There is no folder "${name}".`);
  return found;
}

function newName(f: Folders, input: string, renaming?: string): string {
  const name = checkFolderName(input);
  const taken = find(f, name);
  if (taken && taken !== renaming) {
    const message = `There is already a folder "${taken}".`;
    throw new AppError(409, 'folder_exists', message, { name: message });
  }
  return name;
}
