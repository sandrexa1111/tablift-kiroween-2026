import proof from '../../../../docs/cases/controlled/repair-proof.json';
import archived from '../../../../docs/cases/controlled/live-workspace.json';
import { adversaryEvidence, guardianPack, orbitContract, orbitProofDownload, orbitRepairContract, orbitVerificationReplay,
  recordedOrbitRuns, repairComposition, repo, verificationSummary } from './cases.ts';
import { button, download, focusJourneyMap, node, outcome } from './journey-map.ts';
import { checksRatio, stages } from './apex-evidence.ts';

function link(label: string, url: string, primary = false) {
  const anchor = node('a',label,'btn btn-sm btn-' + (primary ? 'primary' : 'ghost'));
  anchor.href = url;
  return anchor;
}

export function proofDownload() {
  return button('Download repair dossier', () =>
    download('tablift-workshop-repair-proof.json', JSON.stringify(proof, null, 2)), 'primary');
}

function accordion(heading: string, ...content: HTMLElement[]) {
  const section = node('details',undefined,'work-card guided-stage');
  section.append(node('summary',heading),...content);
  return section;
}

export function walkthrough() {
  const root = node('div', undefined, 'judge-walkthrough');
  const flagship = node('section',undefined,'walkthrough-summary');
  const intro = node('div');
  intro.append(node('p','RECORDED RUNTIME REPAIR · CODEORBIT','work-context'),
    node('h2','Focus escaped the “Add a skill” dialog'),
    node('p','Shift+Tab reached a control behind the open dialog. Escape left focus on the page body. TABLIFT combined Qwen edits from two missions to repair the reviewed keyboard journey.'));
  const flagshipActions = node('div',undefined,'work-actions');
  flagshipActions.append(orbitProofDownload(),link('Open the repair canvas','#engineering'),link('Inspect the CodeOrbit repair','#cases'));
  intro.append(flagshipActions);
  const externalResults = node('div',undefined,'walkthrough-result');
  for (const stage of stages) {
    const row = node('div',undefined,'proof-line');
    row.append(node('strong',stage.label),node('code',`${checksRatio(stage)} assertions`),outcome(stage.state==='partial'?'PARTIAL':stage.result.status));
    externalResults.append(row);
  }
  externalResults.append(node('p','Same frozen contract · Independent Chromium','work-meta'));
  flagship.append(intro,externalResults);
  const orbitPath = accordion('Compare the recorded keyboard journeys',
    node('p','Choose an observed focus stop, or expand the full keyboard trace. Use the browser check menu to compare Escape and sample-data reachability.'),
    focusJourneyMap(recordedOrbitRuns,'Add your first skill','modalContainsFocus'));
  orbitPath.open = true;
  const orbitRequirement = accordion('Read the frozen CodeOrbit Journey Contract', orbitContract());
  const composition = accordion('See how TABLIFT composed two Qwen edits',repairComposition());
  const orbitVerification = accordion('Inspect the independent browser outcomes',
    node('p','A fresh upstream checkout, the opener-only edit and the approved composition all ran against the same frozen contract.'),
    orbitVerificationReplay(),
    link('Reproduce the exact published patch',repo + '/tree/main/docs/cases/codeorbit#reproduce-the-runtime-repair'));
  const rejections = accordion('See what the validator and browser rejected',adversaryEvidence());
  const orbitGuardian = accordion('Export proof and retain the requirement',
    node('p','The dossier carries the exact patch, approval, frozen requirement and before-and-after browser receipts. Guardian can rerun the requirement in a reviewed local environment.'),
    node('p','The hashes bind the recorded artifacts. Reproducing the browser run tests the behavior on a specific checkout.','work-meta'),
    button('Download CodeOrbit Guardian contract',()=>download('codeorbit-journey.json',JSON.stringify(orbitRepairContract,null,2)),'primary'),
    link('See Guardian’s four-state Workshop experiment','#guardian'));
  root.append(flagship,orbitPath,orbitRequirement,composition,orbitVerification,rejections,orbitGuardian);

  const workshop = node('section',undefined,'work-card workshop-walkthrough');
  workshop.append(node('p','CONTROLLED WORKSHOP EXERCISE','work-context'),node('h2','Try the keyboard barrier yourself'),
    node('p','Use Tab to experience the original Workshop barrier and its fixed version in your browser. The Workshop model mission and verification below are recorded.'),
    link('Try the interactive keyboard exercise','#capture',true));
  const runs = [
    { label: 'Original source', receipt: proof.receipt.baseline },
    { label: 'Approved model patch', receipt: proof.receipt.latest },
  ];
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
  protection.append(node('h3','Workshop repair proof'),
    node('p','Take the exact patch, source revision, model calls, operator approvals and before‑and‑after Chromium receipts. Verify the artifact identities locally and use Guardian to rerun the behavior.'),
    actions,node('code',proof.guardian.verification,'digest'),
    node('p','The hashes bind the recorded artifacts. Independent browser reruns establish the behavior on a specific checkout.','work-meta'));
  workshop.append(accordion('Compare the recorded Workshop focus journey',focusJourneyMap(runs,'Continue','reachableByTab')),
    repair,lab,protection);
  root.append(workshop);
  return root;
}
