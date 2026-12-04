import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { executeJourney } from '../../../packages/runner/journey.js';
import { serveStaticTarget } from '../../../packages/runner/static-target.js';

const [original, repaired, contractFile] = process.argv.slice(2);
if (!original || !repaired) throw new Error('Supply the pinned original and repaired CodeOrbit checkouts.');
const contract = JSON.parse(await readFile(contractFile ?? new URL('./journey.json', import.meta.url), 'utf8'));
const bases = [original, repaired];
const receipts = [];
for (const [index, root] of bases.entries()) {
  const sha = createHash('sha256').update(await readFile(resolve(root, 'assets/js/components.js'))).digest('hex');
  const app = await serveStaticTarget(root);
  try {
    const run = await executeJourney(contract, app.origin, 'components-sha256-' + sha, { allowActivation: true });
    receipts.push({ variant: index === 0 ? 'pinned-original' : 'local-source-repair', ...run });
  } finally { await app.close(); }
}
console.log(JSON.stringify({ receipts }, null, 2));
process.exitCode = receipts[0].status === 'FAIL' && receipts[1].status === 'PASS'
  && receipts[0].contractHash === receipts[1].contractHash ? 0 : 1;
