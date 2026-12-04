import orbit from '../../../../docs/cases/codeorbit/browser-receipts.json';
import contract from '../../../../docs/cases/codeorbit/journey.json';
import orbitMission from '../../../../docs/cases/codeorbit/mission-public.json';
import runtimeV4 from '../../../../docs/cases/codeorbit/runtime-v4.json';
import runtimeV5 from '../../../../docs/cases/codeorbit/runtime-v5.json';
import capture from '../../../../docs/evaluation/codeorbit-capture.json';
import patch from '../../../../docs/cases/codeorbit/focus-repair.patch?raw';
import runtimePatch from '../../../../docs/cases/codeorbit/runtime-generated.patch?raw';
import orbitProof from '../../../../docs/cases/codeorbit/runtime-generated.proof.json';
import openerPatch from '../../../../docs/cases/codeorbit/partial-opener.patch?raw';
import replay from '../../../../docs/evaluation/v6/runtime-reproduction-with-partial.json';
import compositionReplay from '../../../../docs/evaluation/v6/composition.json';
import adversary from '../../../../docs/evaluation/v6/adversary.json';
import workshop from '../../../../docs/cases/controlled/guardian.json';
import { button, checkName, download, focusJourneyMap, node, outcome, type BrowserReceipt } from './journey-map.ts';

export const repo = 'https://github.com/sandrexa1111/tablift-kiroween-2026';
export const upstream = 'https://github.com/LetsCook-Organization/CodeOrbit';
export const pinned = 'b1357bf77b60bbadde00f6c21ee68f98bdc55ea9';
const casesPath = repo + '/tree/main/docs/cases/codeorbit';
export const recordedOrbitRuns = [
  { label: 'Original source', receipt: orbitProof.receipt.baseline },
  { label: 'Repaired source', receipt: orbitProof.receipt.latest },
];
export const orbitRepairContract = orbitProof.contract;
export const workshopRuns = workshop.receipts.map((receipt, index) => ({
  label: ['Original source', 'Repaired source', 'Reintroduced regression', 'Harmless focus stop'][index], receipt,
}));

function link(text: string, href: string) {
  const element = node('a', text, 'btn btn-ghost btn-sm');
  element.href = href;
  return element;
}

export function orbitProofDownload() {
  return button('Download CodeOrbit proof', () =>
    download('tablift-codeorbit-repair-proof.json', JSON.stringify(orbitProof, null, 2)), 'primary');
}

const composition = orbitProof.receipt.events.find(event => event.kind === 'COMPOSED_RUNTIME_EDITS')?.detail;
const keyboardStage = orbitProof.receipt.events.find(event => event.seq === composition?.keyboardStage)?.detail;
const priorRun = runtimeV5.runs.find(run => run.missionId === composition?.previousMission);
const priorCandidate = priorRun?.attemptResults.find(attempt => attempt.patchHash === composition?.previousPatchHash);
const patchApproval = orbitProof.receipt.approvals.find(entry => entry.subject === 'patch');

function diffView(source: string) {
  const view = node('pre',source,'code-diff');
  view.tabIndex = 0;
  return view;
}

function disclosure(title: string, ...content: HTMLElement[]) {
  const detail = node('details',undefined,'patch-expander');
  detail.append(node('summary',title),...content);
  return detail;
}

export function repairComposition() {
  const section = node('div',undefined,'composition-report');
  if (!composition || !keyboardStage || !priorCandidate || !patchApproval) {
    section.append(node('p','The recorded composition evidence is unavailable.'));
    return section;
  }
  const parts = node('ol',undefined,'composition-parts');
  const opener = node('li');
  const openerCheck = priorCandidate.receipt.assertions.find(check => check.kind === 'focusRestoredOnClose');
  const containmentCheck = priorCandidate.receipt.assertions.find(check => check.kind === 'modalContainsFocus');
  opener.append(node('h3','Opener restoration'),node('p','An earlier Qwen mission saved the element that had focus when the dialog opened and returned focus to it after closing.'),
    node('p','Mission ' + composition.previousMission,'work-meta'));
  for (const [label,check] of [['Escape restoration',openerCheck],['Containment',containmentCheck]] as const) {
    if (!check) continue;
    const row = node('div',undefined,'proof-line');
    row.append(node('span',label),outcome(check.status));
    opener.append(row);
  }
  opener.append(disclosure('Read the earlier exact patch',diffView(openerPatch)));
  const keyboard = node('li');
  keyboard.append(node('h3','Keyboard boundaries'),node('p','A later Qwen mission produced a scoped edit that wraps focus at the first and last controls while preserving native Tab between them.'),
    node('p','Mission ' + composition.keyboardMission + ' · event ' + composition.keyboardStage,'work-meta'));
  for (const edit of keyboardStage.stageEdits ?? []) keyboard.append(disclosure('Read ' + edit.symbol,diffView(edit.source)));
  const composed = node('li');
  composed.append(node('h3','Exact patch approval'),node('p','TABLIFT validated the original source anchors and combined the nonoverlapping edits. A separate model critique and operator review preceded the exact-hash approval and isolated browser test.'),
    node('p','Approved ' + patchApproval.at + ' · recorded UTC','work-meta'),
    node('code',patchApproval.approvedHash,'digest'));
  parts.append(opener,keyboard,composed);
  section.append(parts,node('p',compositionReplay.composed.exactPublishedBytes
    ? 'An independent replay rebuilt the approved patch byte for byte from the recorded model edits.' : 'The composition replay needs review.','work-meta'),
    disclosure('Inspect the exact composed diff',diffView(runtimePatch)));
  return section;
}

export function orbitVerificationReplay() {
  const labels = ['Pinned original','Opener-only edit','Approved composition'];
  return verificationSummary(replay.receipts.map((receipt,index)=>({label:labels[index],receipt})));
}

export function adversaryEvidence() {
  const section = node('div',undefined,'adversary-results');
  const diagnostics = [
    {label:'Invalid JavaScript',match:(reason: string) => reason.startsWith('Unexpected token')},
    {label:'Overlapping anchors',match:(reason: string) => reason.includes('overlap in the source')},
  ];
  for (const {label,match} of diagnostics) {
    const run = runtimeV5.runs.find(item=>item.events.some(event=>event.kind==='SOURCE_VALIDATION_FAILED' &&
      typeof event.detail.reason === 'string' && match(event.detail.reason)));
    const event = run?.events.find(item=>item.kind==='SOURCE_VALIDATION_FAILED' && typeof item.detail.reason === 'string' && match(item.detail.reason));
    if (event) section.append(disclosure(label + ' · rejected',node('p',event.detail.reason,'diagnostic'),
      node('p','Recorded static-validator event ' + event.seq + ' · mission ' + run?.missionId,'work-meta')));
  }
  const partial = priorCandidate?.receipt.assertions.find(check => check.kind === 'modalContainsFocus');
  if (partial) section.append(disclosure('Incomplete patch · browser ' + partial.status, node('p',partial.reason),
    node('p','Recorded Chromium result from the earlier opener-restoration candidate.','work-meta')));
  section.append(disclosure('Composed patch · browser ' + orbitProof.receipt.latest.status,
    node('p',orbitProof.receipt.latest.detail),node('p','Fresh independent rerun · ' + replay.receipts[2].status,'work-meta')));
  const control = adversary.deliberateControls;
  section.append(disclosure('Intentional negative controls',
    node('p','Ambiguous preimage · ' + control.ambiguousAnchor.status + ' · ' + control.ambiguousAnchor.diagnostic),
    node('p','Changed proof with a recomputed outer digest · ' + control.regeneratedDigest.status + ' · ' + control.regeneratedDigest.diagnostic),
    node('p','The archived proof bytes were preserved. This checks consistency with the approved patch identity.','work-meta'),
    link('Read the control receipts and replay command',repo + '/tree/main/docs/evaluation/v6')));
  return section;
}

export function caseLibrary() {
  const root = node('section', undefined, 'work-card case-detail');
  const top = node('div', undefined, 'work-card-head');
  top.append(node('h2','CodeOrbit'), node('span','Independent project · MIT','work-meta'));
  const specs = node('dl', undefined, 'case-facts');
  for(const [key,value] of [
    ['Issue','Shift+Tab leaves the “Add a skill” dialog. Escape returns focus to the document body.'],
    ['Expected','Reach ten distinct controls with native keyboard navigation in each direction. After Escape, return focus to the actual opener.'],
    ['Unrelated check','The sample-data control remains reachable.'],
    ['Pinned source', pinned],
    ['Patch attribution','Two Qwen 3.5 9B edits composed by TABLIFT from the mission journal. An operator approved the exact combination.'],
    ['Scope','One Chromium dialog on the pinned revision. The candidate passed locally.'],
  ]) specs.append(node('dt',key),node('dd',value));
  const actions = node('div', undefined, 'work-actions');
  actions.append(orbitProofDownload(), button('Export case history', () => download('codeorbit-dossier.json', JSON.stringify({
    schemaVersion: 1, project: 'CodeOrbit', revision: pinned, upstream: upstream + '/issues/14',
    runtimeProof: orbitProof, earlierModelMission: orbitMission,
    separateControl: { attribution: 'Separately authored local patch based on Kiro bugfix design', contract, receipts: orbit.receipts, patch },
    runtimeEvaluation: { v4:runtimeV4, v5:runtimeV5 }, capture,
    reproduction: casesPath + '#reproduce',
    limits: ['One dialog and pinned revision in Chromium', 'Local correction only'],
  }, null, 2))), link('Upstream issue', upstream + '/issues/14'), link('Reproduce the runtime repair', casesPath + '#reproduce-the-runtime-repair'));
  const correction = node('details', undefined, 'patch-expander');
  correction.append(node('summary','Compare the recorded model edits'), repairComposition());
  const control = node('details', undefined, 'patch-expander');
  control.append(node('summary','Inspect the separately authored Kiro-guided correction'), node('pre', patch, 'code-diff'));
  const trials = node('details',undefined,'patch-expander');
  trials.append(node('summary','Inspect the runtime repair experiments'));
  for (const run of runtimeV4.runs) {
    const row = node('div',undefined,'proof-line');
    const summary = node('div');
    summary.append(node('strong',run.model + ' · ' + run.method),
      node('p',run.repairAttempts + ' source attempts · ' + run.modelCalls + ' model calls · ' + run.toolCalls + ' tool calls','work-meta'));
    row.append(summary,outcome(run.phase));
    trials.append(row);
  }
  for (const run of runtimeV5.runs) {
    const row = node('div',undefined,'proof-line');
    const summary = node('div');
    const receipt = run.candidate as { status: string } | null;
    const candidate = receipt ? ' · candidate ' + receipt.status : '';
    summary.append(node('strong','V5 · ' + run.method),
      node('p',run.model + ' · ' + run.budget.attempts + ' source attempts · original ' + run.original.status + candidate,'work-meta'));
    row.append(summary,outcome(run.phase));
    trials.append(row);
  }
  root.append(top, specs, actions, focusJourneyMap(recordedOrbitRuns,'Add your first skill','modalContainsFocus'), correction, trials, control);
  return root;
}

const ciTemplate = `# Template. Set TABLIFT_DIR and PORT for your reviewed local fixture.
# Use the vetted TABLIFT installation from the release checkout.
# Run this step after starting your reviewed local fixture server.
- name: Verify the reviewed TABLIFT contract
  shell: bash
  run: |
    npm --prefix "$TABLIFT_DIR" run guardian -- verify "$GITHUB_WORKSPACE/contract.json" \\
      --origin "http://127.0.0.1:$PORT" --revision "$GITHUB_SHA" --out "$GITHUB_WORKSPACE/guardian-receipt.json"
`;
export function guardianPack(journey: unknown = workshop.contract, receipts?: readonly BrowserReceipt[]) {
  const isReviewedWorkshop = journey === workshop.contract;
  return {
    schemaVersion: 1, contract: journey, receipts: receipts ?? workshop.receipts,
    ci: { status: 'Template for a reviewed local fixture', step: ciTemplate,
      allowActivation: 'For a reviewed harmless effect only, add --allow-local-activation.' },
    ...(isReviewedWorkshop ? { actualCi: repo + '/actions/runs/46930262691' } : {}),
  };
}
export function guardianPanel() {
  const container = node('section', undefined, 'work-card');
  container.append(node('h2','Guardian workflow'), node('p','Keep the reviewed keyboard contract in your repository. Rerun it in CI against each source revision.'));
  const matrix = node('div', undefined, 'proof-matrix-v4');
  for(const run of workshopRuns) {
    const item = node('div',undefined,'proof-line');
    item.append(node('strong',run.label),outcome(run.receipt.status));
    matrix.append(item);
  }
  const actions = node('div', undefined, 'work-actions');
  actions.append(button('Download contract',()=>download('contract.json',JSON.stringify(workshop.contract,null,2)),'primary'),
    button('Download CI template',()=>download('guardian-step.yml',ciTemplate,'text/yaml')),
    button('Export regression dossier',()=>download('guardian-dossier.json',JSON.stringify(guardianPack(),null,2))),
    link('Open CI run',repo+'/actions/runs/46930262691'));
  container.append(matrix, actions, node('p','The published CI run covered the controlled fixture. The downloadable step is a template for an independently reviewed project.','work-meta'));
  return container;
}
export function repairArchive() {
  const root = node('section', undefined, 'work-card');
  root.append(node('h2','CodeOrbit focus correction'),
    node('p','The approved patch combines a Qwen keyboard edit with a Qwen edit that already restored the opener in independent Chromium testing.'),
    node('code',orbitProof.receipt.latest.appRevision,'digest'),
    node('pre',runtimePatch,'code-diff'));
  return root;
}
export function orbitContract() {
  const root = node('section',undefined,'work-card');
  const names = node('ol',undefined,'contract-checks');
  for (const check of orbitProof.contract.checks) {
    const target = 'target' in check ? check.target?.value : undefined;
    names.append(node('li',checkName(check.kind) + (target ? ' · ' + target : '') +
      ('maxSteps' in check ? ' · ' + check.maxSteps + ' initial Tab steps' : '')));
  }
  root.append(node('h2','Reviewed CodeOrbit contract'),node('p',orbitProof.contract.expected),names,
    node('p','Pinned original source · ' + pinned,'work-meta'),
    node('p','Contract SHA-256 · ' + orbitProof.receipt.contractHash,'work-meta'),
    button('Download CodeOrbit contract',()=>download('codeorbit-journey.json',JSON.stringify(orbitProof.contract,null,2)),'primary'));
  return root;
}
export function verificationSummary(runs: readonly { label:string; receipt: { assertions: { kind:string; status:string; reason:string }[] } }[]) {
  const wrap = node('div',undefined,'verification-list');
  for (const run of runs) {
    const section = node('section',undefined,'work-card');
    section.append(node('h3',run.label));
    for (const check of run.receipt.assertions) {
      const row = node('div',undefined,'proof-line');
      const details = node('div');
      details.append(node('strong',checkName(check.kind)),node('p',check.reason,'work-meta'));
      row.append(details,outcome(check.status));
      section.append(row);
    }
    wrap.append(section);
  }
  return wrap;
}
