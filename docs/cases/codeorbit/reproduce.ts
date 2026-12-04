import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { digestJSON, journeySchema } from '../../../packages/core/journey-schema.js';
import { verifyRepairProof } from '../../../packages/core/repair-proof.js';
import { executeJourney } from '../../../packages/runner/journey.js';
import { serveStaticTarget } from '../../../packages/runner/static-target.js';

const upstream = 'https://github.com/LetsCook-Organization/CodeOrbit.git';
const revision = 'b1357bf77b60bbadde00f6c21ee68f98bdc55ea9';
const sourcePath = 'assets/js/components.js';
const publishedContract = '3ed94b139b33a3e63c3739a2a62ee7a37621a34da977896a1bd1ffd2e3ca5847';
const approvedPatch = '010733e40f77a22cbd7dcb0b61d6dbd8c831e3ed85c6b8704849a0f2bbb34f06';
const partialPatch = 'c7940f57060c81e3e0299f10a1ed32b69849c6502129c1e6300a01ffeb47ef78';
const partialContract = '8f8d0ddec58dc9d07ab67af411da0836c05924e4d8aea06e53234341caabb4f8';
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const { values } = parseArgs({ options: { 'include-partial': { type: 'boolean' } } });

function git(directory: string, ...args: string[]) {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'protocol.file.allow=never', '-C', directory, ...args], {
    encoding: 'utf8', timeout: 60_000,
    env: { PATH: process.env.PATH ?? '/bin:/usr/bin', LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd();
}

const proof = JSON.parse(await readFile(new URL('./runtime-generated.proof.json', import.meta.url), 'utf8'));
const integrity = verifyRepairProof(proof);
const contract = journeySchema.parse(JSON.parse(await readFile(new URL('./runtime-generated.contract.json', import.meta.url), 'utf8')));
const patch = fileURLToPath(new URL('./runtime-generated.patch', import.meta.url));
assert.equal(integrity.contractHash, publishedContract, 'Dossier differs from the published mission contract');
assert.equal(integrity.patchHash, approvedPatch, 'Dossier differs from the exact published approval');
assert.equal(digestJSON(contract), publishedContract, 'Standalone Journey Contract differs from the dossier');
assert.equal(proof.patch.baseRevision, revision);
assert.deepEqual(proof.patch.changes.map((change: { path: string }) => change.path), [sourcePath]);

const tmp = await realpath(await mkdtemp(join(tmpdir(), 'tablift-codeorbit-')));
try {
  const original = join(tmp, 'original');
  const repaired = join(tmp, 'approved-candidate');
  git(tmp, 'init', '--template=', original);
  git(original, 'fetch', '--depth=1', '--no-tags', upstream, revision);
  assert.equal(git(original, 'rev-parse', 'FETCH_HEAD'), revision);
  git(original, 'checkout', '--detach', revision);
  git(original, 'worktree', 'add', '--detach', repaired, revision);
  git(repaired, 'apply', '--check', '--whitespace=nowarn', patch);
  git(repaired, 'apply', '--whitespace=nowarn', patch);
  assert.equal(git(original, 'status', '--porcelain'), '');
  assert.equal(git(repaired, 'status', '--porcelain'), ' M ' + sourcePath);
  assert.equal(git(repaired, 'rev-parse', 'HEAD'), revision);
  const [before, after] = await Promise.all([original, repaired].map(directory => readFile(join(directory, sourcePath))));
  assert.deepEqual(before, Buffer.from(proof.patch.changes[0].before), 'Original bytes differ from the approved preimage');
  assert.deepEqual(after, Buffer.from(proof.patch.changes[0].after), 'Applied bytes differ from the approved candidate');
  const cases = [{ variant: 'pinned-original', directory: original, bytes: before, candidate: revision,
    status: 'FAIL', checks: ['FAIL', 'FAIL', 'PASS'] }];
  if (values['include-partial']) {
    const directory = join(tmp, 'incomplete-runtime-candidate');
    const partialDiff = fileURLToPath(new URL('./partial-opener.patch', import.meta.url));
    git(original, 'worktree', 'add', '--detach', directory, revision);
    git(directory, 'apply', '--whitespace=nowarn', partialDiff);
    assert.equal(git(directory, 'status', '--porcelain'), ' M ' + sourcePath);
    const bytes = await readFile(join(directory, sourcePath));
    const hash = digestJSON({ baseRevision: revision, contractHash: partialContract,
      changes: [{ path: sourcePath, before: before.toString('utf8'), after: bytes.toString('utf8') }] });
    assert.equal(hash, partialPatch, 'Partial source differs from the earlier approval');
    cases.push({ variant: 'incomplete-runtime-candidate', directory, bytes, candidate: 'patch-' + partialPatch,
      status: 'FAIL', checks: ['FAIL', 'PASS', 'PASS'] });
  }
  cases.push({ variant: 'approved-runtime-candidate', directory: repaired, bytes: after, candidate: 'patch-' + approvedPatch,
    status: 'PASS', checks: ['PASS', 'PASS', 'PASS'] });

  const receipts = [];
  for (const current of cases) {
    const target = await serveStaticTarget(current.directory);
    try {
      const receipt = await executeJourney(contract, target.origin, current.candidate, { allowActivation: true });
      receipts.push({ variant: current.variant, sourceSha256: sha256(current.bytes), ...receipt });
    } finally { await target.close(); }
  }
  const report = { schemaVersion: 1, upstream, revision, contractHash: publishedContract, patchHash: approvedPatch,
    publishedDiffSha256: sha256(await readFile(patch)), exactSourceBytes: true, receipts };
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(receipts.map(receipt => receipt.status), cases.map(current => current.status));
  assert.deepEqual(receipts.map(receipt => receipt.assertions.map(assertion => assertion.status)), cases.map(current => current.checks));
  assert.ok(receipts.every(receipt => receipt.contractHash === publishedContract));
} finally {
  await rm(tmp, { recursive: true, force: true });
}
