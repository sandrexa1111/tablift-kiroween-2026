import { z } from 'zod';
import { digestJSON, journeySchema } from './journey-schema.js';

const sha = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.string().regex(/^[a-f0-9]{40}$/);
const assertion = z.looseObject({ kind: z.string(), status: z.enum(['PASS','FAIL']), steps: z.array(z.looseObject({ key: z.string(), tag: z.string() })) });
const run = z.looseObject({
  schemaVersion: z.literal(1), provenance: z.literal('local-runner'), contractHash: sha, appRevision: z.string(),
  status: z.enum(['PASS','FAIL']), assertions: z.array(assertion),
});
const patchSchema = z.strictObject({
  baseRevision: revision, contractHash: sha,
  changes: z.array(z.strictObject({ path: z.string().min(1), before: z.string(), after: z.string() })).min(1).max(3),
});
const artifacts = z.strictObject({
  schema: z.literal('tablift-repair-proof/1'),
  contract: journeySchema,
  patch: patchSchema,
  evidence: z.array(z.strictObject({ id: z.string(), observation: z.string() })).min(1),
  receipt: z.looseObject({
    phase: z.literal('VERIFIED'), sourceRevision: revision, contractHash: sha,
    models: z.array(z.looseObject({ model: z.string().min(1) })).min(1),
    approvals: z.array(z.looseObject({ subject: z.string(), approvedHash: sha, revision })),
    events: z.array(z.looseObject({ role: z.string(), kind: z.string() })).min(1),
    baseline: run, latest: run,
    limitations: z.array(z.string()),
  }),
  guardian: z.strictObject({ verification: z.string(), instructions: z.string() }),
});
const proofSchema = artifacts.extend({ digest: sha });

export function verifyRepairProof(input: unknown) {
  const { digest, ...proof } = proofSchema.parse(input);
  const { contract, patch, receipt } = proof;
  const contractHash = digestJSON(contract);
  const patchHash = digestJSON(patch);
  const digestMatches = digestJSON(proof) === digest;
  const approval = (subject: string, hash: string) => receipt.approvals.some(entry =>
    entry.subject === subject && entry.approvedHash === hash && entry.revision === receipt.sourceRevision);
  const trace = (entry: typeof receipt.baseline) => entry.assertions.length === contract.checks.length &&
    entry.assertions.every((item, index) => item.kind === contract.checks[index]?.kind && item.steps.length > 0);
  if (!digestMatches || contract.review.state !== 'approved' || contractHash !== receipt.contractHash ||
      contractHash !== patch.contractHash || patch.baseRevision !== receipt.sourceRevision ||
      receipt.baseline.appRevision !== receipt.sourceRevision || receipt.latest.appRevision !== 'patch-' + patchHash ||
      !approval('contract', contractHash) || !approval('patch', patchHash) ||
      [receipt.baseline, receipt.latest].some(entry => entry.contractHash !== contractHash || !trace(entry)) ||
      receipt.baseline.status !== 'FAIL' || !receipt.baseline.assertions.some(item => item.status === 'FAIL') ||
      receipt.latest.status !== 'PASS' || !receipt.latest.assertions.every(item => item.status === 'PASS')) {
    throw new Error('Dossier bindings or recorded assertion outcomes do not match.');
  }
  return { integrity: 'matching', digest, contractHash, patchHash, original: receipt.baseline.status, repaired: receipt.latest.status,
    limitation: 'Artifact consistency only. Rerun Guardian to independently observe the behavior.' };
}

export function createRepairProof(input: { contract: unknown; patch: unknown; evidence: unknown; receipt: unknown }) {
  const proof = artifacts.parse({
    schema: 'tablift-repair-proof/1', ...input,
    guardian: {
      verification: 'npm run guardian -- check-dossier DOSSIER.json',
      instructions: 'Save the approved contract to contract.json. Run npm run guardian -- verify contract.json --origin http://127.0.0.1:PORT --revision REVISION --allow-local-activation after reviewing the local test effect. Run it against each reviewed local source copy.',
    },
  });
  const result = { ...proof, digest: digestJSON(proof) };
  verifyRepairProof(result);
  return result;
}
