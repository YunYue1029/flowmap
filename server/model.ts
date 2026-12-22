// What a flow is. This schema is the single definition: HTTP, MCP and the files
// on disk are all checked against it.
import { z } from 'zod';
import { AppError } from './errors.ts';

export const Id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be kebab-case, like "validate-cart"');

// A project is known by the name of its root folder, as it is spelled there.
export const ProjectName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'must be a folder name, like "Digital_Employee"');

export const FlowRef = z.string()
  .regex(/^([A-Za-z0-9][A-Za-z0-9._-]*\/)?[a-z0-9]+(-[a-z0-9]+)*$/, 'must be a flow id, or project/flow for a flow in another project')
  .describe('The flow that expands this step: its id, or project/flow when it is in another project');

export const Location = z.object({
  file: z.string()
    .refine((p) => p.trim() !== '' && !/^([/\\~]|[A-Za-z]:)/.test(p) && !p.split(/[/\\]/).includes('..'),
      'must be relative to the project root, like "z/cve/lookup.py"')
    .describe('File or folder, relative to the project root and without the project name: z/cve/lookup.py'),
  symbol: z.string().min(1).optional().describe('Function, class, constant, or Class.method in that file. Preferred.'),
  line_text: z.string().min(1).optional()
    .describe('The exact text of one line, for code with no name of its own, such as a route registration'),
}).refine((l) => !(l.symbol && l.line_text), 'give symbol or line_text, not both');

export const Kind = z.enum(['start', 'step', 'decision', 'source', 'end']);

export const Node = z.object({
  id: Id,
  title: z.string().min(1).max(80),
  kind: Kind.default('step'),
  description: z.string().default(''),
  needs: z.string().default('').describe('What this step needs from earlier ones'),
  produces: z.string().default('').describe('What this step produces for later ones'),
  locations: z.array(Location).default([]),
  subflow: FlowRef.optional(),
});

export const Edge = z.object({
  from: Id,
  to: Id,
  type: z.enum(['next', 'reads', 'writes']).default('next')
    .describe('next: control flow. reads/writes: from the step, to a source node.'),
  label: z.string().default('').describe('The branch condition, or the data read or written'),
});

export const Commit = z.string().regex(/^[0-9a-f]{7,40}$/, 'must be a commit hash of 7 to 40 characters, like "cf6c426"')
  .describe('The project commit the whole flow was checked against: git rev-parse --short HEAD');

export const Flow = z.object({
  id: Id,
  title: z.string().min(1).max(120),
  description: z.string().default(''),
  commit: Commit.optional(),
  nodes: z.array(Node).min(1),
  edges: z.array(Edge).default([]),
}).superRefine((flow, ctx) => {
  const fail = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message });

  const byId = new Map<string, z.infer<typeof Node>>();
  flow.nodes.forEach((n, i) => {
    if (byId.has(n.id)) fail(['nodes', i, 'id'], `duplicate node id "${n.id}"`);
    byId.set(n.id, n);
    if (n.subflow === flow.id) fail(['nodes', i, 'subflow'], 'a flow cannot expand itself');
  });

  flow.edges.forEach((e, i) => {
    const from = byId.get(e.from);
    const to = byId.get(e.to);
    if (!from) fail(['edges', i, 'from'], `no node "${e.from}"`);
    if (!to) fail(['edges', i, 'to'], `no node "${e.to}"`);
    if (!from || !to) return;
    if (e.type === 'next') {
      if (from.kind === 'source' || to.kind === 'source') {
        fail(['edges', i], `"${e.from}" -> "${e.to}" touches a source; use type reads or writes`);
      }
      if (from.kind === 'end') fail(['edges', i, 'from'], `end node "${e.from}" cannot lead anywhere`);
    } else if (from.kind === 'source' || to.kind !== 'source') {
      fail(['edges', i], `a ${e.type} edge goes from a step to a source node`);
    }
  });

  flow.nodes.forEach((n, i) => {
    const out = flow.edges.filter((e) => e.type === 'next' && e.from === n.id);
    const unlabelled = out.filter((e) => !e.label.trim()).length;
    if (n.kind === 'decision') {
      if (out.length < 2) fail(['nodes', i], `decision "${n.id}" needs at least two outgoing next edges`);
      if (unlabelled) fail(['nodes', i], `every branch out of decision "${n.id}" needs a label`);
    } else if (unlabelled > 1) {
      fail(['nodes', i], `"${n.id}" has ${unlabelled} unlabelled next edges; label all but one`);
    }
  });
});

export type Kind = z.infer<typeof Kind>;
export type Location = z.infer<typeof Location>;
export type Node = z.infer<typeof Node>;
export type Edge = z.infer<typeof Edge>;
export type Flow = z.infer<typeof Flow>;

export function parseFlow(input: unknown): Flow {
  const result = Flow.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || 'flow'] = issue.message;
  const lines = Object.entries(fields).map(([at, message]) => `${at}: ${message}`);
  throw new AppError(400, 'invalid_flow', `The flow is not valid.\n${lines.join('\n')}`, fields);
}
