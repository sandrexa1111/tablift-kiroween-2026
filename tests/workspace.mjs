import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import axeSource from 'axe-core';

const origin = process.argv[2] ?? 'http://127.0.0.1:4174';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', acceptDownloads: true });
async function tabTo(page, control, max = 70) {
  for (let index = 0; index < max; index++) {
    if (await control.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  assert.ok(await control.evaluate(element => element === document.activeElement), 'Could not reach the control with native Tab');
}
try {
  const page = await context.newPage();
  const external = [];
  const errors = [];
  page.on('request', request => { if (new URL(request.url()).origin !== new URL(origin).origin) external.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  const head = page.getByRole('heading', { name: 'Real barriers. Verified repairs.', exact: true });
  await head.waitFor();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Skip to workspace');
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
  await page.keyboard.press('Enter');
  await page.waitForURL(/#workspace$/);
  await page.locator('#workspace').evaluate(element=>new Promise(resolve=>{
    if (document.activeElement === element) resolve(undefined);
    else element.addEventListener('focus',()=>resolve(undefined),{once:true});
  }));
  const walkthrough = page.getByRole('link', {name:'Experience a verified repair',exact:true});
  await tabTo(page, walkthrough);
  await page.keyboard.press('Enter');
  await page.getByRole('heading', {name:'Verified Walkthrough',exact:true}).waitFor();
  const composition = page.locator('[data-route=walkthrough] summary').filter({hasText:'See how TABLIFT composed two Qwen edits'});
  await tabTo(page, composition);
  await page.keyboard.press('Enter');
  const activeWalkthrough = page.locator('[data-route=walkthrough]');
  await activeWalkthrough.getByRole('heading',{name:'Opener restoration'}).waitFor();
  await activeWalkthrough.getByRole('heading',{name:'Keyboard boundaries'}).waitFor();
  await activeWalkthrough.getByRole('heading',{name:'Exact patch approval'}).waitFor();
  assert.equal(await composition.evaluate(element => element.parentElement.open), true);
  for (const text of ['Read the earlier exact patch','Read setupModalDismissHandlers','Inspect the exact composed diff']) {
    const diff = activeWalkthrough.getByText(text,{exact:true});
    await tabTo(page, diff);
    await page.keyboard.press('Enter');
    assert.equal(await diff.evaluate(element=>element.parentElement.open), true);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const adversary = activeWalkthrough.locator('summary').filter({hasText:'See what the validator and browser rejected'});
  await tabTo(page, adversary);
  await page.keyboard.press('Enter');
  await activeWalkthrough.getByText('Overlapping anchors · rejected',{exact:true}).waitFor();
  const intentional = activeWalkthrough.getByText('Intentional negative controls',{exact:true});
  await tabTo(page, intentional);
  await page.keyboard.press('Enter');
  await activeWalkthrough.getByText(/Changed proof with a recomputed outer digest · REJECTED/).waitFor();
  const repair = activeWalkthrough.locator('summary').filter({hasText:'Inspect the exact source change'});
  await tabTo(page, repair);
  await page.keyboard.press('Enter');
  await activeWalkthrough.locator('.workshop-walkthrough details[open] pre').waitFor();
  const dossierDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Download repair dossier',exact:true}).click();
  assert.equal((await dossierDownload).suggestedFilename(), 'tablift-workshop-repair-proof.json');
  const orbitCase = page.getByRole('link', {name:'Inspect the CodeOrbit repair',exact:true});
  await orbitCase.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', {name:'Case Library',exact:true}).waitFor();
  const orbitDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Download CodeOrbit proof',exact:true}).click();
  const orbitFile = await orbitDownload;
  assert.equal(orbitFile.suggestedFilename(), 'tablift-codeorbit-repair-proof.json');
  const downloadedOrbit = JSON.parse(await readFile(await orbitFile.path(), 'utf8'));
  const publishedOrbit = JSON.parse(await readFile('docs/cases/codeorbit/runtime-generated.proof.json', 'utf8'));
  assert.deepEqual(downloadedOrbit, publishedOrbit);
  assert.match(await page.locator('[data-route=cases] .case-facts').innerText(),/Two Qwen 3.5 9B edits/);
  await page.getByRole('link', {name:'Browser Capture',exact:true}).click();
  await page.getByRole('heading', {name:'Browser Capture',exact:true}).waitFor();
  await page.locator('#btn-start').click();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Cancel');
  await page.locator('#btn-stop').click();
  assert.match(await page.locator('#capture').innerText(), /event/i);
  await page.locator('#btn-scenario-repaired').click();
  await page.locator('#btn-start').click();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'continue-btn');
  await page.keyboard.press('Enter');
  assert.match(await page.locator('[data-testid="continue-btn"]').innerText(), /Clicked/);
  await page.locator('#btn-stop').click();

  await page.locator('.v4-nav a[href="#report"]').click();
  await page.locator('#btn-recorded-report').click();
  assert.match(await page.locator('#report-display').innerText(), /Recorded local case/);
  const zip = page.waitForEvent('download');
  await page.getByRole('link', { name: /Get Capture/ }).click();
  assert.equal((await zip).suggestedFilename(), 'tablift-capture.zip');

  await page.locator('.v4-nav a[href="#journey"]').click();
  const map = page.locator('[data-route=journey] .apex-focus');
  await map.waitFor();
  await map.getByText('Unobserved. The assertion stopped when focus escaped.',{exact:true}).waitFor();
  const step = map.getByRole('button',{name:/Focus escaped the dialog/});
  await tabTo(page,step);
  await page.keyboard.press('Enter');
  assert.equal(await step.getAttribute('aria-current'),'step');
  assert.match(await map.getByRole('status').innerText(),/Focus escaped/);
  await map.getByRole('button',{name:/First AI repair/}).click();
  assert.match(await map.getByRole('status').innerText(),/2\/3 assertions passed/);
  await map.getByRole('button',{name:/Composed repair/}).click();
  assert.match(await map.getByRole('status').innerText(),/3\/3 assertions passed/);
  await map.getByText('Text version of recorded focus steps',{exact:true}).click();
  assert.ok(await map.locator('details[open] ol li').count() >= 25);

  await page.addScriptTag({ content: axeSource.source });
  const runAxe = async () => page.evaluate(async () => (await globalThis.axe.run({
    exclude: [['#demo-form-mount']],
  }, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map(rule =>
    ({ id: rule.id, nodes: rule.nodes.map(node => node.target) })));
  const scan = await runAxe();
  await page.locator('.v4-nav a[href="#engineering"]').click();
  const canvas = page.locator('[data-route=engineering] .apex-canvas');
  await canvas.waitFor();
  assert.deepEqual(await canvas.locator('.apex-stage-count').allTextContents(),['1/3','2/3','3/3']);
  assert.equal(await canvas.getByRole('group',{name:'Recorded repair steps'}).getByRole('button').count(),8);
  await tabTo(page,canvas.getByRole('button',{name:/tab boundary edit/i}));
  await page.keyboard.press('Enter');
  await canvas.getByRole('heading',{name:'Tab boundary edit',exact:true}).waitFor();
  await canvas.getByText('Inspect exact model edit',{exact:true}).click();
  assert.match(await canvas.locator('.apex-inspector-body pre').innerText(),/setupModalDismissHandlers/);
  const canvasScan = await runAxe();
  await canvas.getByRole('link',{name:'Open the source editor',exact:true}).click();
  await page.waitForURL(/#repair\/keyboard$/);
  const studio = page.locator('[data-route=repair] .apex-studio');
  await studio.waitFor();
  assert.equal(await studio.getByRole('button',{name:'Tab boundary edit',exact:true}).getAttribute('aria-pressed'),'true');
  await studio.getByRole('button',{name:'Opener edit',exact:true}).click();
  assert.match(await studio.locator('.apex-code-content').innerText(),/lastFocusedElement/);
  await studio.getByRole('button',{name:'Composed diff',exact:true}).click();
  assert.match(await studio.locator('.apex-code-content').innerText(),/currentIndex/);
  await studio.getByRole('button',{name:'Pinned source',exact:true}).click();
  assert.match(await studio.locator('.apex-code-content').innerText(),/export function closeModal/);
  await studio.getByRole('button',{name:'Composed diff',exact:true}).click();
  const repairScan = await runAxe();
  await studio.getByRole('link',{name:'Inspect repair proof',exact:true}).click();
  const portable = page.locator('[data-route=proof] .apex-proof');
  await portable.waitFor();
  assert.equal(await portable.locator('.apex-negative-grid details').count(),5);
  await portable.getByText('Changed proof with recomputed digest',{exact:true}).click();
  await portable.locator('.apex-negative-grid details[open]').getByText(/Dossier bindings or recorded assertion outcomes do not match/).waitFor();
  const proofScan = await runAxe();
  await page.locator('.v4-nav a[href="#guardian"]').click();
  const matrix = page.locator('[data-route=guardian] .apex-guardian-matrix');
  await matrix.waitFor();
  assert.deepEqual(await matrix.locator('tbody tr td:last-child').allTextContents(),['FAIL','PASS','FAIL','PASS']);
  const guardianScan = await runAxe();

  await page.locator('.v4-nav a[href="#cases"]').click();
  await page.getByRole('heading',{name:'Case Library',exact:true}).waitFor();
  const caseScan = await runAxe();
  await page.locator('.v4-nav a[href="#walkthrough"]').click();
  await page.getByRole('heading',{name:'Verified Walkthrough',exact:true}).waitFor();
  const walkthroughScan = await runAxe();
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(origin);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await tabTo(mobile, mobile.getByLabel('Workspace view'));
  await mobile.keyboard.press('v');
  assert.equal(await mobile.getByLabel('Workspace view').inputValue(), 'walkthrough');
  await mobile.getByRole('heading', {name:'Real barriers. Verified repairs.',exact:true}).waitFor();
  await tabTo(mobile, mobile.getByRole('button',{name:'Open view'}));
  await mobile.keyboard.press('Enter');
  await mobile.getByRole('heading',{name:'Verified Walkthrough',exact:true}).waitFor();
  await mobile.locator('[data-route=walkthrough] summary').filter({hasText:'See how TABLIFT composed two Qwen edits'}).click();
  await mobile.locator('[data-route=walkthrough]').getByText('Inspect the exact composed diff',{exact:true}).click();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await mobile.goto(origin.split('#')[0]+'#engineering');
  const mobileCanvas = mobile.locator('[data-route=engineering] .apex-canvas');
  await mobileCanvas.waitFor();
  await mobileCanvas.getByRole('button',{name:/Verified repair/}).click();
  await tabTo(mobile,mobileCanvas.getByRole('button',{name:'Read selected evidence',exact:true}));
  await mobile.keyboard.press('Enter');
  assert.equal(await mobileCanvas.getByRole('heading',{name:'Verified repair',exact:true}).evaluate(element=>document.activeElement===element),true);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  assert.deepEqual(scan,[]);
  assert.deepEqual(caseScan,[]);
  assert.deepEqual(walkthroughScan,[]);
  assert.deepEqual(canvasScan,[]);
  assert.deepEqual(repairScan,[]);
  assert.deepEqual(proofScan,[]);
  assert.deepEqual(guardianScan,[]);
  console.log(JSON.stringify({ nativeKeyboard: 'Tab skipped original and activated repaired Continue after Enter', reportImport: 'Recorded report loaded',
    extensionDownload: 'tablift-capture.zip', mobileWidth: 390, focusRing: 'visible', reducedMotion: true,
    proofDownload: 'tablift-workshop-repair-proof.json', externalProofDownload: 'tablift-codeorbit-repair-proof.json', exactCodeOrbitProof: true,
    keyboardWalkthrough: true, keyboardOnlyMobileRoute: true, compositionAndNegativeControls: true,
    externalRequests: external.length, jsErrors: errors.length, axeWorkspaceViolations: scan,
    axeCaseViolations: caseScan, axeWalkthroughViolations: walkthroughScan,
    apexCanvas: true, exactRepairStudio: true, fivePortableProofControls: true, guardianMatrix: true,
    axeApexViolations: {canvas:canvasScan,repair:repairScan,proof:proofScan,guardian:guardianScan} }, null, 2));
} finally { await browser.close(); }
