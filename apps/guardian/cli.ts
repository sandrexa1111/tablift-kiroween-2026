import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { digestJSON, journeySchema } from '../../packages/core/journey-schema.js';
import { verifyRepairProof } from '../../packages/core/repair-proof.js';
import { executeJourney, type JourneyReceipt } from '../../packages/runner/journey.js';
import { serveStaticTarget } from '../../packages/runner/static-target.js';

async function readJson(path: string, maximumBytes = 256 * 1024) {
  const bytes = await readFile(path);
  if (bytes.length > maximumBytes) throw new Error('Artifact exceeds ' + maximumBytes / 1024 + ' KiB.');
  return JSON.parse(bytes.toString('utf8'));
}

async function saveJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
}

function print(value: unknown) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

function comparison(before: JourneyReceipt, after: JourneyReceipt) {
  const comparable = ['contractHash', 'runnerVersion', 'browserVersion', 'targetScope'] as const;
  if (!comparable.every(field => before?.[field] && before[field] === after?.[field])
    || JSON.stringify(before.viewport) !== JSON.stringify(after.viewport)
    || before.appRevision === after.appRevision
    || [before, after].some(receipt => receipt.schemaVersion !== 1 || receipt.provenance !== 'local-runner'
      || !['PASS','FAIL'].includes(receipt.status) || !receipt.assertions?.length)) {
    throw new Error('Receipts need the same contract, runner, route and browser settings, with distinct source revisions and executed results.');
  }
  const regression = before.status === 'PASS' && after.status === 'FAIL';
  return { comparable: true, source: 'provided receipts', contractHash: before.contractHash,
    before: before.status, after: after.status, regression,
    ...(regression ? { followUp: {
      objective: 'Investigate the failed keyboard requirement on the approved local revision.',
      contractId: after.contractId,
      sourceRevision: after.appRevision,
      assertions: after.assertions.filter(item => item.status === 'FAIL'),
    } } : {}) };
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    origin: { type: 'string' }, 'base-url': { type: 'string' }, revision: { type: 'string' },
    out: { type: 'string' }, 'allow-local-activation': { type: 'boolean' },
  } });
  if (command === 'check-dossier' && positionals.length === 1) {
    print(verifyRepairProof(await readJson(positionals[0], 1024 * 1024)));
    return 0;
  }
  if (command === 'validate' && positionals.length === 1) {
    const contract = journeySchema.parse(await readJson(positionals[0]));
    print({ contractId: contract.id, contractHash: digestJSON(contract), review: contract.review.state });
    return contract.review.state === 'approved' ? 0 : 2;
  }
  if (command === 'verify' && positionals.length === 1 && (values.origin || values['base-url']) && values.revision) {
    const receipt = await executeJourney(await readJson(positionals[0]), (values.origin ?? values['base-url'])!, values.revision,
      { allowActivation: values['allow-local-activation'] });
    if (values.out) await saveJson(values.out, receipt);
    print(receipt);
    return receipt.status === 'PASS' ? 0 : receipt.status === 'FAIL' ? 1 : 2;
  }
  if (command === 'compare' && positionals.length === 2) {
    const result = comparison(await readJson(positionals[0]), await readJson(positionals[1]));
    print(result);
    return result.regression ? 1 : 0;
  }
  if ((command === 'proof' || command === 'check-sample') && !positionals.length) {
    const directory = resolve('fixtures/workshop');
    const contract = journeySchema.parse(await readJson(resolve(directory, 'contract.json')));
    const variantNames = command === 'proof' ? ['before', 'repaired', 'reintroduced', 'drift'] : ['repaired'];
    const receipts = [];
    for (const variant of variantNames) {
      const fixture = resolve(directory, variant);
      const revision = 'fixture-' + createHash('sha256').update(await readFile(resolve(fixture, 'index.html'))).digest('hex');
      const target = await serveStaticTarget(fixture);
      try {
        const receipt = await executeJourney(contract, target.origin, revision, { allowActivation: true });
        receipts.push({ variant, ...receipt });
      } finally {
        await target.close();
      }
    }
    const proof = { schemaVersion: 1, contract, receipts };
    if (values.out) await saveJson(values.out, proof);
    print(proof);
    const expected = command === 'proof' ? ['FAIL', 'PASS', 'FAIL', 'PASS'] : ['PASS'];
    if (receipts.some(receipt => !['PASS','FAIL'].includes(receipt.status))) return 2;
    return receipts.every((receipt, index) => receipt.status === expected[index]) ? 0 : 1;
  }
  console.error('Usage: guardian check-dossier FILE | validate FILE | verify FILE --origin LOOPBACK --revision ID [--allow-local-activation] [--out FILE] | compare BEFORE AFTER | proof [--out FILE] | check-sample');
  return 2;
}

main().then(status => { process.exitCode = status; }, error => {
  console.error(error instanceof Error ? error.message : 'Guardian failed.');
  process.exitCode = 2;
});
