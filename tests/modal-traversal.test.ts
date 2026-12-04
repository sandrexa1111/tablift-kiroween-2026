import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { executeJourney } from '../packages/runner/journey.js';
import { serveStaticTarget } from '../packages/runner/static-target.js';

test('containment verification requires the reviewed number of actual dialog controls', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'tablift-traversal-'));
  try {
    const html = `<!doctype html><meta charset="utf-8">
<button id="open">Open</button>
<dialog id="modal"><button>First</button><button>Second</button><button>Third</button></dialog>
<script>
  const modal = document.querySelector('#modal');
  document.querySelector('#open').addEventListener('click', () => modal.showModal());
  modal.addEventListener('keydown', event => { if (event.key === 'Tab') { HANDLER } });
</script>`;
    await writeFile(join(temp,'index.html'), html.replace('HANDLER','event.preventDefault();'));
    const target = await serveStaticTarget(temp);
    try {
      const fixture = {
        schemaVersion: 1, id:'modal-traversal-fixture', title:'Move between dialog controls',
        route:'/', target:{kind:'domId',value:'open'}, setup:{kind:'fresh-page'},
        review:{ state:'approved',reviewedFields:['goal','target','route','bound','effects'],reviewedAt:'2026-12-04T18:00:00.000Z' },
        expected:'Tab must move keyboard focus within the dialog in both directions.',
        evidenceIds:[], limitations:[], limits:{timeoutMs:10000},
        checks:[{ kind:'modalContainsFocus',dialog:{kind:'domId',value:'modal'},maxSteps:8,steps:4,requireTraversal:true }],
      };
      const receipt = await executeJourney(fixture,target.origin,'test-fixture',{allowActivation:true});
      assert.equal(receipt.status,'FAIL');
      assert.match(receipt.assertions[0].reason,/stayed on the same dialog control/);
      await writeFile(join(temp,'index.html'), html.replace('HANDLER', `
        event.preventDefault();
        const [first, second] = modal.querySelectorAll('button');
        (document.activeElement === first ? second : first).focus();`));
      const threeStops = { ...fixture, checks: [{ ...fixture.checks[0], minimumDistinctStops: 3 }] };
      const shortCycle = await executeJourney(threeStops,target.origin,'test-fixture-two-controls',{allowActivation:true});
      assert.equal(shortCycle.status,'FAIL');
      assert.match(shortCycle.assertions[0].reason,/reached 2 distinct dialog controls.*requires at least 3/);
    } finally { await target.close(); }
  } finally { await rm(temp,{recursive:true,force:true}); }
});
