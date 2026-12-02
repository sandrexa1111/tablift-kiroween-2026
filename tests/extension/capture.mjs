import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const original = resolve('apps/extension');
const workspace = await mkdtemp(join(tmpdir(), 'tablift-e2e-'));
const temporary = join(workspace, 'extension');
const canary = 'PRIVATE_FIELD_TABLIFT_TEST_ONLY';
const tests = [];
const server = createServer((_request, reply) => reply.writeHead(200, {
  'Content-Type': 'text/html; charset=utf-8',
}).end(`<!doctype html><html lang="en"><title>Capture test</title>
  <button>First stop</button><input type="password" aria-label="Private canary"><button>Last stop</button></html>`));
await new Promise(ready => server.listen(0, '127.0.0.1', ready));
const pageUrl = 'http://127.0.0.1:' + server.address().port;
const launch = (profile, extension) => chromium.launchPersistentContext(join(workspace, profile), {
  channel: 'chromium', headless: true,
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
});
const extensionWorker = async context => context.serviceWorkers().find(worker => worker.url().startsWith('chrome-extension:'))
  ?? context.waitForEvent('serviceworker', worker => worker.url().startsWith('chrome-extension:'));

try {
  const clean = await launch('clean', original);
  try {
    const worker = await extensionWorker(clean);
    const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
    assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'scripting', 'storage']);
    assert.deepEqual(manifest.host_permissions ?? [], []);
    tests.push('Unmodified MV3 extension loads with no host grants');
    const popup = await clean.newPage();
    await popup.goto(new URL('popup.html', worker.url()).href);
    await popup.getByRole('button', { name: /Start/ }).waitFor();
    assert.equal(await popup.getByRole('textbox').count(), 0);
    assert.match(await popup.locator('#recording-guide').innerText(), /Changing pages or tabs ends/);
    await popup.keyboard.press('Tab');
    assert.equal(await popup.evaluate(() => document.activeElement?.id), 'btn-start');
    tests.push('Idle popup explains scope and excludes the barrier field from keyboard navigation');
  } finally { await clean.close(); }
  await cp(original, temporary, { recursive: true, filter: file => !file.endsWith('/dist') });
  const manifestFile = join(temporary, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  await writeFile(manifestFile, JSON.stringify(manifest));

  // Playwright does not operate the toolbar. This disposable copy grants loopback only.
  const context = await launch('recording', temporary);
  try {
    const page = context.pages()[0];
    await page.goto(pageUrl);
    const worker = await extensionWorker(context);
    const popup = await context.newPage();
    await popup.goto(new URL('popup.html', worker.url()).href);
    const action = (type, options = {}) => popup.evaluate(msg => chrome.runtime.sendMessage(msg), { type, ...options });
    const readStatus = () => action('TABLIFT_CMD_STATUS');
    const start = () => action('TABLIFT_CMD_START');
    const stop = () => action('TABLIFT_CMD_STOP');
    await page.bringToFront();
    assert.equal((await start()).ok, true);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'INPUT');
    await page.keyboard.type(canary);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    const baseline = await readStatus();
    assert(baseline.eventCount >= 7);
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })));
    assert.equal((await readStatus()).eventCount, baseline.eventCount);
    const first = await stop();
    assert(first.ok);
    assert.deepEqual(first.report.events.filter(event => event.kind === 'tab').map(event => event.direction),
      ['forward', 'forward', 'forward', 'backward']);
    assert(first.report.events.some(event => event.kind === 'focus' && event.tag === 'input'));
    assert(!JSON.stringify(first.report).includes(canary));
    tests.push('Trusted forward and backward keys plus actual focus; private value and synthetic key excluded');
    await page.keyboard.press('Tab');
    const persisted = await action('TABLIFT_CMD_GET_REPORT', { id: first.report.id });
    assert.equal(persisted.report.events.length, first.report.events.length);
    assert.equal((await readStatus()).capturing, false);
    tests.push('Explicit stop ends collection');
    assert.equal((await start()).ok, true);
    await page.keyboard.press('Tab');
    await page.goto(pageUrl + '/reloaded');
    assert.equal((await readStatus()).capturing, false);
    tests.push('Same-origin document navigation ends the previous session');
    assert.equal((await start()).ok, true);
    await page.keyboard.press('Tab');
    const unrelated = await context.newPage();
    await unrelated.goto(pageUrl + '/unrelated');
    await unrelated.bringToFront();
    assert.equal((await readStatus()).capturing, false);
    assert((await action('TABLIFT_CMD_GET_REPORTS')).reports.length >= 3);
    tests.push('Switching tabs ends collection and preserves the local report');
  } finally { await context.close(); }
  console.log(JSON.stringify({ passed: tests.length, tests, captureProfile: 'Loopback-only test grant', browser: 'Playwright Chromium' }, null, 2));
} finally {
  server.closeAllConnections();
  await new Promise(done => server.close(done));
  await rm(workspace, { recursive: true, force: true });
}
