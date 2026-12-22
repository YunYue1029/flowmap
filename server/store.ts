// Flows on disk: data/flows/<project>/<flow>.json. A project is only a name —
// flowmap never learns where it is, and never reads its code. It exists while it
// has a flow.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import { AppError } from './errors.ts';
import { Id, ProjectName, parseFlow } from './model.ts';
import type { Flow } from './model.ts';

const flowsDir = () => path.join(config.dataDir, 'flows');

export function listProjects(): string[] {
  if (!fs.existsSync(flowsDir())) return [];
  return fs.readdirSync(flowsDir(), { withFileTypes: true })
    .filter((d) => d.isDirectory() && ProjectName.safeParse(d.name).success && flowIds(d.name).length > 0)
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));
}

// The name as it is stored. Letter case is ignored, so an agent writing
// digital_employee does not start a second Digital_Employee.
export function findProject(name: string): string {
  const known = listProjects();
  const found = known.find((p) => p.toLowerCase() === name.toLowerCase());
  if (found) return found;
  const others = known.length ? ` Known projects: ${known.join(', ')}.` : '';
  throw new AppError(404, 'project_not_found', `Project "${name}" has no flows yet; save_flow creates it.${others}`);
}

export function listFlowIds(project: string): string[] {
  return flowIds(findProject(project));
}

export function readFlow(project: string, id: string): Flow {
  const file = existingFile(findProject(project), id);
  let json: unknown;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new AppError(422, 'flow_unreadable', `The file of flow "${project}/${id}" is not valid JSON.`);
  }
  return parseFlow(json);
}

// Returns the project's name as stored.
export function writeFlow(project: string, flow: Flow): string {
  if (!ProjectName.safeParse(project).success) {
    throw new AppError(400, 'invalid_project', `"${project}" is not a project name. Use the name of its root folder, not a path.`);
  }
  const name = listProjects().find((p) => p.toLowerCase() === project.toLowerCase()) ?? project;
  const file = flowFile(name, flow.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Written beside the target and renamed over it, so a reader never sees half a file.
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(flow, null, 2)}\n`);
  fs.renameSync(tmp, file);
  return name;
}

export function removeFlow(project: string, id: string): void {
  fs.rmSync(existingFile(findProject(project), id));
}

function flowIds(project: string): string[] {
  return fs.readdirSync(path.join(flowsDir(), project))
    .filter((f) => f.endsWith('.json') && Id.safeParse(f.slice(0, -5)).success)
    .map((f) => f.slice(0, -5))
    .sort();
}

function existingFile(project: string, id: string): string {
  const file = Id.safeParse(id).success ? flowFile(project, id) : null;
  if (!file || !fs.existsSync(file)) {
    throw new AppError(404, 'flow_not_found', `Project "${project}" has no flow "${id}".`);
  }
  return file;
}

// Both parts are checked names by now, which is what keeps this in the folder.
const flowFile = (project: string, id: string) => path.join(flowsDir(), project, `${id}.json`);
