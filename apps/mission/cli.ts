import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { digestJSON } from '../../packages/core/journey-schema.js';
import { previewPatch } from '../../packages/agent/src/approved-source.js';
import { initializeMission, MissionController, readMission, scopeSchema } from '../../packages/agent/src/mission-controller.js';

function output(value: unknown) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

function readScope(filename?: string) {
  if (!filename) throw new Error('Supply a local --scope file.');
  const bytes = readFileSync(filename);
  if (bytes.length > 32 * 1024) throw new Error('Scope file exceeds 32 KiB.');
  return scopeSchema.parse(JSON.parse(bytes.toString('utf8')));
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const { values } = parseArgs({ args, options: {
    expected: { type: 'string' }, reason: { type: 'string' }, state: { type: 'string' }, scope: { type: 'string' }, approve: { type: 'string' },
    'confirm-cloud': { type: 'boolean' }, out: { type: 'string' }, from: { type: 'string' },
  } });
  if (command === 'scope') {
    const scope = readScope(values.scope);
    output({ scope, approvalHash: digestJSON(scope), disclosure: 'The displayed evidence and approved source excerpts may be sent to this provider.' });
    return;
  }
  if (!values.state) throw new Error('Supply --state with a path to the mission directory.');
  const directory = resolve(values.state);
  if (command === 'init') {
    const scope = readScope(values.scope);
    if (digestJSON(scope) !== values.approve) throw new Error('Use mission scope to review the inputs before approving the exact scope hash.');
    if (['gemini', 'anthropic'].includes(scope.provider.kind) && !values['confirm-cloud']) {
      throw new Error('A cloud provider requires explicit consent for data disclosure and billable inference.');
    }
    mkdirSync(dirname(directory), { recursive: true, mode: 0o700 });
    output(initializeMission(directory, scope).receipt());
    return;
  }
  const lock = resolve(directory, 'active.lock');
  const cancel = resolve(directory, 'cancel');
  if (command === 'cancel' && existsSync(lock)) {
    writeFileSync(cancel, 'cancel\n', { mode: 0o600 });
    output({ result: 'Cancellation requested.' });
    return;
  }
  const inspection = ['status', 'export', 'export-proof', 'show-contract', 'show-patch'].includes(command);
  const signal = new AbortController();
  if (command === 'recover' && existsSync(lock)) {
    const pid = Number(readFileSync(lock, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 1) throw new Error('Invalid lock owner. Inspect the active lock.');
    try {
      process.kill(pid, 0);
      throw new Error('There is still an active mission operation.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
      rmSync(lock);
    }
  }
  const descriptor = inspection ? undefined : openSync(lock, 'wx', 0o600);
  if (descriptor !== undefined) writeFileSync(descriptor, String(process.pid));
  const stop = () => signal.abort();
  const watcher = inspection ? undefined : setInterval(() => { if (existsSync(cancel)) stop(); }, 40).unref();
  if (!inspection) process.once('SIGINT', stop);
  let control: MissionController | undefined;
  try {
    control = new MissionController(directory, readMission(directory), signal.signal);
    if (!inspection && existsSync(cancel)) stop();
    switch (command) {
      case 'investigate': await control.investigate(); break;
      case 'review-contract': control.reviseExpected(values.approve ?? '', values.expected ?? ''); break;
      case 'approve-contract': await control.approveContract(values.approve ?? ''); break;
      case 'repair': await control.repair(); break;
      case 'compose-partial':
        if (!values.from) throw new Error('Supply the earlier mission directory with --from and the exact inspected prior patch using --approve.');
        await control.composePartial(resolve(values.from), values.approve ?? '');
        break;
      case 'reject-patch': control.rejectPatch(values.approve ?? '', values.reason ?? ''); break;
      case 'approve-patch': await control.approvePatch(values.approve ?? ''); break;
      case 'recover': control.recover(); break;
      case 'cancel': control.cancel(); break;
      case 'show-contract': {
        const { draft, frozen, frozenHash } = control.state;
        if (!draft) throw new Error('The mission has no draft yet.');
        output({ draft, approvalHash: digestJSON(draft), frozen, frozenHash });
        return;
      }
      case 'show-patch':
        if (!control.state.patch) throw new Error('The mission has no proposal yet.');
        output({ ...previewPatch(control.state.patch), proposal: control.state.proposal, critic: control.state.critic });
        return;
      case 'status':
      case 'export':
      case 'export-proof': break;
      default: throw new Error('Use mission scope, init, investigate, show-contract, review-contract, approve-contract, repair, compose-partial, show-patch, approve-patch, reject-patch, status, export, export-proof, cancel, or recover.');
    }
    const receipt = command === 'export-proof' ? control.proof() : control.receipt();
    if (values.out) writeFileSync(values.out, JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 });
    output(receipt);
  } catch (error) {
    control?.fail(error);
    throw error;
  } finally {
    clearInterval(watcher);
    process.removeListener('SIGINT', stop);
    if (descriptor !== undefined) {
      closeSync(descriptor);
      rmSync(lock, { force: true });
      rmSync(cancel, { force: true });
    }
  }
}

main().catch(error => {
  const message = (error instanceof Error ? error.message : 'Mission failed.').replace(/https?:\/\/\S+/g, '[endpoint]');
  console.error(message.slice(0, 1000));
  process.exitCode = 2;
});
