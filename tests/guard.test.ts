import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import fc from 'fast-check';
import { digestJSON, journeySchema, reviewedFields } from '../packages/core/journey-schema.js';
import { applyInWorktree, preparePatch, readApprovedSource, safeSourcePath } from '../packages/agent/src/approved-source.js';
import { approvedOrigin, approvedTarget, openBrowserSession } from '../packages/runner/browser-session.js';
import { executeJourney } from '../packages/runner/journey.js';
import { validateReport } from '../apps/web/src/schema.js';

test('canonical identities survive JSON key-order changes', () => {
  fc.assert(fc.property(fc.dictionary(fc.string(), fc.jsonValue()), value => {
    const reordered = Object.fromEntries(Object.entries(value).reverse());
    assert.equal(digestJSON(value), digestJSON(reordered));
  }), { seed: 24886, numRuns: 120 });
});

test('protected, absolute, encoded and traversing paths are denied', () => {
  fc.assert(fc.property(fc.constantFrom('../', '/', 'tests/', '.git/', 'scripts/', 'security/', '%2e%2e/', 'C:\\', 'a//'),
    fc.stringMatching(/^[a-z]{1,14}$/), (prefix, filename) => {
      assert.equal(safeSourcePath(prefix + filename + '.js'), false);
    }), { seed: 20126, numRuns: 120 });
});

test('import projection keeps prohibited private keys out after serialization', () => {
  fc.assert(fc.property(fc.uuid(), fc.uuid(), fc.string({ maxLength: 40 }).map(value => 'PRIVATE_CANARY_' + value),
    (reportId, eventId, secret) => {
      const result = validateReport({ schemaVersion: 1, id: reportId, source: 'extension', cookies: secret,
        events: [{ id: eventId, atMs: 1, kind: 'focus', tag: 'button', text: secret, nested: { password: secret } }] });
      if (result.ok) assert(!JSON.stringify(result.report).includes(secret));
    }), { seed: 20127, numRuns: 120 });
});

const contract = {
  schemaVersion: 1, id: 'target-reachability', title: 'Reach fixture', route: '/',
  expected: 'Reach the fixture button by Tab.', setup: { kind: 'fresh-page' },
  review: { state: 'approved', reviewedFields, reviewedAt: new Date().toISOString() },
  target: { kind: 'testId', value: 'ready' }, checks: [{ kind: 'reachableByTab', maxSteps: 3 }],
  limits: { timeoutMs: 8000 },
};

test('a malicious contract has no executable field and cannot choose an external target', async () => {
  assert.equal(journeySchema.safeParse({ ...contract, script: 'ignored instruction' }).success, false);
  assert.throws(() => approvedOrigin('https://example.test/'));
  assert.throws(() => approvedTarget(new URL('http://127.0.0.1/'), '//example.test/'));
  assert.throws(() => approvedTarget(new URL('http://127.0.0.1/'), '/%2e%2e/'));
  assert.equal((await executeJourney({ ...contract, review: { state: 'draft', reviewedFields: [] } }, 'http://127.0.0.1:1', 'test')).status, 'REVIEW_REQUIRED');
});

test('a separate origin receives no requests from an authorized browser or redirect', async () => {
  let outsideRequests = 0;
  const outside = createServer((_request, reply) => { outsideRequests++; reply.end('unexpected'); });
  const bind = (server: ReturnType<typeof createServer>) => new Promise<number>(done =>
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Could not bind test.');
      done(address.port);
    }));
  const outsidePort = await bind(outside);
  const served = createServer((request, reply) => {
    const external = 'http://127.0.0.1:' + outsidePort;
    if (request.url === '/redirect') {
      reply.writeHead(302, { location: external }).end();
    } else {
      reply.writeHead(200, { 'content-type': 'text/html' })
        .end('<!doctype html><button data-testid="ready">Ready</button><img src="' + external + '/canary">');
    }
  });
  const port = await bind(served);
  const origin = 'http://127.0.0.1:' + port;
  try {
    assert.equal((await executeJourney(contract, origin, 'test')).status, 'PASS');
    assert.equal((await executeJourney({ ...contract, route: '/redirect' }, origin, 'test')).status, 'SETUP_ERROR');
    assert.equal(outsideRequests, 0);
  } finally {
    served.closeAllConnections();
    outside.closeAllConnections();
    await Promise.all([new Promise<void>(done => served.close(() => done())), new Promise<void>(done => outside.close(() => done()))]);
  }
});

test('stale approvals and cancellation leave the approved source unchanged', () => {
  const folder = mkdtempSync(join(tmpdir(), 'tablift-policy-'));
  const checkout = join(folder, 'base');
  const original = '<div>Continue</div>\n';
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    git('init', '--quiet', checkout);
    writeFileSync(join(checkout, 'index.html'), original);
    git('-C', checkout, 'add', 'index.html');
    git('-C', checkout, '-c', 'user.name=TABLIFT test', '-c', 'user.email=test@example.test', 'commit', '-qm', 'Pin test source');
    const revision = git('-C', checkout, 'rev-parse', 'HEAD');
    const allowed = ['index.html'];
    const patch = preparePatch(checkout, allowed, revision, 'frozen', [
      { path: 'index.html', startLine: 1, endLine: 1, replacement: '<button>Continue</button>' },
    ]);
    const controlled = new AbortController();
    assert.throws(() => applyInWorktree(checkout, allowed, join(folder, 'candidate'), patch, 'stale', revision, 'frozen', controlled.signal));
    controlled.abort();
    assert.throws(() => applyInWorktree(checkout, allowed, join(folder, 'candidate'), patch, digestJSON(patch), revision, 'frozen', controlled.signal));
    assert.equal(readApprovedSource(checkout, allowed, 'index.html'), original);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
