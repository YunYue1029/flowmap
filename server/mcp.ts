// The agent's side. Stateless: each request gets its own server, so restarting
// flowmap never strands a client on a session that no longer exists.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from './errors.ts';
import * as flows from './flows.ts';
import { INSTRUCTIONS } from './instructions.ts';
import { Commit, Edge, FlowRef, Id, Kind, Location, Node } from './model.ts';
import { listProjects } from './store.ts';

const Project = z.string().describe('Name of the project\'s root folder, like Digital_Employee. Not a path.');
const Ref = z.string().describe('Node reference: project/flow/node');

export async function handleMcp(req: Request, res: Response): Promise<void> {
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { void transport.close(); void server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

function createServer(): McpServer {
  const server = new McpServer({ name: 'flowmap', version: '0.1.0' }, { instructions: INSTRUCTIONS });

  server.registerTool('list_projects', {
    description: 'List the names of projects that have flows.',
    inputSchema: {},
  }, () => answer(() => listProjects()));

  server.registerTool('list_flows', {
    description: 'List a project\'s flows: id, title, description, commit and folder.',
    inputSchema: { project: Project },
  }, ({ project }) => answer(() => flows.listFlows(project)));

  server.registerTool('get_flow', {
    description: 'Get a whole flow in the shape save_flow takes.',
    inputSchema: { project: Project, flow: Id },
  }, ({ project, flow }) => answer(() => flows.getFlow(project, flow)));

  server.registerTool('save_flow', {
    description: 'Create a flow, or replace one whole. To change one, get_flow first and send every node back, keeping ids.',
    inputSchema: {
      project: Project,
      flow: z.object({
        id: Id,
        title: z.string(),
        description: z.string().optional().describe('What the feature does, and what triggers it'),
        commit: Commit.optional(),
        nodes: z.array(Node),
        edges: z.array(Edge),
      }),
      folder: z.string().optional()
        .describe('Sidebar folder to file the flow in, created if missing. Only when the user names one; omitted, the flow stays where it is.'),
    },
  }, ({ project, flow, folder }) => answer(() => flows.saveFlow(project, flow, folder)));

  server.registerTool('update_node', {
    description: 'Change some fields of one node. Omitted fields stay as they are; locations is replaced whole.',
    inputSchema: {
      ref: Ref,
      title: z.string().optional(),
      kind: Kind.optional(),
      description: z.string().optional(),
      needs: z.string().optional(),
      produces: z.string().optional(),
      locations: z.array(Location).optional(),
      subflow: FlowRef.optional(),
      commit: Commit.optional().describe('Current project commit. Only when the rest of the flow was checked against it too; omitted, the flow keeps its old one.'),
    },
  }, ({ ref, commit, ...patch }) => answer(() => flows.updateNode(ref, given(patch), commit)));

  server.registerTool('get_node', {
    description: 'Look up a node reference the user gave: the step, what comes before and after it, its data sources, and where its code is, relative to the project root.',
    inputSchema: { ref: Ref },
  }, ({ ref }) => answer(() => flows.getNode(ref)));

  server.registerTool('delete_flow', {
    description: 'Delete a flow. Only when the user asks for it.',
    inputSchema: { project: Project, flow: Id },
  }, ({ project, flow }) => answer(() => flows.deleteFlow(project, flow)));

  return server;
}

// Only the fields that were sent: an undefined one would erase what is stored.
function given<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function answer(run: () => unknown) {
  try {
    return { content: [{ type: 'text' as const, text: JSON.stringify(run()) }] };
  } catch (err) {
    if (!(err instanceof AppError)) console.error(err);
    const text = err instanceof AppError ? err.message : 'flowmap failed unexpectedly; its log has the details.';
    return { content: [{ type: 'text' as const, text }], isError: true };
  }
}
