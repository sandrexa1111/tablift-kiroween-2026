import proof from '../../../../docs/cases/controlled/guardian.json';
import externalScan from '../../../../docs/evaluation/codeorbit-scan-baseline.json';
import externalCapture from '../../../../docs/evaluation/codeorbit-capture.json';
import { type Report, reportToMarkdown, validateReport } from '../schema.ts';

import recordedMission from '../../../../docs/cases/controlled/mission-public.json';
import workspaceMission from '../../../../docs/cases/controlled/live-workspace.json';
import nativeBugfix from '../../../../.kiro/specs/focus-journey-accessible-name/bugfix.md?raw';

type RecordedMission = {
  phase: string;
  contractHash: string;
  models: { model: string; inputTokens: number | null; outputTokens: number | null; durationMs: number }[];
  budget: { modelCalls: number; toolCalls: number; attempts: number };
  events: { role: string; kind: string; timestamp: string; detail: Record<string, unknown> }[];
  baseline?: { status: string };
  latest?: { status: string };
  critic?: { verdict: string; concerns: string[] };
};
const mission = workspaceMission.receipt as RecordedMission;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, value?: string, className?: string) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function download(filename: string, value: string, type = 'application/json') {
  const downloadUrl = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

function button(label: string, action: () => void, variant = 'secondary') {
  const node = element('button', label, 'btn btn-' + variant + ' btn-sm');
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function section(id: string, title: string) {
  const body = element('section', undefined, 'section');
  body.id = id;
  const heading = element('h2', title);
  heading.id = id + '-heading';
  body.setAttribute('aria-labelledby', heading.id);
  body.append(heading);
  return body;
}

export function evidenceLab() {
  const body = section('verification', 'Verification laboratory');
  body.append(element('p', 'Guardian executed the same Journey Contract against four local source versions. Each row opens the recorded browser receipt.', 'section-intro'));
  const matrix = element('div', undefined, 'proof-matrix');
  const variants = {
    before: 'Original source', repaired: 'Repaired source', reintroduced: 'Deliberate regression', drift: 'Added focus stop',
  };
  for (const receipt of proof.receipts) {
    const row = element('details', undefined, 'proof-row');
    const summary = element('summary');
    const label = variants[receipt.variant as keyof typeof variants] || receipt.variant;
    summary.append(element('span', label), element('strong', receipt.status === 'PASS' ? 'Passed' : 'Failed',
      'proof-status ' + (receipt.status === 'PASS' ? 'is-pass' : 'is-fail')));
    const details = element('div', undefined, 'proof-details');
    const list = element('ul');
    for (const assertion of receipt.assertions) list.append(element('li', assertion.status + ' · ' + assertion.reason));
    details.append(list, element('p', 'Browser ' + receipt.browserVersion + ' · ' + receipt.durationMs + ' ms', 'mono'));
    row.append(summary, details);
    matrix.append(row);
  }
  body.append(matrix);
  const hash = element('p', 'Contract SHA-256 ' + proof.receipts[0].contractHash, 'hash-code');
  const actions = element('div', undefined, 'evidence-actions');
  actions.append(button('Download recorded receipts', () => download('guardian-proof.json', JSON.stringify(proof, null, 2))),
    button('Download approved contract', () => download('workshop-continue.json', JSON.stringify(proof.contract, null, 2)), 'ghost'));
  body.append(hash, actions);
  const patch = element('details', undefined, 'proof-row');
  const patchCode = element('pre');
  patchCode.textContent = '- <div class="continue" data-testid="continue">Continue</div>\n+ <button type="button" class="continue" data-testid="continue">Continue</button>';
  patch.append(element('summary', 'Inspect the source repair'), patchCode);
  body.append(patch);
  return body;
}

export function contractStudio() {
  const body = section('contract', 'Journey Contract');
  body.append(element('p', 'Describe the keyboard behavior you expect. Guardian can run the downloaded contract after you review the local route, control and bound.', 'section-intro'));
  const form = element('form', undefined, 'contract-fields');
  const fields = [
    { name: 'goal', title: 'Expected keyboard behavior', value: 'Continue receives focus when navigating with Tab.', max: 200 },
    { name: 'route', title: 'Approved route', value: '/', max: 256 },
    { name: 'target', title: 'Target test ID', value: 'continue', max: 128 },
    { name: 'bound', title: 'Maximum Tab presses', value: '8', max: 2 },
  ];
  for (const field of fields) {
    const label = element('label', undefined, 'field-group');
    label.append(element('span', field.title, 'field-label'));
    const input = element('input', undefined, 'field-input');
    input.type = field.name === 'bound' ? 'number' : 'text';
    input.name = field.name;
    input.value = field.value;
    input.maxLength = field.max;
    input.required = true;
    if (field.name === 'bound') { input.min = '1'; input.max = '40'; }
    label.append(input);
    form.append(label);
  }
  const label = element('label', undefined, 'contract-confirm');
  const check = element('input');
  check.type = 'checkbox';
  check.required = true;
  label.append(check, element('span', 'I reviewed the intended behavior, route, target, limits and effects.'));
  const submit = element('button', 'Approve and download', 'btn btn-primary btn-sm');
  submit.type = 'submit';
  const status = element('p', undefined, 'field-hint');
  status.role = 'status';
  form.append(label, submit, status);
  form.addEventListener('input', event => { if (event.target !== check) check.checked = false; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const route = String(data.get('route')).trim();
    const value = String(data.get('target')).trim();
    const title = String(data.get('goal')).trim();
    const maxSteps = Number(data.get('bound'));
    if (!/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(route) || route.split('/').some(part => part === '.' || part === '..')
      || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value) || !title || !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 40) {
      status.textContent = 'Enter a local route such as /, a test ID such as continue, and a bound from 1 to 40.';
      return;
    }
    const contract = {
      schemaVersion: 1, id: 'tablift-' + crypto.randomUUID(), title, route, expected: title,
      target: { kind: 'testId', value }, setup: { kind: 'fresh-page' },
      checks: [{ kind: 'reachableByTab', maxSteps }], evidenceIds: [],
      limits: { timeoutMs: 15000 }, limitations: ['This contract checks keyboard reachability on the approved local route.'],
      review: { state: 'approved', reviewedFields: ['goal','target','route','bound','effects'], reviewedAt: new Date().toISOString() },
    };
    download('journey-contract.json', JSON.stringify(contract, null, 2));
    status.textContent = 'Approved contract downloaded. Run it with Guardian against your local application.';
  });
  body.append(form);
  return body;
}

export function observatory() {
  const body = section('observatory', 'Agent observatory');
  body.append(element('p', 'Recorded runtime evidence from a local model mission. Open the private local workspace to run a new investigation with an approved provider.', 'section-intro'));
  if (!mission) {
    body.append(element('p', 'No recorded model mission is bundled. Run the developer CLI with a configured provider.', 'field-hint'));
    return body;
  }
  const summary = element('p', 'Recorded local run · ' + mission.phase.replaceAll('_', ' ').toLowerCase(), 'recorded-caption');
  body.append(summary);
  const data = element('dl', undefined, 'recorded-metrics');
  for (const [label, value] of [
    ['Model', [...new Set(mission.models.map(call => call.model))].join(', ')],
    ['Model calls', String(mission.budget.modelCalls)],
    ['Tool calls', String(mission.budget.toolCalls)],
    ['Patch attempts', String(mission.budget.attempts)],
    ['Model input / output', mission.models.reduce((total, call) => total + (call.inputTokens ?? 0), 0)
      + ' / ' + mission.models.reduce((total, call) => total + (call.outputTokens ?? 0), 0) + ' tokens'],
    ['Baseline', mission.baseline?.status ?? 'Pending'],
    ['After repair', mission.latest?.status ?? 'Pending'],
  ]) data.append(element('dt', label), element('dd', value));
  body.append(data);
  const eventList = element('ol', undefined, 'recorded-events');
  for (const event of mission.events.filter(item =>
    ['FINDING', 'TOOL_RESULT', 'CONTRACT_DRAFT', 'PATCH_PROPOSED', 'PATCH_REVIEW', 'BROWSER_TEST', 'APPROVAL'].includes(item.kind))) {
    const entry = element('li');
    entry.append(element('strong', event.role),
      element('span', event.kind.toLowerCase().replaceAll('_', ' ') + (event.detail.status ? ' · ' + event.detail.status : '')));
    eventList.append(entry);
  }
  body.append(eventList, button('Download live-workspace dossier', () =>
    download('workshop-live-workspace.json', JSON.stringify(workspaceMission, null, 2))),
    button('Download earlier CLI receipt', () => download('workshop-model-mission.json', JSON.stringify(recordedMission, null, 2)), 'ghost'));
  if (mission.critic?.concerns.length) {
    const critic = element('details', undefined, 'proof-row');
    const findings = element('ul', undefined, 'proof-details');
    mission.critic.concerns.forEach(note => findings.append(element('li', note)));
    critic.append(element('summary', 'Read the critic’s review'), findings);
    body.append(critic);
  }
  return body;
}

export function engineeringEvidence() {
  const body = element('section',undefined,'work-card');
  const root = 'https://github.com/sandrexa1111/tablift-kiroween-2026/blob/main/';
  body.append(element('h2','Kiro engineering evidence'),
    element('p','Kiro drafted the loopback feature and investigated a real accessible-name defect. Its property suite checks the running HTTP boundary. The mission journal above records separate Ollama runtime activity.'));
  const excerpt = nativeBugfix.trim().split('\n').slice(0,14).join('\n');
  body.append(element('pre',excerpt,'code-diff'));
  const actions = element('div',undefined,'work-actions');
  for (const [label,path] of [
    ['Native feature specification','.kiro/specs/live-mission-workspace/requirements.md'],
    ['Native map bugfix','.kiro/specs/focus-journey-accessible-name/bugfix.md'],
    ['Correctness tests','tests/workspace-properties.test.ts'],
  ]) {
    const link = element('a',label,'btn btn-ghost btn-sm');
    link.href = root + path;
    actions.append(link);
  }
  body.append(actions);
  return body;
}

export function externalCase() {
  const body = section('external-case', 'Independent case');
  body.append(element('p', 'CodeOrbit’s “Add a skill” dialog allowed Shift+Tab to reach background controls. Escape left focus on the document body. Chrome reproduced both behaviors on the pinned local checkout. A separate local source patch kept focus inside the modal and returned it to the opener.'));
  const details = element('p', 'Baseline · Chrome ' + externalScan.browser + ' · ' + externalScan.revision.slice(0, 12) + ' · MIT');
  details.className = 'hash-code';
  const capture = validateReport(externalCapture);
  const actions = element('div', undefined, 'evidence-actions');
  if (capture.ok) {
    const report: Report = capture.report;
    actions.append(button('Download capture report', () => download('codeorbit-capture.json', JSON.stringify(report, null, 2))),
      button('Read report as Markdown', () => download('codeorbit-capture.md', reportToMarkdown(report), 'text/markdown'), 'ghost'));
  }
  body.append(details, actions);
  return body;
}
