import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { z } from 'zod';
import { digestJSON } from '../../packages/core/journey-schema.js';
import { initializeMission, MissionController, readMission, scopeSchema } from '../../packages/agent/src/mission-controller.js';
import { previewPatch } from '../../packages/agent/src/approved-source.js';
import { createRepairProof } from '../../packages/core/repair-proof.js';

const projectId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,49}$/);
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const actionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('init'), project: projectId, hash }),
  z.strictObject({ kind: z.enum(['investigate', 'repair', 'cancel', 'recover']) }),
  z.strictObject({ kind: z.literal('review-contract'), hash, expected: z.string().trim().min(1).max(500) }),
  z.strictObject({ kind: z.literal('reject-patch'), hash, reason: z.string().trim().min(1).max(500) }),
  z.strictObject({ kind: z.enum(['approve-contract', 'approve-patch']), hash }),
]);
type Action = z.infer<typeof actionSchema>;
type Job = { signal: AbortController; done: Promise<void> };
type Project = { id: string; label: string; scope: unknown };

export interface MissionWorkspace {
  origin: string;
  url: string;
  close(): Promise<void>;
}

function publicError(error: unknown) {
  return error instanceof Error && !('code' in error) && !(error instanceof z.ZodError)
    ? error.message.split('\n')[0]?.replace(/https?:\/\/\S+/g, '[endpoint]').slice(0, 360)
    : 'The local operation could not be completed. Check the workspace terminal and mission receipt.';
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function body(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) throw new Error('Action exceeds 4 KiB.');
    chunks.push(chunk);
  }
  return actionSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
}

async function run(control: MissionController, action: Exclude<Action, { kind: 'init' }>) {
  switch (action.kind) {
    case 'investigate': return control.investigate();
    case 'repair': return control.repair();
    case 'cancel': return control.cancel();
    case 'recover': return control.recover();
    case 'review-contract': return control.reviseExpected(action.hash, action.expected);
    case 'reject-patch': return control.rejectPatch(action.hash, action.reason);
    case 'approve-contract': return control.approveContract(action.hash);
    case 'approve-patch': return control.approvePatch(action.hash);
  }
}

const media: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.zip': 'application/zip',
};

export async function createWorkspace(options: {
  projects: Project[]; stateRoot: string; dist: string; port?: number; allowCloud?: boolean;
}): Promise<MissionWorkspace> {
  const dist = realpathSync(options.dist);
  mkdirSync(options.stateRoot, {recursive: true, mode: 0o700});
  const stateRoot = realpathSync(options.stateRoot);
  const projects = options.projects.map(project => {
    const id = projectId.parse(project.id);
    const fullScope = scopeSchema.parse(project.scope);
    if (['gemini', 'anthropic'].includes(fullScope.provider.kind) && !options.allowCloud) {
      throw new Error('A cloud provider requires explicit consent for disclosure and billable inference.');
    }
    const { repo: _repo, publicRoot: _publicRoot, provider, ...reviewed } = fullScope;
    const scope = { ...reviewed, provider: { kind: provider.kind, model: provider.model, ollamaReasoning: provider.ollamaReasoning } };
    const directory = resolve(stateRoot, id);
    if (existsSync(directory) && (lstatSync(directory).isSymbolicLink() || !lstatSync(directory).isDirectory())) {
      throw new Error('The saved project directory must be a regular local directory.');
    }
    // A project may resume only its exact previous scope.
    const scopeHash = digestJSON(fullScope);
    if (existsSync(directory) && readMission(directory).scopeHash !== scopeHash) throw new Error('Saved mission belongs to a different project scope.');
    return { fullScope, directory, id, label: z.string().trim().min(1).max(100).parse(project.label), scope, scopeHash };
  });
  if (!projects.length || projects.length > 10 || new Set(projects.map(item => item.id)).size !== projects.length) {
    throw new Error('Provide between one and ten uniquely identified projects.');
  }
  const views = projects.map(({ id, label, scopeHash, scope }) => ({ id, label, scopeHash, scope }));
  const token = randomBytes(32).toString('base64url');
  const bearer = Buffer.from('Bearer ' + token);
  const jobs = new Map<string, Job>();
  const errors = new Map<string, string>();
  let origin = '';
  let closing = false;

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    if (closing || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== new URL(origin).host ||
        req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== origin) ||
        (req.method === 'POST' && req.headers.origin !== origin)) {
      return send(res, 403, { error: 'Request must originate from the local workspace.' });
    }
    const address = req.url ?? '/';
    if (!address.startsWith('/') || address.startsWith('//') || address.includes('\\')) return send(res, 400, { error: 'Invalid workspace route.' });
    const url = new URL(address, origin);
    const route = url.pathname;
    if (!route.startsWith('/api/')) {
      const file = route === '/' ? '/index.html' : route;
      if (req.method !== 'GET' || !/^\/(?:index\.html|favicon\.svg|tablift-capture\.zip|assets\/[\w.-]+)$/.test(file)) {
        return send(res, 404, { error: 'Workspace resource not found.' });
      }
      const filename = resolve(dist, '.' + file);
      if (!existsSync(filename) || !realpathSync(filename).startsWith(dist + sep) ||
          !lstatSync(filename).isFile() || lstatSync(filename).size > 10_000_000) {
        return send(res, 404, { error: 'Workspace resource not found.' });
      }
      res.writeHead(200, { 'Content-Type': media[extname(file)] ?? 'application/octet-stream' });
      return res.end(readFileSync(filename));
    }

    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (supplied.length !== bearer.length || !timingSafeEqual(supplied, bearer)) {
      return send(res, 401, { error: 'Open the private workspace URL shown in your terminal.' });
    }
    if (route === '/api/projects' && req.method === 'GET') return send(res, 200, views);
    const project = projects.find(item => item.id === url.searchParams.get('project'));
    if (!project) return send(res, 404, { error: 'Project is outside this workspace.' });
    const { id, directory, fullScope, scopeHash } = project;
    if (route === '/api/mission' && req.method === 'GET') {
      const busy = jobs.has(id);
      const error = errors.get(id);
      if (!existsSync(directory)) return send(res, 200, { busy, error });
      const state = readMission(directory);
      const receipt = new MissionController(directory, state, new AbortController().signal).receipt();
      const { draft, frozen, patch, proposal } = state;
      return send(res, 200, {
        busy, error, receipt, draft, draftHash: draft ? digestJSON(draft) : undefined, frozen, proposal, evidence: state.evidence,
        patch: patch ? previewPatch(patch) : undefined,
      });
    }
    if (route === '/api/proof' && req.method === 'GET') {
      if (!existsSync(directory)) return send(res, 409, { error: 'Verify an approved repair before exporting proof.' });
      const state = readMission(directory);
      if (state.phase !== 'VERIFIED') return send(res, 409, { error: 'Verify an approved repair before exporting proof.' });
      const receipt = new MissionController(directory, state, new AbortController().signal).receipt();
      return send(res, 200, createRepairProof({ contract: state.frozen, patch: state.patch, evidence: state.evidence, receipt }));
    }
    if (route !== '/api/actions' || req.method !== 'POST') return send(res, 404, { error: 'Action route not found.' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return send(res, 415, { error: 'Actions require application/json.' });
    }
    const parsed = await body(req);
    if (!parsed.success) return send(res, 400, { error: 'Invalid action or unexpected fields.' });
    const action = parsed.data;
    const active = jobs.get(id);
    if (active) {
      if (action.kind !== 'cancel') return send(res, 409, { error: 'A project operation is already running.' });
      active.signal.abort();
      return send(res, 202, { accepted: true });
    }
    if (action.kind === 'init') {
      if (action.project !== id || action.hash !== scopeHash || existsSync(directory)) {
        return send(res, 409, { error: 'Review the exact current scope before initializing this project.' });
      }
      initializeMission(directory, fullScope);
      return send(res, 201, { accepted: true });
    }
    if (!existsSync(directory)) return send(res, 409, { error: 'Authorize this project before starting a mission.' });
    const lock = resolve(directory, 'active.lock');
    if (action.kind === 'recover' && existsSync(lock)) {
      const pid = Number(readFileSync(lock, 'utf8'));
      if (!Number.isSafeInteger(pid) || pid <= 1) return send(res, 409, { error: 'Review the mission lock owner in your terminal.' });
      try {
        process.kill(pid, 0);
        return send(res, 409, { error: 'A mission process still owns this lock.' });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
        rmSync(lock);
      }
    }
    if (existsSync(lock)) return send(res, 409, { error: 'Another process owns this mission.' });
    const descriptor = openSync(lock, 'wx', 0o600);
    const cancellation = resolve(directory, 'cancel');
    const signal = new AbortController();
    const watcher = setInterval(() => { if (existsSync(cancellation)) signal.abort(); }, 100).unref();
    errors.delete(id);
    const done = Promise.resolve().then(async () => {
      let control: MissionController | undefined;
      try {
        writeFileSync(descriptor, String(process.pid));
        control = new MissionController(directory, readMission(directory), signal.signal);
        await run(control, action);
      } catch (error) {
        control?.fail(error);
        errors.set(id, publicError(error));
      } finally {
        clearInterval(watcher);
        closeSync(descriptor);
        rmSync(lock, { force: true });
        rmSync(cancellation, { force: true });
        jobs.delete(id);
      }
    });
    jobs.set(id, { signal, done });
    return send(res, 202, { accepted: true });
  }
  const server = createServer((req, res) => {
    void handle(req, res).catch(error => {
      if (!res.headersSent) send(res, error instanceof SyntaxError ? 400 : 409, { error: publicError(error) });
      else res.end();
    });
  });
  server.requestTimeout = 12_000;
  server.headersTimeout = 10_000;
  await new Promise<void>((ready, reject) => {
    server.once('error', reject);
    server.listen(z.number().int().min(0).max(65535).parse(options.port ?? 0), '127.0.0.1', ready);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not bind the workspace to loopback.');
  origin = 'http://127.0.0.1:' + address.port;
  return { origin, url: origin + '/#live=' + token, close: async () => {
    closing = true;
    const pending = [...jobs.values()];
    for (const job of pending) job.signal.abort();
    await Promise.allSettled(pending.map(job => job.done));
    await new Promise<void>(ready => server.close(() => ready()));
  } };
}
