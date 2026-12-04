import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applyAnchoredEdits } from '../../../packages/agent/src/source-anchors.js';
import { syntaxIssue } from '../../../packages/agent/src/repair-validation.js';
import { digestJSON } from '../../../packages/core/journey-schema.js';
import { verifyRepairProof } from '../../../packages/core/repair-proof.js';

const proofPath = new URL('../../cases/codeorbit/runtime-generated.proof.json', import.meta.url);
const ledgerPath = new URL('../../cases/codeorbit/runtime-v5.json', import.meta.url);
const published = await readFile(proofPath);
const proof = JSON.parse(published.toString('utf8'));
const { runs } = JSON.parse(await readFile(ledgerPath, 'utf8'));
const integrity = verifyRepairProof(proof);

function rejected(reason: string, operation: () => unknown) {
  try { operation(); }
  catch (error) {
    assert.ok(error instanceof Error && error.message.includes(reason));
    return { status: 'REJECTED', diagnostic: error.message };
  }
  throw new Error('An intentional negative control was accepted.');
}

function readFailure(missionId: string, sequence: number) {
  const run = runs.find((entry: { missionId: string }) => entry.missionId === missionId);
  const event = run?.events.find((item: { seq: number }) => item.seq === sequence);
  assert.equal(event?.kind, 'SOURCE_VALIDATION_FAILED');
  return { provenance: 'recorded-runtime-rejection', missionId, sequence, timestamp: event.timestamp,
    diagnostic: event.detail.reason };
}

const syntax = 'export function modal() {\n  return true;\n}\n}\n';
assert.equal(syntaxIssue('export function modal() { return true; }'), undefined);
const syntaxDiagnostic = syntaxIssue(syntax);
assert.match(syntaxDiagnostic ?? '', /Unexpected token/);

const altered = structuredClone(proof);
altered.patch.changes[0].after += '\n// Intentional TABLIFT integrity negative control.\n';
const staleDigest = rejected('Dossier bindings or recorded assertion outcomes do not match.', () => verifyRepairProof(altered));
const { digest: _stale, ...alteredArtifacts } = altered;
const newDigest = digestJSON(alteredArtifacts);
assert.notEqual(newDigest, proof.digest);
const regeneratedDigest = rejected('Dossier bindings or recorded assertion outcomes do not match.',
  () => verifyRepairProof({ ...alteredArtifacts, digest: newDigest }));
assert.deepEqual(await readFile(proofPath), published, 'The archived proof bytes changed');

const partial = runs.find((entry: { missionId: string }) => entry.missionId === 'e82252ea-0d2c-423d-95c7-e355f5b7c495');
assert.equal(partial?.candidate?.status, 'FAIL');
const outcomes = (assertions: {kind: string; status: string}[]) => assertions.map(({ kind, status }) => ({ kind, status }));
const report = {
  schemaVersion: 1,
  timestamp: new Date().toISOString(),
  recordedRuntime: {
    syntaxRejection: readFailure('e0d4019d-a60b-49c7-a712-87c3f7661ad2', 30),
    overlappingAnchorsRejection: readFailure('54f023b0-90b3-4d15-991f-c3339773cc9e', 30),
    incompleteRepair: { missionId: partial.missionId, patchHash: partial.attemptResults[0].patchHash,
      outcome: partial.candidate.status, checks: outcomes(partial.candidate.assertions) },
    approvedComposition: { missionId: proof.receipt.missionId, patchHash: integrity.patchHash, contractHash: integrity.contractHash,
      outcome: integrity.repaired, checks: outcomes(proof.receipt.latest.assertions) },
  },
  deliberateControls: {
    provenance: 'intentional-negative-controls',
    syntax: { input: syntax, status: 'REJECTED', diagnostic: syntaxDiagnostic },
    ambiguousAnchor: rejected('Preimage is non-unique', () => applyAnchoredEdits('dialog dialog', [{ before: 'dialog', after: 'modal' }])),
    overlappingAnchors: rejected('overlap in the source', () => applyAnchoredEdits('window.dialog.focus()', [
      { before: 'window.dialog', after: 'dialog' }, { before: 'dialog.focus()', after: 'modal.focus()' },
    ])),
    staleDigest, regeneratedDigest,
    archivedProofUnchanged: true,
    archivedProofSha256: createHash('sha256').update(published).digest('hex'),
  },
  limitation: 'Artifact checks detect inconsistent records. They do not authenticate authorship or establish resistance to someone who can replace every artifact and corresponding hash.',
};
console.log(JSON.stringify(report, null, 2));
