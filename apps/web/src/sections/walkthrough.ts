import proof from '../../../../docs/cases/controlled/repair-proof.json';
import archived from '../../../../docs/cases/controlled/live-workspace.json';
import { guardianPack, orbitProofDownload, recordedOrbitRuns, verificationSummary } from './cases.ts';
import { button, download, focusJourneyMap, node, outcome } from './journey-map.ts';

function link(label: string, url: string, primary = false) {
  const anchor = node('a',label,'btn btn-sm btn-' + (primary ? 'primary' : 'ghost'));
  anchor.href = url;
  return anchor;
}

export function proofDownload() {
  return button('Download repair dossier', () =>
    download('tablift-workshop-repair-proof.json', JSON.stringify(proof, null, 2)), 'primary');
}

export function walkthrough() {
  const root = node('div', undefined, 'judge-walkthrough');
  const flagship = node('section',undefined,'walkthrough-summary');
  const intro = node('div');
  intro.append(node('p','RECORDED RUNTIME REPAIR · CODEORBIT','work-context'),
    node('h2','A real dialog let keyboard focus escape'),
    node('p','TABLIFT composed two genuine Qwen source edits for this independently reported issue. The same browser contract failed on the pinned original and passed on the approved isolated candidate.'));
  const flagshipActions = node('div',undefined,'work-actions');
  flagshipActions.append(link('Inspect the CodeOrbit repair','#cases'), orbitProofDownload());
  intro.append(flagshipActions);
  const externalResults = node('div',undefined,'walkthrough-result');
  for (const run of recordedOrbitRuns) {
    const row = node('div',undefined,'proof-line');
    row.append(node('strong',run.label),outcome(run.receipt.status));
    externalResults.append(row);
  }
  flagship.append(intro,externalResults);
  root.append(flagship);
  const top = node('section',undefined,'walkthrough-summary');
  const copy = node('div');
  copy.append(node('p','RECORDED MODEL REPAIR · WORKSHOP','work-context'),
    node('h2','Tab skipped Continue'),
    node('p','In the pinned Workshop source, Tab reached the workshop field and Schedule help. Continue remained out of reach. A local Qwen mission proposed the exact source change below, and Chromium independently measured the result.'));
  const comparison = node('div',undefined,'walkthrough-result');
  for (const [label, result] of [['Original source',proof.receipt.baseline.status],['Model-proposed repair',proof.receipt.latest.status]]) {
    const row = node('div',undefined,'proof-line');
    row.append(node('strong',label), outcome(result));
    comparison.append(row);
  }
  top.append(copy,comparison);
  root.append(top);
  const runs = [
    { label: 'Original source', receipt: proof.receipt.baseline },
    { label: 'Approved model patch', receipt: proof.receipt.latest },
  ];
  const accordion = (heading: string, ...content: HTMLElement[]) => {
    const section = node('details',undefined,'work-card guided-stage');
    const summary = node('summary');
    summary.append(node('span',heading));
    section.append(summary,...content);
    return section;
  };
  const path = accordion('See the captured focus journey',
    node('p','Compare actual native Tab steps from the two recorded Chromium sessions.'),
    focusJourneyMap(runs,'Continue','reachableByTab'),
    link('Try the interactive keyboard exercise','#capture'));
  path.open = true;
  const contract = accordion('Read the reviewed behavior',
    node('p',proof.contract.expected),
    node('p','Guardian also checks that Schedule help still works independently.'),
    node('code',proof.receipt.contractHash,'digest'));
  const patch = archived.patch.changes[0];
  const preview = node('pre', [
    ...patch.removed.map(line => '- ' + line),
    ...patch.added.map(line => '+ ' + line),
  ].join('\n'),'code-diff');
  preview.tabIndex = 0;
  const repair = accordion('Inspect the exact source change',
    node('p','Qwen 3.5 4B replaced the mouse-only control with a native button. The operator approved the exact patch and the controller applied it to an isolated Git checkout.'),
    preview,
    node('p', 'Original Git revision · ' + proof.receipt.sourceRevision, 'work-meta'),
    node('p', 'Patch SHA-256 · ' + archived.patch.hash, 'work-meta'));
  const lab = accordion('Inspect independent verification', verificationSummary(runs),
    node('p','Both browser runs were bound to the same approved contract. The repaired checkout passed all three assertions.'));
  const actions = node('div',undefined,'work-actions');
  const bundle = guardianPack(proof.contract);
  actions.append(proofDownload(),button('Download Guardian contract',()=>download('contract.json',JSON.stringify(proof.contract,null,2))),
    button('Download CI step',()=>download('guardian-step.yml',bundle.ci.step,'text/yaml')),link('See the regression catch','#guardian'));
  const protection = node('section',undefined,'work-card proof-download');
  protection.append(node('h2','Proof-Carrying Repair'),
    node('p','Take the exact patch, source revision, model calls, operator approvals and before‑and‑after Chromium receipts. Verify the artifact identities locally and use Guardian to rerun the behavior.'),
    actions,node('code',proof.guardian.verification,'digest'),
    node('p','The hashes bind the recorded artifacts. Independent browser reruns establish the behavior on a specific checkout.','work-meta'));
  root.append(path,contract,repair,lab,protection,
    link('Explore the independent CodeOrbit case','#cases'));
  return root;
}
