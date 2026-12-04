import dossier from '../../../../docs/cases/codeorbit/runtime-generated.proof.json';
import frozenReplay from '../../../../docs/evaluation/v6/runtime-reproduction-with-partial.json';
import composition from '../../../../docs/evaluation/v6/composition.json';
import adversary from '../../../../docs/evaluation/v6/adversary.json';
import { checkName, node, outcome } from './journey-map.ts';

export { dossier, composition, adversary };
export const stages = [
  { id: 'original', label: 'Original source', brief: 'Original', state: 'fail', result: frozenReplay.receipts[0] },
  { id: 'partial', label: 'First AI repair', brief: 'Partial repair', state: 'partial', result: frozenReplay.receipts[1] },
  { id: 'composed', label: 'Composed repair', brief: 'Composed repair', state: 'pass', result: frozenReplay.receipts[2] },
] as const;
export type Stage = typeof stages[number];
export const sourceFile = composition.source;
export const commit = frozenReplay.revision;
export const contractDigest = frozenReplay.contractHash;
export const patchApproval = dossier.receipt.approvals.find(entry => entry.subject === 'patch');
export const proofDigest = dossier.digest;
export const checksPassed = (stage: Stage) => stage.result.assertions.filter(check => check.status === 'PASS').length;
export const checksRatio = (stage: Stage) => `${checksPassed(stage)}/${stage.result.assertions.length}`;

export function localLink(label: string, href: string, style = 'ghost') {
  const link = node('a',label,'btn btn-' + style + ' btn-sm');
  link.href = href;
  return link;
}

export function assertionList(stage: Stage) {
  const list = node('ul',undefined,'apex-assertions');
  for (const check of stage.result.assertions) {
    const line = node('li');
    const detail = node('div');
    detail.append(node('strong',check.kind === 'reachableByTab' ? 'Reach sample data' : checkName(check.kind)),node('p',check.reason));
    line.append(detail,outcome(check.status));
    list.append(line);
  }
  return list;
}

export function selectStage(onSelect: (stage: Stage) => void, initial: Stage = stages[0], context = 'Recorded source version') {
  const list = node('div',undefined,'apex-stages');
  list.setAttribute('role','group');
  list.setAttribute('aria-label',context);
  const controls = new Map<Stage, HTMLButtonElement>();
  function sync(selected: Stage) {
    for (const [stage, control] of controls) control.setAttribute('aria-pressed',String(stage === selected));
  }
  for (const stage of stages) {
    const control = node('button',undefined,'apex-stage');
    control.type = 'button';
    control.dataset.state = stage.state;
    control.dataset.stage = stage.id;
    control.append(node('span',stage.label,'apex-stage-label'),node('strong',checksRatio(stage),'apex-stage-count'),
      node('span',' assertions passed','sr-only'));
    control.addEventListener('click',()=> { sync(stage); onSelect(stage); });
    controls.set(stage,control);
    list.append(control);
  }
  sync(initial);
  return { list, sync };
}
