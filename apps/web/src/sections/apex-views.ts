import { guardianPack, orbitProofDownload, repo, workshopRuns } from './cases.ts';
import { checksRatio, commit, contractDigest, localLink, selectStage, stages, type Stage } from './apex-evidence.ts';
import { button, checkName, download, node, outcome } from './journey-map.ts';

const checkLabels = ['Contain dialog focus','Restore the opener','Reach sample data'];
const tagNames: Record<string,string> = { input:'Input', button:'Button', select:'Select', textarea:'Text area',body:'Page body',a:'Link' };
const labelTag = (tag: string)=> tagNames[tag] ?? tag;
const observedOriginalControls = ['Name input','Close button','Sample data'];

export function apexFocusJourney() {
  const root = node('section',undefined,'apex-focus');
  const title = node('header',undefined,'apex-module-header');
  title.append(node('p','CODEORBIT / ADD A SKILL','apex-kicker'),node('h2','Where did focus go?'),
    node('p','Select a recorded stop to see the key and result. The original observation names its three controls. Replay receipts identify other stops by element type.'));
  const surface = node('div',undefined,'apex-focus-surface');
  const detail = node('p',undefined,'apex-focus-readout');
  detail.setAttribute('role','status');
  const trace = node('details',undefined,'apex-text apex-focus-transcript');
  const last = node('div',undefined,'apex-focus-checks');
  const picker = selectStage(stage=>draw(stage),stages[0],'Compare CodeOrbit focus paths');
  function draw(stage: Stage) {
    surface.replaceChildren();
    last.replaceChildren();
    trace.replaceChildren();
    const [containment, exit, sample] = stage.result.assertions;
    if (!containment || !exit || !sample) return;
    const enterIndex = containment.steps.findIndex(step=>step.key==='Enter');
    const run = containment.steps.slice(enterIndex);
    const caption = node('p','NATIVE KEYBOARD TRANSITIONS','apex-kicker');
    surface.append(caption);
    const keyGroups = [ { label:'Open dialog', key:'Enter', caption:'Enter' },{ label:'Reverse navigation', key:'Shift+Tab', caption:'Shift+Tab' },
      { label:'Forward navigation', key:'Tab', caption:'Tab' } ];
    const transcript = node('ol');
    let selected: HTMLButtonElement | undefined;
    for (const group of keyGroups) {
      const lane = node('div',undefined,'apex-focus-lane');
      const heading = node('div',undefined,'apex-lane-label');
      heading.append(node('strong',group.label),node('kbd',group.caption));
      lane.append(heading);
      const indexes = run.flatMap((step,i)=> step.key===group.key ? [i] : []);
      if (!indexes.length) lane.append(node('p','Unobserved. The assertion stopped when focus escaped.','apex-focus-unobserved'));
      else {
        const path = node('ol',undefined,'apex-focus-path');
        path.setAttribute('aria-label',group.label);
        for (const i of indexes) {
          const step = run[i];
          const index = enterIndex+i+1;
          const label = stage.id === 'original' ? observedOriginalControls[i] ?? labelTag(step.tag) : labelTag(step.tag);
          const condition = !step.match ? 'Focus escaped the dialog' : step.key==='Enter' ? 'Focus entered the dialog' : 'Focus stayed inside the dialog';
          const description = `Step ${index} · ${step.key} → ${label}. ${condition}.`;
          const point = node('button',undefined,'apex-focus-point');
          point.type = 'button';
          point.dataset.match=String(Boolean(step.match));
          point.append(node('span','Step ','sr-only'),node('span',String(index),'apex-focus-seq'),node('strong',label),
            node('span',!step.match?'Escaped':step.key,'apex-focus-key'),node('span','. '+condition+'.','sr-only'));
          point.addEventListener('click',()=>{
            selected?.removeAttribute('aria-current');
            selected=point;
            point.setAttribute('aria-current','step');
            detail.textContent=description;
          });
          const item = node('li');
          item.append(point);
          path.append(item);
          transcript.append(node('li',description));
        }
        lane.append(path);
      }
      surface.append(lane);
    }
    const exitStep = exit.steps.find(step=>step.key==='Escape');
    const messages = [
      { name:'Escape restoration', outcome:exit.status, reason:exit.reason,
        key:exitStep ? `${exitStep.key} → ${exitStep.match ? 'Add your first skill' : labelTag(exitStep.tag)}` : '' },
      { name:'Unrelated sample-data control', outcome:sample.status, reason:sample.reason,key:'Independent Tab check' },
    ];
    for (const item of messages) {
      const block = node('div',undefined,'apex-focus-check');
      const label = node('div');
      label.append(node('h3',item.name),node('p',item.reason),node('code',item.key));
      block.append(label,outcome(item.outcome));
      last.append(block);
      transcript.append(node('li',item.name+' · '+item.outcome+' · '+item.reason));
    }
    const pass = checksRatio(stage);
    detail.textContent=`${stage.label} · ${pass} assertions passed. ${containment.reason}`;
    trace.append(node('summary','Text version of recorded focus steps'),transcript);
  }
  root.append(title,picker.list,surface,detail,last,trace,localLink('Inspect the exact repair proof','#proof'));
  draw(stages[0]);
  return root;
}

function stateColumn(title: string, brief?: string) {
  const th = node('th',title);
  th.scope = 'col';
  if (brief) th.title = brief;
  return th;
}

export function apexVerification() {
  const root = node('section',undefined,'apex-matrix-module');
  const title = node('header',undefined,'apex-module-header');
  title.append(node('p','CODEORBIT / CHROMIUM REPLAY','apex-kicker'),node('h2','One contract. Three source versions.'),
    node('p','The original and the opener-only edit both failed containment. The approved composition passed the same three assertions.'));
  const table = node('table',undefined,'apex-matrix');
  const thead = node('thead'); const heading = node('tr');
  heading.append(stateColumn('Frozen requirement'),...stages.map(stage=>stateColumn(stage.brief,stage.label)));
  thead.append(heading);
  const tbody = node('tbody');
  for (const [index,label] of checkLabels.entries()) {
    const row=node('tr'); const name=node('th',label); name.scope='row'; row.append(name);
    for(const stage of stages) { const result=node('td'); result.append(outcome(stage.result.assertions[index].status)); row.append(result); }
    tbody.append(row);
  }
  table.append(thead,tbody);
  const meta = node('div',undefined,'apex-meta-band');
  meta.append(node('span','Pinned source '+commit.slice(0,12)),node('span','Contract '+contractDigest.slice(0,12)),
    node('span','Chromium '+stages[2].result.browserVersion));
  const actions = node('div',undefined,'work-actions');
  actions.append(orbitProofDownload(),localLink('View keyboard evidence','#journey'),localLink('Inspect artifact details','#proof'));
  root.append(title,table,meta,actions);
  return root;
}

const guardianDescriptions = ['Continue stays out of the tab order.','The native Continue button works from the keyboard.',
  'Restoring the defect breaks the requirement again.','An extra tab stop keeps Continue reachable.'];

export function apexGuardian() {
  const section = node('section',undefined,'apex-matrix-module');
  const intro = node('header',undefined,'apex-module-header');
  intro.append(node('p','CONTROLLED WORKSHOP / RELEASE VERIFICATION','apex-kicker'),node('h2','The check follows the change.'),
    node('p','One reviewed Journey Contract runs against four real controlled variants.'));
  const table = node('table',undefined,'apex-matrix apex-guardian-matrix');
  const head = node('thead'); const headings = node('tr');
  headings.append(stateColumn('Source variant'),stateColumn('Continue reachable'),stateColumn('Keyboard activation'),stateColumn('Schedule help'),stateColumn('Result'));
  head.append(headings);
  const body = node('tbody');
  const drilldown = node('details',undefined,'apex-text');
  const list=node('div',undefined,'apex-guardian-receipts');
  for (const [index,run] of workshopRuns.entries()) {
    const line=node('tr'); const label = node('th'); label.scope='row';
    label.append(node('strong',run.label),node('small',guardianDescriptions[index]));
    line.append(label);
    for (const check of run.receipt.assertions) { const result=node('td');result.append(outcome(check.status));line.append(result); }
    const total=node('td');total.append(outcome(run.receipt.status));line.append(total);body.append(line);
    const box=node('section');
    box.append(node('h3',run.label),node('code',run.receipt.appRevision));
    for (const check of run.receipt.assertions) box.append(node('p',checkName(check.kind)+' · '+check.status+' · '+check.reason));
    list.append(box);
  }
  table.append(head,body);
  const scroll = node('div',undefined,'apex-table-wrap');
  scroll.tabIndex = 0;
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label','Guardian four-state verification matrix');
  scroll.append(table);
  drilldown.append(node('summary','Read the four execution receipts'),list);
  const pack=guardianPack();
  const actions = node('div',undefined,'work-actions');
  actions.append(button('Download Guardian contract',()=>download('contract.json',JSON.stringify(pack.contract,null,2)),'primary'),
    button('Download CI step',()=>download('guardian-step.yml',pack.ci.step,'text/yaml')),
    button('Export verification evidence',()=>download('guardian-dossier.json',JSON.stringify(pack,null,2))),
    localLink('View Guardian CI',repo+'/actions/workflows/guardian.yml'));
  section.append(intro,scroll,drilldown,actions);
  return section;
}
