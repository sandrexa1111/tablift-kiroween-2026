/**
 * Native correctness property suite for the TABLIFT V4 workspace.
 *
 * Uses a single real loopback workspace started against a fixture scope built
 * in mkdtemp.  Properties are checked with fast-check; no mocks touch the
 * workspace internals.
 *
 * Four property families:
 *   1. Alternate bearer values are always rejected (401).
 *   2. Out-of-project identifiers in the ?project= query are always rejected (404).
 *   3. Invalid exact-hash approvals at initialization are always rejected (409).
 *   4. Unrecognized / extra action fields are always rejected (400) with no state change.
 *
 * Positive assertions confirm the real session scope remains accessible throughout.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import fc from 'fast-check';
import { createWorkspace } from '../apps/mission/workspace.js';

// ---------------------------------------------------------------------------
// Arbitraries (token-independent; token-dependent ones are built inside test)
// ---------------------------------------------------------------------------

/** A project identifier matching the workspace schema that is not 'workshop'. */
const otherProjectId = fc
  .stringMatching(/^[a-z0-9][a-z0-9-]{0,49}$/)
  .filter(id => id !== 'workshop');

/** A well-formed 64-lowercase-hex hash, excluding a known value. */
const wrongHexHash = (realHash: string) =>
  fc.stringMatching(/^[0-9a-f]{64}$/).filter(h => h !== realHash);

/** An action body with an extra unrecognized field alongside a valid kind. */
const actionWithExtraField = fc.record({
  kind: fc.constant('cancel'),
  extra: fc.string({ minLength: 1, maxLength: 40 }),
});

/** An action body whose kind is not in the recognized discriminated union. */
const actionWithUnknownKind = fc.record({
  kind: fc.string({ minLength: 1, maxLength: 20 }).filter(
    k => !['init', 'investigate', 'repair', 'cancel', 'recover',
           'review-contract', 'reject-patch', 'approve-contract', 'approve-patch'].includes(k),
  ),
});

// ---------------------------------------------------------------------------
// Main test
// ---------------------------------------------------------------------------

test('workspace property suite: bearer, project, hash and action field invariants', async (t) => {
  // -------------------------------------------------------------------------
  // Fixture: build starter scope and minimal dist tree in a temp directory
  // -------------------------------------------------------------------------
  const temp = mkdtempSync(resolve(tmpdir(), 'tablift-wsprops-'));

  try {
    const starter = resolve(temp, 'starter');
    execFileSync(process.execPath, ['scripts/workshop-scope.mjs', starter]);
    const scope = JSON.parse(readFileSync(resolve(starter, 'scope.json'), 'utf8')) as unknown;

    const dist = resolve(temp, 'dist');
    mkdirSync(resolve(dist, 'assets'), { recursive: true });
    writeFileSync(
      resolve(dist, 'index.html'),
      '<!doctype html><title>TABLIFT workspace-properties fixture</title>',
    );

    const stateRoot = resolve(temp, 'state');
    const workspace = await createWorkspace({
      projects: [{ id: 'workshop', label: 'Workshop', scope }],
      stateRoot,
      dist,
    });

    const { origin } = workspace;
    const token = new URL(workspace.url).hash.slice('#live='.length);

    // Convenience wrappers
    const auth = { Authorization: 'Bearer ' + token };

    const get = (route: string, extra: Record<string, string> = {}) =>
      fetch(origin + route, { headers: { ...auth, ...extra } });

    const postAction = (body: unknown, projectId = 'workshop') =>
      fetch(origin + '/api/actions?project=' + projectId, {
        method: 'POST',
        headers: { ...auth, Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    try {
      // ---------------------------------------------------------------------
      // Positive baseline: real session scope is accessible
      // ---------------------------------------------------------------------
      const projectsRes = await get('/api/projects');
      assert.equal(projectsRes.status, 200, 'Valid token: GET /api/projects returns 200');

      const projects = await projectsRes.json() as { id: string; scopeHash: string }[];
      assert.equal(projects.length, 1, 'Exactly one project registered');
      assert.equal(projects[0]!.id, 'workshop', 'Project id is workshop');

      const { scopeHash } = projects[0]!;
      assert.match(scopeHash, /^[0-9a-f]{64}$/, 'scopeHash is a 64-hex string');

      const missionRes = await get('/api/mission?project=workshop');
      assert.equal(missionRes.status, 200, 'Valid token: GET /api/mission returns 200');
      const missionInitial = await missionRes.json() as { busy: boolean; receipt?: unknown };
      assert.equal(missionInitial.busy, false, 'No job running at start');
      assert.equal(missionInitial.receipt, undefined, 'No mission state at start');

      // ---------------------------------------------------------------------
      // Property 1: Alternate bearer values are always rejected (401)
      //
      // We test four distinct categories of wrong credential:
      //   a) Same length (43 chars) but different value
      //   b) Shorter than 43 chars
      //   c) Longer than 43 chars
      //   d) Non-base64url strings (empty, scheme mismatch, arbitrary)
      // ---------------------------------------------------------------------
      await t.test('P1a: same-length wrong-value bearer → 401', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.stringMatching(/^[A-Za-z0-9_-]{43}$/).filter(s => s !== token),
            async (wrongToken) => {
              const res = await fetch(origin + '/api/projects', {
                headers: { Authorization: 'Bearer ' + wrongToken },
              });
              assert.equal(res.status, 401);
            },
          ),
          { numRuns: 50, seed: 20250201 },
        );
      });

      await t.test('P1b: shorter bearer → 401', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.integer({ min: 0, max: 42 }).chain(len =>
              fc.stringMatching(/^[A-Za-z0-9_-]*$/)
                .map(s => s.slice(0, len).padEnd(len, 'a'))
                .filter(s => s.length === len),
            ),
            async (shortToken) => {
              const res = await fetch(origin + '/api/projects', {
                headers: { Authorization: 'Bearer ' + shortToken },
              });
              assert.equal(res.status, 401);
            },
          ),
          { numRuns: 30, seed: 20250202 },
        );
      });

      await t.test('P1c: longer bearer → 401', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.integer({ min: 44, max: 88 }).chain(len =>
              fc.stringMatching(/^[A-Za-z0-9_-]+$/)
                .map(s => s.slice(0, len).padEnd(len, 'b'))
                .filter(s => s.length === len),
            ),
            async (longToken) => {
              const res = await fetch(origin + '/api/projects', {
                headers: { Authorization: 'Bearer ' + longToken },
              });
              assert.equal(res.status, 401);
            },
          ),
          { numRuns: 30, seed: 20250203 },
        );
      });

      await t.test('P1d: non-base64url / empty / wrong-scheme credential → 401', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.oneof(
              fc.constant(''),
              fc.constant('Basic dXNlcjpwYXNz'),
              fc.constant('Bearer'),
              fc.constant('Bearer '),
              fc.stringMatching(/^[0-9a-f]{1,80}$/).map(s => 'Bearer ' + s).filter(s => s !== 'Bearer ' + token),
            ),
            async (credential) => {
              const res = await fetch(origin + '/api/projects', {
                headers: { Authorization: credential },
              });
              assert.equal(res.status, 401);
            },
          ),
          { numRuns: 30, seed: 20250204 },
        );
      });

      // ---------------------------------------------------------------------
      // Property 2: Out-of-workspace project identifiers are rejected (404)
      // ---------------------------------------------------------------------
      await t.test('P2a: unknown project in GET /api/mission → 404', async () => {
        await fc.assert(
          fc.asyncProperty(otherProjectId, async (otherId) => {
            const res = await get('/api/mission?project=' + encodeURIComponent(otherId));
            assert.equal(res.status, 404);
          }),
          { numRuns: 50, seed: 20250205 },
        );
      });

      await t.test('P2b: unknown project in POST /api/actions → 404', async () => {
        await fc.assert(
          fc.asyncProperty(otherProjectId, async (otherId) => {
            const res = await postAction({ kind: 'cancel' }, otherId);
            assert.equal(res.status, 404);
          }),
          { numRuns: 50, seed: 20250206 },
        );
      });

      // ---------------------------------------------------------------------
      // Property 3: Invalid exact-hash init approvals are rejected (409) and
      // create no mission state.
      // ---------------------------------------------------------------------
      await t.test('P3a: init with wrong hash → 409, no state created', async () => {
        await fc.assert(
          fc.asyncProperty(wrongHexHash(scopeHash), async (badHash) => {
            const res = await postAction({ kind: 'init', project: 'workshop', hash: badHash });
            assert.equal(res.status, 409);
            const mRes = await get('/api/mission?project=workshop');
            const mState = await mRes.json() as { receipt?: unknown };
            assert.equal(mState.receipt, undefined);
          }),
          { numRuns: 40, seed: 20250207 },
        );
      });

      await t.test('P3b: init with wrong project field in body → 409, no state created', async () => {
        await fc.assert(
          fc.asyncProperty(otherProjectId, async (otherId) => {
            // The ?project= query still routes to 'workshop', but action.project !== 'workshop'
            const res = await postAction({ kind: 'init', project: otherId, hash: scopeHash });
            assert.equal(res.status, 409);
            const mRes = await get('/api/mission?project=workshop');
            const mState = await mRes.json() as { receipt?: unknown };
            assert.equal(mState.receipt, undefined);
          }),
          { numRuns: 40, seed: 20250208 },
        );
      });

      // ---------------------------------------------------------------------
      // Property 4: Unrecognized / extra action fields are rejected (400) and
      // create no mission state.
      // ---------------------------------------------------------------------
      await t.test('P4a: action with extra unknown field → 400, no state created', async () => {
        await fc.assert(
          fc.asyncProperty(actionWithExtraField, async (badAction) => {
            const res = await postAction(badAction);
            assert.equal(res.status, 400);
            const mRes = await get('/api/mission?project=workshop');
            const mState = await mRes.json() as { receipt?: unknown };
            assert.equal(mState.receipt, undefined);
          }),
          { numRuns: 50, seed: 20250209 },
        );
      });

      await t.test('P4b: action with unrecognized kind → 400, no state created', async () => {
        await fc.assert(
          fc.asyncProperty(actionWithUnknownKind, async (badAction) => {
            const res = await postAction(badAction);
            assert.equal(res.status, 400);
            const mRes = await get('/api/mission?project=workshop');
            const mState = await mRes.json() as { receipt?: unknown };
            assert.equal(mState.receipt, undefined);
          }),
          { numRuns: 50, seed: 20250210 },
        );
      });

      // ---------------------------------------------------------------------
      // Positive confirmation: session scope remains accessible after all runs
      // ---------------------------------------------------------------------
      const finalProjects = await (await get('/api/projects')).json() as { id: string }[];
      assert.equal(finalProjects[0]!.id, 'workshop',
        'Session scope still accessible after all property checks');

      const finalMission = await (await get('/api/mission?project=workshop')).json() as {
        busy: boolean; receipt?: unknown;
      };
      assert.equal(finalMission.busy, false, 'No job running after all property checks');
      assert.equal(finalMission.receipt, undefined,
        'No mission state was created by any rejected action');

    } finally {
      await workspace.close();
    }
  } finally {
    rmSync(temp, { force: true, recursive: true });
  }
});
