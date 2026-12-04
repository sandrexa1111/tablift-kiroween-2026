import composedPatch from '../../../../docs/cases/codeorbit/runtime-generated.patch?raw';
import openerPatch from '../../../../docs/cases/codeorbit/partial-opener.patch?raw';
import { adversary, assertionList, commit, composition, contractDigest, dossier, localLink,
  patchApproval, proofDigest, sourceFile, stages } from './apex-evidence.ts';
import { orbitProofDownload, repo } from './cases.ts';
import { button, download, node, outcome } from './journey-map.ts';

const sourceStage = dossier.receipt.events.find(event=>event.seq===composition.keyboard.sourceValidationEvent);
const keyboardEdit = sourceStage?.detail.stageEdits?.[0];
const readEvent = dossier.receipt.events.find(event=>event.kind==='TOOL_REQUEST' && event.detail.tool==='read_source');
const file = dossier.patch.changes[0];
const contributionLabels = {
  composed:{title:'Composed diff', reason:'Both recorded edits share the original preimage. Static validation and an independent replay reproduced the approved bytes.'},
  partial:{title:'Opener edit', reason:'Qwen mission A restored the opener. The browser still observed escaped focus.'},
  keyboard:{title:'Tab boundary edit', reason:'Qwen mission B generated the keyboard listener. This edit is shown as recorded. The independently tested candidate combines it with the opener edit.'},
  original:{title:'Pinned source', reason:'This is the reviewed preimage recorded before either model contribution. The original source failed containment and Escape restoration.'},
} as const;
type DiffMode = keyof typeof contributionLabels;
const tokens = /(\/\/.*$|\/\*.*?\*\/|['"][^'"\n]*['"]|\b(?:const|let|export|function|return|if|else|new|class|static|async|await)\b|\b(?:true|false|null|undefined|\d+)\b)/g;

function highlighted(text: string) {
  const code = node('code');
  let cursor = 0;
  for (const token of text.matchAll(tokens)) {
    const index = token.index ?? 0;
    code.append(text.slice(cursor,index));
    const word = token[0];
    const color = word.startsWith('/') ? 'comment' : /^['"]/.test(word) ? 'string' : /^\d|^(true|false|null|undefined)$/.test(word) ? 'value' : 'keyword';
    code.append(node('span',word,'apex-syntax-'+color));
    cursor = index + word.length;
  }
  code.append(text.slice(cursor));
  return code;
}

function diffRow(before: string, after: string, marker: string, text: string, style?: string) {
  const row = node('div',undefined,'apex-code-row'+(style?' apex-code-'+style:''));
  const first=node('span',before,'apex-code-number');
  const second=node('span',after,'apex-code-number');
  const sign=node('span',marker,'apex-code-marker');
  first.setAttribute('aria-hidden','true'); second.setAttribute('aria-hidden','true'); sign.setAttribute('aria-hidden','true');
  const spoken = style === 'added' ? 'Added, new line '+after+': ' : style === 'removed' ? 'Removed, original line '+before+': '
    : style === 'hunk' ? 'File context: ' : before || after ? 'Line '+(after||before)+': ' : '';
  row.append(first,second,sign,node('span',spoken,'sr-only'),highlighted(text));
  return row;
}

function gitDiff(text: string) {
  const fragment = document.createDocumentFragment();
  let before=0,after=0;
  for (const line of text.trimEnd().split('\n')) {
    const hunk=/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) { before=Number(hunk[1]);after=Number(hunk[2]);fragment.append(diffRow('','','',line,'hunk')); }
    else if (!before) continue;
    else if (line.startsWith('+')) fragment.append(diffRow('',String(after++),'+',line.slice(1),'added'));
    else if (line.startsWith('-')) fragment.append(diffRow(String(before++),'','−',line.slice(1),'removed'));
    else fragment.append(diffRow(String(before++),String(after++),'',line.startsWith(' ')?line.slice(1):line));
  }
  return fragment;
}

function observedKeyboard() {
  const fragment = document.createDocumentFragment();
  if (!keyboardEdit) return fragment;
  const old = file.before.split('\n').findIndex(line=>line.startsWith(`export function ${keyboardEdit.symbol}(`))+1;
  fragment.append(diffRow('','','',keyboardEdit.symbol+' · model source excerpt','hunk'));
  for (const [offset,line] of keyboardEdit.source.split('\n').entries()) {
    fragment.append(diffRow('',String(old+offset),'',line));
  }
  return fragment;
}

function originalSource() {
  const fragment = document.createDocumentFragment();
  for (const [index,line] of file.before.split('\n').entries()) {
    fragment.append(diffRow(String(index+1),'','',line));
  }
  return fragment;
}

function dataList(items: [string,string][]) {
  const list=node('dl',undefined,'apex-meta');
  for (const [label,value] of items) list.append(node('dt',label),node('dd',value));
  return list;
}

function collapse(title: string, ...content: HTMLElement[]) {
  const details=node('details',undefined,'apex-text');
  details.append(node('summary',title),...content);
  return details;
}

export function apexRepairStudio() {
  const root=node('section',undefined,'apex-studio');
  root.dataset.apexDiff='';
  const top=node('header',undefined,'apex-module-header');
  const heading=node('h2','One file. Two model contributions.');
  top.append(node('p','CODEORBIT / APPROVED SOURCE CHANGE','apex-kicker'),heading,
    node('p','The operator approved the exact composition after reviewing both recorded edits.'));
  const modePicker=node('div',undefined,'apex-mode-picker');
  modePicker.setAttribute('role','group'); modePicker.setAttribute('aria-label','Recorded source contributions');
  const body=node('div',undefined,'apex-studio-body');
  const editor=node('div',undefined,'apex-code-editor');
  const titleBar=node('p',sourceFile,'apex-code-file');
  const code=node('div',undefined,'apex-code-content');
  code.tabIndex=0; code.setAttribute('role','region');code.setAttribute('aria-label','Source changes with original and replacement line numbers');
  editor.append(titleBar,code);
  const aside=node('aside',undefined,'apex-studio-context');
  aside.setAttribute('aria-label','Selected source evidence');
  const labels=Object.keys(contributionLabels) as DiffMode[];
  const controls=new Map<DiffMode,HTMLButtonElement>();
  const render=(mode: DiffMode)=>{
    const item=contributionLabels[mode];
    for (const [key,control] of controls) control.setAttribute('aria-pressed',String(key===mode));
    code.setAttribute('aria-label',item.title+' · source changes with line numbers');
    code.replaceChildren(mode==='keyboard' ? observedKeyboard() : mode==='original' ? originalSource()
      : gitDiff(mode==='partial'?openerPatch:composedPatch));
    code.scrollTop=0; code.scrollLeft=0;
    aside.replaceChildren(node('h3',item.title),node('p',item.reason),dataList([
      ['Pinned revision',commit],['Model',mode==='original'?'Pinned upstream source':mode==='partial'?composition.partial.model:composition.keyboard.model],
      ['Evidence',mode==='original'?'Chromium baseline':mode==='partial'?composition.partial.missionId:mode==='keyboard'?`Source validator event ${composition.keyboard.sourceValidationEvent}`:`Composition event ${composition.composed.compositionEvent}`],
      ['Patch approval',mode==='original'?'Original source only':mode==='partial'?composition.partial.restoredEarlierApproval:mode==='keyboard'?'Covered by the composed patch approval':patchApproval?.approvedHash??'Unavailable'],
    ]));
    if (mode!=='keyboard') aside.append(assertionList(stages[mode==='original'?0:mode==='partial'?1:2]));
    aside.append(localLink('Inspect repair proof','#proof'));
  };
  for (const mode of labels) {
    const control=button(contributionLabels[mode].title,()=>render(mode));
    control.classList.add('apex-mode'); controls.set(mode,control); modePicker.append(control);
  }
  root.addEventListener('select-patch',event=>{
    const selected=(event as CustomEvent<DiffMode|undefined>).detail;
    render(selected&&labels.includes(selected)?selected:'composed');
  });
  const provenance = node('p','Source read · '+(readEvent?`${readEvent.detail.path} lines ${readEvent.detail.startLine}–${readEvent.detail.endLine}`:sourceFile),'apex-meta-band');
  body.append(editor,aside);
  root.append(top,modePicker,body,provenance);
  render('composed');
  return root;
}

export function apexProofInspector() {
  const root=node('section',undefined,'apex-proof');
  const header=node('header',undefined,'apex-module-header');
  header.append(node('p','CODEORBIT / PORTABLE REPAIR DOSSIER','apex-kicker'),node('h2','Verification, down to the bytes.'),
    node('p','Review the pinned source, frozen requirement, model contributions, and exact operator approval behind this result.'));
  const actions=node('div',undefined,'work-actions');
  actions.append(orbitProofDownload(),button('Download frozen contract',()=>download('codeorbit-journey.json',JSON.stringify(dossier.contract,null,2))),
    localLink('Reproduce the exact release',repo+'/tree/main/docs/cases/codeorbit#reproduce-the-runtime-repair'));
  const grid=node('div',undefined,'apex-proof-grid');
  const manifest=node('section',undefined,'work-card');
  manifest.append(node('h3','Artifact identities'),dataList([['Original source',commit],['Journey Contract',contractDigest],
    ['Operator-approved patch',patchApproval?.approvedHash??'Unavailable'],['Dossier digest',proofDigest]]),
    node('p','Digests bind the recorded artifacts. Independent browser reruns establish the reviewed behavior.','work-meta'));
  manifest.append(collapse('Model contributions and approval',dataList([
    ['Opener mission',`${composition.partial.model} · ${composition.partial.missionId}`],
    ['Keyboard mission',`${composition.keyboard.model} · ${composition.keyboard.missionId}`],
    ['Composition journal event',String(composition.composed.compositionEvent)],
    ['Preimage replay',composition.composed.exactPublishedBytes?'Matched the exact published bytes':'Needs review'],
    ['Approval time',patchApproval?.at??'Unavailable'],
  ]),localLink('Compare the recorded changes','#repair')));
  const verified=node('section',undefined,'work-card');
  verified.append(node('h3','Independent Chromium'),assertionList(stages[2]),localLink('Compare three source versions','#verification'));
  grid.append(manifest,verified);
  const fail=node('section',undefined,'work-card apex-negative-module');
  const controls=adversary.deliberateControls;
  const negatives=[['Invalid JavaScript',controls.syntax],['Ambiguous anchor',controls.ambiguousAnchor],
    ['Overlapping anchors',controls.overlappingAnchors],['Changed proof with stale digest',controls.staleDigest],
    ['Changed proof with recomputed digest',controls.regeneratedDigest]] as const;
  const diagnostic=node('div',undefined,'apex-negative-grid');
  for (const [title,result] of negatives) {
    const titleRow=node('span',undefined,'apex-negative-label');
    titleRow.append(node('span',title),outcome(result.status));
    const row=collapse('',node('p',result.diagnostic,'diagnostic'));
    row.querySelector('summary')?.append(titleRow); diagnostic.append(row);
  }
  fail.append(node('h3','Five deliberate negative controls'),node('p','These checks used controlled inputs and a copied proof. The archived proof stayed intact.'),diagnostic,
    localLink('Read the control receipts',repo+'/tree/main/docs/evaluation/v6'));
  const regression=collapse('Protect this requirement in Guardian',node('p',dossier.guardian.instructions),localLink('Open Guardian','#guardian'));
  root.append(header,actions,grid,fail,regression);
  return root;
}
