import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import axeSource from 'axe-core';

const origin = process.argv[2] ?? 'http://127.0.0.1:4174';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', acceptDownloads: true });
try {
  const page = await context.newPage();
  const external = [];
  const errors = [];
  page.on('request', request => { if (new URL(request.url()).origin !== new URL(origin).origin) external.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  const head = page.getByRole('heading', { name: 'Mission Control', exact: true });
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
  await walkthrough.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', {name:'Verified Walkthrough',exact:true}).waitFor();
  const repair = page.locator('[data-route=walkthrough] summary').filter({hasText:'Inspect the exact source change'});
  await repair.focus();
  await page.keyboard.press('Enter');
  await page.locator('[data-route=walkthrough] details[open] pre').waitFor();
  const dossierDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Download repair dossier',exact:true}).click();
  assert.equal((await dossierDownload).suggestedFilename(), 'tablift-workshop-repair-proof.json');
  const orbitCase = page.getByRole('link', {name:'Inspect the CodeOrbit repair',exact:true});
  await orbitCase.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', {name:'Case Library',exact:true}).waitFor();
  const orbitDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Download CodeOrbit proof',exact:true}).click();
  assert.equal((await orbitDownload).suggestedFilename(), 'tablift-codeorbit-repair-proof.json');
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

  await page.getByRole('link', {name:'Capture Reports',exact:true}).click();
  await page.locator('#btn-recorded-report').click();
  assert.match(await page.locator('#report-display').innerText(), /Recorded local case/);
  const zip = page.waitForEvent('download');
  await page.getByRole('link', { name: /Get Capture/ }).click();
  assert.equal((await zip).suggestedFilename(), 'tablift-capture.zip');

  await page.getByRole('link',{name:'Focus Journey Map',exact:true}).click();
  const map = page.locator('.v4-panel:not([hidden]) .journey-map');
  await map.waitFor();

  assert.equal(await map.getByRole('heading',{name:'Original source'}).count(),1);
  assert.equal(await map.getByRole('heading',{name:'Repaired source'}).count(),1);
  const step = map.getByRole('button',{name:/Step/}).first();
  await step.focus();
  await page.keyboard.press('Enter');
  assert.equal(await step.getAttribute('aria-current'),'step');
  assert.match(await map.getByRole('status').first().innerText(),/Step/);
  await map.getByText(/^Full textual trace/).first().click();
  assert.ok(await map.locator('details[open] ol li').count() > 0);

  await page.addScriptTag({ content: axeSource.source });
  const runAxe = async () => page.evaluate(async () => (await globalThis.axe.run({
    exclude: [['#demo-form-mount']],
  }, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map(rule =>
    ({ id: rule.id, nodes: rule.nodes.map(node => node.target) })));
  const scan = await runAxe();
  await page.getByRole('link',{name:'Case Library',exact:true}).click();
  await page.getByRole('heading',{name:'Case Library',exact:true}).waitFor();
  const caseScan = await runAxe();
  await page.getByRole('link',{name:'Verified Walkthrough',exact:true}).click();
  await page.getByRole('heading',{name:'Verified Walkthrough',exact:true}).waitFor();
  const walkthroughScan = await runAxe();
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(origin);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await mobile.getByLabel('Workspace view').selectOption('walkthrough');
  await mobile.getByRole('button',{name:'Open view'}).click();
  await mobile.getByRole('heading',{name:'Verified Walkthrough',exact:true}).waitFor();
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  assert.deepEqual(scan,[]);
  assert.deepEqual(caseScan,[]);
  assert.deepEqual(walkthroughScan,[]);
  console.log(JSON.stringify({ nativeKeyboard: 'Tab skipped original and activated repaired Continue after Enter', reportImport: 'Recorded report loaded',
    extensionDownload: 'tablift-capture.zip', mobileWidth: 390, focusRing: 'visible', reducedMotion: true,
    proofDownload: 'tablift-workshop-repair-proof.json', externalProofDownload: 'tablift-codeorbit-repair-proof.json', keyboardWalkthrough: true,
    externalRequests: external.length, jsErrors: errors.length, axeWorkspaceViolations: scan,
    axeCaseViolations: caseScan, axeWalkthroughViolations: walkthroughScan }, null, 2));
} finally { await browser.close(); }
