import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'acorn';
import { applyAnchoredEdits } from '../../../packages/agent/src/source-anchors.js';
import { digestJSON } from '../../../packages/core/journey-schema.js';
import { verifyRepairProof } from '../../../packages/core/repair-proof.js';

const path = new URL('../../cases/codeorbit/runtime-generated.proof.json', import.meta.url);
const ledger = new URL('../../cases/codeorbit/runtime-v5.json', import.meta.url);
const proof = JSON.parse(await readFile(path, 'utf8'));
const { runs } = JSON.parse(await readFile(ledger, 'utf8'));
const integrity = verifyRepairProof(proof);
const { baseRevision, contractHash, changes } = proof.patch;
assert.equal(changes.length, 1);
const [change] = changes;
const events = proof.receipt.events as { kind: string; role: string; seq: number; detail: Record<string, unknown> }[];
const event = events.find(item => item.kind === 'COMPOSED_RUNTIME_EDITS');
assert.equal(event?.detail.combinedHash, integrity.patchHash);
assert.equal(event?.detail.keyboardMission, proof.receipt.missionId);
const stage = events.find(item => item.seq === event?.detail.keyboardStage && item.kind === 'SOURCE_VALIDATED');
assert.ok(stage);
const stages = stage.detail.stageEdits as { symbol: string; source: string }[];
assert.equal(stages.length, 1);
const [keyboard] = stages;
assert.equal(digestJSON([keyboard.source]), stage.detail.replacementHash);
const modelResponse = events.findLast(item => item.seq < stage.seq && item.role === stage.detail.stage &&
  item.kind === 'MODEL_RESPONSE' && item.detail.valid === true);
assert.equal(modelResponse?.detail.model, event?.detail.keyboardModel);

const originalProgram = parse(change.before, { ecmaVersion: 'latest', sourceType: 'module' });
const declaration = originalProgram.body.find(statement => statement.type === 'ExportNamedDeclaration' &&
  statement.declaration?.type === 'FunctionDeclaration' && statement.declaration.id?.name === keyboard.symbol);
assert.ok(declaration);
const preimage = change.before.slice(declaration.start, declaration.end);

const partial = runs.find((entry: { missionId: string }) => entry.missionId === event?.detail.previousMission);
const partialApproval = partial.approvals.find((item: { subject: string }) => item.subject === 'patch');
const partialAfter = applyAnchoredEdits(change.after, [{ before: keyboard.source, after: preimage }]);
const partialHash = digestJSON({ baseRevision, contractHash: digestJSON(partial.contract),
  changes: [{ path: change.path, before: change.before, after: partialAfter }] });
assert.equal(partialHash, event?.detail.previousPatchHash);
assert.equal(partialHash, partial.attemptResults[0].patchHash);
assert.equal(partialHash, partialApproval.displayedHash);
assert.equal(partialHash, partialApproval.approvedHash);
assert.equal(partialApproval.revision, baseRevision);
assert.equal(partial.candidate.status, 'FAIL');
assert.equal(partial.candidate.appRevision, 'patch-' + partialHash);

const recomposed = applyAnchoredEdits(partialAfter, [{ before: preimage, after: keyboard.source }]);
assert.equal(recomposed, change.after);
assert.equal(digestJSON({ baseRevision, contractHash, changes: [{ ...change, after: recomposed }] }), integrity.patchHash);
console.log(JSON.stringify({ schemaVersion: 1, timestamp: new Date().toISOString(), baseRevision, source: change.path,
  partial: { missionId: partial.missionId, model: partial.model, restoredEarlierApproval: partialHash,
    browserOutcome: partial.candidate.status },
  keyboard: { missionId: proof.receipt.missionId, model: modelResponse?.detail.model, sourceValidationEvent: stage.seq,
    symbol: keyboard.symbol, replacementHash: stage.detail.replacementHash },
  composed: { exactPublishedBytes: true, exactApprovedPatch: integrity.patchHash, compositionEvent: event?.seq,
    browserOutcome: integrity.repaired },
  limitation: 'This reconstructs the bytes and recorded relationships. Local model identity and human approvals come from the mission journal.',
}, null, 2));
