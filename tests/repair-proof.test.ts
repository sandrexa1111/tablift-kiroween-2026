import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { verifyRepairProof } from '../packages/core/repair-proof.js';
import { digestJSON } from '../packages/core/journey-schema.js';

const dossier = JSON.parse(readFileSync('docs/cases/controlled/repair-proof.json', 'utf8'));

test('proof binds recorded original and repaired outcomes to the contract and exact approved patch', () => {
  const valid = verifyRepairProof(dossier);
  assert.equal(valid.original, 'FAIL');
  assert.equal(valid.repaired, 'PASS');
  const { digest: _, ...altered } = structuredClone(dossier);
  altered.patch.changes[0].after += '\n';
  assert.throws(() => verifyRepairProof({ ...altered, digest: digestJSON(altered) }), /bindings/);
  const contractEdit = structuredClone(dossier);
  contractEdit.contract.expected += ' Altered expectation.';
  assert.throws(() => verifyRepairProof(contractEdit), /bindings/);
});
