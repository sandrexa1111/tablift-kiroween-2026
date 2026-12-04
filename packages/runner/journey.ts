import { type Locator, type Page } from 'playwright';
import { digestJSON, journeySchema, type Journey, type JourneyCheck, type JourneyTarget } from '../core/journey-schema.js';
import { approvedOrigin, approvedTarget, openBrowserSession } from './browser-session.js';

export const runnerVersion = 'journey-1.0.0';

type Status = 'PASS' | 'FAIL' | 'REVIEW_REQUIRED' | 'SETUP_ERROR';
type Step = { key: string; tag: string; match?: boolean };
type Assertion = { kind: JourneyCheck['kind']; status: Status; reason: string; steps: Step[] };

const safeTag = /^(?:body|html|a|button|input|textarea|select|summary|dialog|div|span|label|main|section|article|nav|iframe)$/;

function locator(page: Page, target: JourneyTarget): Locator {
  switch (target.kind) {
    case 'testId': return page.getByTestId(target.value);
    case 'domId': return page.locator('[id="' + target.value + '"]');
    case 'role': return page.getByRole(target.value, { name: target.roleName, exact: true });
  }
}

async function activeIs(target: Locator): Promise<boolean> {
  return target.evaluate(element => element.ownerDocument.activeElement === element);
}

async function trace(page: Page, key: string, match?: boolean): Promise<Step> {
  const name = await page.evaluate(() => document.activeElement?.tagName.toLowerCase() ?? '');
  return { key, tag: safeTag.test(name) ? name : 'other', ...(match === undefined ? {} : { match }) };
}

async function reach(page: Page, target: Locator, steps: Step[], max: number, reverse = false): Promise<boolean> {
  const key = reverse ? 'Shift+Tab' : 'Tab';
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    const match = await activeIs(target);
    steps.push(await trace(page, key, match));
    if (match) return true;
  }
  return false;
}

async function executeCheck(page: Page, journey: Journey, check: JourneyCheck, allowActivation: boolean): Promise<Assertion> {
  const steps: Step[] = [];
  const result = (status: Status, reason: string): Assertion => ({ kind: check.kind, status, reason, steps });
  const selected = ('target' in check ? check.target : 'opener' in check ? check.opener : undefined) ?? journey.target;
  const target = locator(page, selected);
  if (await target.count() !== 1) return result('REVIEW_REQUIRED', 'The reviewed target does not resolve uniquely.');
  if (check.kind !== 'reachableByTab' && !allowActivation) {
    return result('REVIEW_REQUIRED', 'Activation requires explicit approval for a harmless local effect.');
  }
  const doc = await page.evaluate(() => document.activeElement?.tagName ?? '');
  if (!['BODY', 'HTML'].includes(doc)) {
    return result('REVIEW_REQUIRED', 'This route does not start with the reviewed fresh-page focus state.');
  }
  if (!await reach(page, target, steps, check.maxSteps, check.kind === 'reachableByTab' && check.direction === 'backward')) {
    return result('FAIL', 'Ordinary keyboard navigation exhausted the reviewed bound before reaching the target.');
  }
  if (check.kind === 'reachableByTab') return result('PASS', 'The target received focus through native keyboard navigation.');
  if (check.kind === 'activatesWithKeyboard') {
    const effect = locator(page, check.effect.target);
    if (await effect.count() !== 1) return result('REVIEW_REQUIRED', 'The approved effect target does not resolve uniquely.');
    const matches = async () => await effect.isVisible() && (await effect.textContent())?.trim() === check.effect.text;
    if (await matches()) return result('REVIEW_REQUIRED', 'The expected effect was already present before activation.');
    await page.keyboard.press(check.key);
    const match = await matches();
    steps.push(await trace(page, check.key, match));
    return match ? result('PASS', 'Keyboard activation produced the reviewed local effect.')
      : result('FAIL', 'Keyboard activation did not produce the reviewed local effect.');
  }
  const dialog = locator(page, check.dialog);
  if (await dialog.count() !== 1 || await dialog.isVisible()) {
    return result('REVIEW_REQUIRED', 'The dialog must resolve uniquely and start closed.');
  }
  await page.keyboard.press('Enter');
  try {
    await dialog.waitFor({ state: 'visible', timeout: 1_000 });
  } catch {
    return result('FAIL', 'The reviewed opener did not open its dialog.');
  }
  const inside = () => dialog.evaluate(element => element.contains(element.ownerDocument.activeElement));
  const deadline = Date.now() + 700;
  while (!await inside() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
  const opened = await inside();
  steps.push(await trace(page, 'Enter', opened));
  if (!opened) return result('FAIL', 'Opening the dialog did not move focus into it.');
  if (check.kind === 'modalContainsFocus') {
    const minimumStops = check.minimumDistinctStops ?? (check.requireTraversal ? 2 : 1);
    for (const key of ['Shift+Tab', 'Tab']) {
      const visited = minimumStops > 1 ? await page.evaluateHandle(() => new Set([document.activeElement])) : undefined;
      let stops = 1;
      try {
        for (let i = 0; i < check.steps; i++) {
          await page.keyboard.press(key);
          const match = await inside();
          steps.push(await trace(page, key, match));
          if (!match) return result('FAIL', 'Keyboard focus left the still-open dialog.');
          if (visited && stops < minimumStops) stops = await visited.evaluate(elements => {
            elements.add(document.activeElement);
            return elements.size;
          });
        }
        if (stops < minimumStops) return result('FAIL', stops === 1
          ? key + ' stayed on the same dialog control for all reviewed steps.'
          : `${key} reached ${stops} distinct dialog controls. The contract requires at least ${minimumStops}.`);
      } finally {
        await visited?.dispose();
      }
    }
    await page.keyboard.press('Escape');
    try {
      await dialog.waitFor({ state: 'hidden', timeout: 1_000 });
    } catch {
      return result('FAIL', 'Keyboard focus stayed inside, but Escape could not exit the dialog.');
    }
    return result('PASS', minimumStops > 1
      ? 'Focus moved between controls within the dialog in both directions and Escape exited.'
      : 'Focus stayed within the dialog in both directions and Escape exited.');
  }
  await page.keyboard.press(check.closeKey);
  try {
    await dialog.waitFor({ state: 'hidden', timeout: 1_000 });
  } catch {
    return result('FAIL', 'Escape did not close the reviewed dialog.');
  }
  if (await target.count() !== 1) return result('REVIEW_REQUIRED', 'The original opener is unavailable after closing.');
  const restored = await activeIs(target);
  steps.push(await trace(page, check.closeKey, restored));
  return restored ? result('PASS', 'Closing returned focus to the actual opener.')
    : result('FAIL', 'Escape closed the dialog without restoring focus to the opener.');
}

export async function executeJourney(input: unknown, baseUrl: string, revision: string, options: {
  allowActivation?: boolean;
  signal?: AbortSignal;
} = {}) {
  const started = Date.now();
  const assertions: Assertion[] = [];
  const contract = journeySchema.safeParse(input);
  let browserVersion: string | null = null;
  let targetScope: string | null = null;
  const receipt = (status: Status, detail: string) => ({
    schemaVersion: 1 as const,
    provenance: 'local-runner' as const,
    contractHash: contract.success ? digestJSON(contract.data) : null,
    contractId: contract.success ? contract.data.id : null,
    runnerVersion,
    appRevision: revision,
    browserVersion,
    viewport: { width: 1280, height: 800 },
    timestamp: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    targetScope,
    status,
    detail,
    assertions,
  });
  if (!contract.success) return receipt('SETUP_ERROR', 'The contract is invalid. ' + contract.error.issues[0]?.message);
  const journey = contract.data;
  if (journey.review.state !== 'approved') return receipt('REVIEW_REQUIRED', 'Approve and freeze the contract before execution.');
  const timeout = AbortSignal.timeout(journey.limits.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let session;
  try {
    const target = approvedTarget(approvedOrigin(baseUrl), journey.route);
    targetScope = journey.route;
    session = await openBrowserSession(target, signal);
    const { browser, page } = session;
    browserVersion = browser.version();
    for (const check of journey.checks) {
      signal.throwIfAborted();
      const response = await page.goto(target.href, { waitUntil: 'load' });
      if (!response?.ok() || page.url() !== target.href) {
        return receipt('SETUP_ERROR', 'The reviewed document did not load at its approved route.');
      }
      const result = await executeCheck(page, journey, check, options.allowActivation === true);
      assertions.push(result);
    }
    if (assertions.some(item => item.status === 'REVIEW_REQUIRED')) return receipt('REVIEW_REQUIRED', 'At least one check requires review.');
    if (assertions.some(item => item.status === 'FAIL')) return receipt('FAIL', 'At least one independently executed requirement failed.');
    return receipt('PASS', 'Every reviewed requirement passed in this browser run.');
  } catch {
    return receipt('SETUP_ERROR', signal.aborted ? 'Execution was interrupted or reached its time limit.' : 'The approved browser target or setup failed.');
  } finally {
    await session?.close();
  }
}

export type JourneyReceipt = Awaited<ReturnType<typeof executeJourney>>;
