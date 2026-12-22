import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { config } from './config.ts';
import { AppError } from './errors.ts';
import * as flows from './flows.ts';
import type { Change } from './flows.ts';
import { isLocalRequest } from './guard.ts';
import { handleMcp } from './mcp.ts';

const FolderName = z.object({ name: z.string() });
const FlowFolder = z.object({ folder: z.string().nullable() });

const app = express();
app.disable('x-powered-by');

app.use((req, _res, next) => {
  if (!isLocalRequest(req.headers.host, req.headers.origin)) {
    throw new AppError(403, 'not_local', 'flowmap only answers requests from this machine.');
  }
  next();
});

app.post('/mcp', express.json({ limit: '4mb' }), (req, res, next) => { handleMcp(req, res).catch(next); });
app.all('/mcp', (_req, res) => { res.status(405).set('Allow', 'POST').end(); });

app.get('/api/health', (_req, res) => { res.json({ ok: true }); });
app.get('/api/tree', (_req, res) => { res.json(flows.getTree()); });
app.get('/api/projects/:project/flows/:flow', (req, res) => {
  res.json(flows.getFlow(req.params.project, req.params.flow));
});
app.get('/api/projects/:project/flows/:flow/nodes/:node', (req, res) => {
  const { project, flow, node } = req.params;
  res.json(flows.getNode(`${project}/${flow}/${node}`));
});

app.use('/api/projects', express.json({ limit: '10kb' }));
app.post('/api/projects/:project/folders', (req, res) => {
  const { name } = parseBody(FolderName, req.body);
  res.status(201).json(flows.createFolder(req.params.project, name));
});
app.patch('/api/projects/:project/folders/:folder', (req, res) => {
  const { name } = parseBody(FolderName, req.body);
  res.json(flows.renameFolder(req.params.project, req.params.folder, name));
});
app.delete('/api/projects/:project/folders/:folder', (req, res) => {
  res.json(flows.deleteFolder(req.params.project, req.params.folder));
});
app.put('/api/projects/:project/flows/:flow/folder', (req, res) => {
  const { folder } = parseBody(FlowFolder, req.body);
  res.json(flows.moveFlow(req.params.project, req.params.flow, folder));
});

// Tells open pages that a flow changed; they fetch it again themselves.
app.get('/api/events', (_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  res.write(': connected\n\n');
  const send = (change: Change) => { res.write(`data: ${JSON.stringify(change)}\n\n`); };
  const beat = setInterval(() => res.write(': \n\n'), 25_000);
  flows.changes.on('change', send);
  res.on('close', () => { clearInterval(beat); flows.changes.off('change', send); });
});

app.use('/api', (req) => { throw new AppError(404, 'not_found', `No route ${req.method} ${req.originalUrl}.`); });

if (fs.existsSync(config.clientDir)) {
  app.use(express.static(config.clientDir));
  app.get('*', (_req, res) => { res.sendFile(path.join(config.clientDir, 'index.html')); });
}

app.use((err: Error & { status?: number }, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) { next(err); return; }
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, fields: err.fields } });
    return;
  }
  if (err.status && err.status < 500) { // express's own: a body that is not JSON, or too large
    res.status(err.status).json({ error: { code: 'bad_request', message: 'The request could not be read.' } });
    return;
  }
  const id = randomUUID();
  console.error(id, err);
  res.status(500).json({ error: { code: 'internal', message: `Something went wrong (request ${id}).` } });
});

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const fields = Object.fromEntries(result.error.issues.map((i) => [i.path.join('.') || 'body', i.message]));
  throw new AppError(400, 'invalid_request', 'The request is not valid.', fields);
}

const server = app.listen(config.port, config.host, () => {
  console.log(`flowmap on http://localhost:${config.port}  (MCP: http://localhost:${config.port}/mcp)`);
});

// An open event stream would otherwise keep the process alive after a stop.
const stop = () => { server.close(() => process.exit(0)); server.closeAllConnections(); };
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
