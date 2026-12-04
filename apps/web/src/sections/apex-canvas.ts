import { adversaryEvidence, orbitProofDownload } from './cases.ts';
import { assertionList, checksRatio, commit, composition, contractDigest, dossier, localLink,
  patchApproval, selectStage, sourceFile, stages, type Stage } from './apex-evidence.ts';
import { node, outcome } from './journey-map.ts';

const casePath = 'https://github.com/sandrexa1111/tablift-kiroween-2026/tree/main/docs/cases/codeorbit';
const keyboardSource = dossier.receipt.events.find(event=>event.seq === composition.keyboard.sourceValidationEvent)?.detail.stageEdits?.[0]?.source;
const sourceRead = dossier.receipt.events.find(event=>event.kind === 'TOOL_REQUEST' && event.detail.tool === 'read_source');
const critic = dossier.receipt.critic;
const proofFile = dossier.patch.changes[0]?.path ?? sourceFile;
const provenance = {
  original: { title:'Pinned source', meta:commit.slice(0,12), state:'neutral' },
  defect: { title:'Focus escapes', meta:'Observed barrier', state:'fail' },
  opener: { title:'Opener edit', meta:'Qwen mission A', state:'partial' },
  keyboard: { title:'Tab boundary edit', meta:'Qwen mission B', state:'neutral' },
  composition: { title:'Compose edits', meta:'Exact source anchors', state:'neutral' },
  approval: { title:'Approve exact diff', meta:'Operator approval', state:'neutral' },
  verification: { title:'Run frozen contract', meta:'Chromium replay', state:'neutral' },
  verified: { title:'Verified repair', meta:checksRatio(stages[2]) + ' assertions', state:'pass' },
} as const;
type Point = keyof typeof provenance;
const stageForPoint: Partial<Record<Point,Stage>> = { original:stages[0],defect:stages[0],opener:stages[1],verified:stages[2] };
const entryForStage: Record<Stage['id'],Point> = { original:'defect',partial:'opener',composed:'verified' };
const flow = [
  'The pinned Git source produced the observed keyboard failure.',
  'Two recorded Qwen missions produced separate changes for Escape restoration and Tab boundaries.',
  'A byte-for-byte replay reconstructs the composition from exact preimages. The operator approved the exact patch.',
  'Chromium reran the frozen requirement. The composed candidate passed all three reviewed assertions.',
];

function metadata(pairs: [string, string][]) {
  const list = node('dl',undefined,'apex-meta');
  for (const [label,value] of pairs) list.append(node('dt',label),node('dd',value));
  return list;
}

function textDisclosure(title: string, contents: string) {
  const details = node('details',undefined,'apex-text');
  const preview = node('pre',contents,'code-diff');
  preview.tabIndex = 0;
  details.append(node('summary',title),preview);
  return details;
}

function evidence(point: Point, stage: Stage) {
  const copy = document.createDocumentFragment();
  const add = (text: string, ...content: HTMLElement[])=> copy.append(node('p',text),...content);
  switch (point) {
    case 'original':
      add('The upstream checkout provides the exact source preimage. This revision remains the baseline for all three runs.',
        metadata([['Git revision',commit],['Reviewed file',proofFile],['Browser run',stages[0].result.browserVersion]]),
        localLink('Open pinned source in Repair Studio','#repair/original'));
      break;
    case 'defect':
      add('Native Shift+Tab reached a control behind the open “Add a skill” dialog. The separate Escape check missed the opener.',
        assertionList(stages[0]),localLink('Inspect observed focus','#journey'));
      break;
    case 'opener':
      add('The earlier model edit restored the actual opener. Chromium still observed focus escape while the dialog was open.',
        assertionList(stages[1]),metadata([['Model',composition.partial.model],['Approved partial patch',composition.partial.restoredEarlierApproval]]),
        localLink('Open the earlier patch','#repair/partial'));
      break;
    case 'keyboard':
      add('The later edit wraps focus at the first and last controls while preserving native Tab between them.',
        metadata([['Model',composition.keyboard.model],['Source operation',sourceRead ? `read_source · lines ${sourceRead.detail.startLine}–${sourceRead.detail.endLine}` : 'Scoped source read'],
          ['Validation event',String(composition.keyboard.sourceValidationEvent)],['Function',composition.keyboard.symbol]]));
      if (keyboardSource) copy.append(textDisclosure('Inspect exact model edit',keyboardSource));
      copy.append(localLink('Open the source editor','#repair/keyboard'));
      break;
    case 'composition':
      add('The controller combined compatible changes. A separate replay reconstructed the approved patch byte for byte from the recorded edits.',
        metadata([['Composition event',String(composition.composed.compositionEvent)],['Source anchors',sourceFile],['Patch identity',composition.composed.exactApprovedPatch]]),
        localLink('Inspect source composition','#repair'));
      break;
    case 'approval':
      add('A critic reviewed the combined diff. An operator approved its exact hash before the controller applied it to an isolated checkout.',
        metadata([['Approval time',patchApproval?.at ?? 'Unavailable'],['Approved patch',patchApproval?.approvedHash ?? 'Unavailable'],['Frozen contract',contractDigest]]));
      if (critic?.concerns.length) copy.append(textDisclosure('Read recorded critic concerns',critic.concerns.join('\n\n')));
      break;
    case 'verification':
      add('The original, opener-only edit and composed repair ran against the same frozen Journey Contract. One dialog and browser version were tested.',
        assertionList(stage),localLink('Compare all runs','#verification'));
      break;
    case 'verified':
      add('The composed edit contained native focus in both directions, restored the opener on Escape, and kept the sample-data control reachable.',
        assertionList(stages[2]),orbitProofDownload());
      break;
  }
  return copy;
}

const svgNS = 'http://www.w3.org/2000/svg';
type Side = 'top'|'right'|'bottom'|'left';
const connections: [Point, Point, Side, Side, Side?, Side?][] = [
  ['original','defect','right','left'], ['defect','opener','right','left','bottom','top'],
  ['defect','keyboard','right','left','bottom','top'], ['opener','composition','right','left','bottom','top'],
  ['keyboard','composition','right','left','bottom','top'], ['composition','approval','bottom','top','right','left'],
  ['approval','verification','left','right','bottom','top'], ['verification','verified','left','right'],
];

function drawEdges(id: string, graph: HTMLElement, points: Map<Point,HTMLButtonElement>) {
  const svg = document.createElementNS(svgNS,'svg');
  svg.setAttribute('aria-hidden','true');
  const defs = document.createElementNS(svgNS,'defs');
  const arrow = document.createElementNS(svgNS,'marker');
  arrow.id = id + '-edge';
  for (const [key,value] of Object.entries({ viewBox:'0 0 9 9', refX:'8', refY:'4.5', markerWidth:'6', markerHeight:'6', orient:'auto' })) arrow.setAttribute(key,value);
  const tip = document.createElementNS(svgNS,'path');
  tip.setAttribute('d','M1 1L8 4.5L1 8');
  tip.setAttribute('class','apex-edge-tip');
  arrow.append(tip);
  defs.append(arrow);
  svg.append(defs);
  const paths = connections.map(()=>{
    const link = document.createElementNS(svgNS,'path');
    link.setAttribute('class','apex-edge');
    link.setAttribute('marker-end',`url(#${arrow.id})`);
    svg.append(link);
    return link;
  });
  graph.prepend(svg);
  const layout = () => {
    const box = graph.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const mobile = matchMedia('(max-width: 540px)').matches;
    svg.setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);
    const anchor=(point: Point,side: Side)=>{
      const rect=points.get(point)!.getBoundingClientRect();
      return { x:(side==='left'?rect.left:side==='right'?rect.right:rect.left+rect.width/2)-box.left,
        y:(side==='top'?rect.top:side==='bottom'?rect.bottom:rect.top+rect.height/2)-box.top };
    };
    for (const [index,[from,to,depart,arrive,mobileDepart,mobileArrive]] of connections.entries()) {
      const side = mobile && mobileDepart ? mobileDepart : depart;
      const a=anchor(from,side), b=anchor(to,mobile && mobileArrive ? mobileArrive : arrive);
      const horizontal = side==='right'||side==='left';
      const middle = horizontal ? (a.x+b.x)/2 : (a.y+b.y)/2;
      paths[index].setAttribute('d',horizontal ? `M${a.x} ${a.y} H${middle} V${b.y} H${b.x}` : `M${a.x} ${a.y} V${middle} H${b.x} V${b.y}`);
    }
  };
  new ResizeObserver(layout).observe(graph);
  return (selected: Point)=>{
    const parents = new Set<Point>([selected]);
    for (const [from,to] of [...connections].reverse()) if (parents.has(to)) parents.add(from);
    for (const [index,[from,to]] of connections.entries()) {
      paths[index].classList.toggle('apex-edge-active',parents.has(from)&&parents.has(to));
    }
  };
}

export function repairCanvas(id: string, extended = false) {
  const section = node('section',undefined,'apex-canvas');
  section.setAttribute('aria-labelledby',id+'-heading');
  const header = node('div',undefined,'apex-canvas-header');
  const title = node('h2','Repair Intelligence Canvas');
  title.id = id+'-heading';
  const titleBlock = node('div');
  titleBlock.append(node('p','CODEORBIT / ADD A SKILL','apex-kicker'),title);
  const stamp = node('div',undefined,'apex-recorded');
  stamp.append(node('span',undefined,'apex-record-dot'),node('span','Recorded Chromium evidence'));
  header.append(titleBlock,stamp);
  const frame = node('div',undefined,'apex-canvas-frame');
  const board = node('div',undefined,'apex-graph-board');
  const graph = node('div',undefined,'apex-graph');
  graph.setAttribute('role','group');
  graph.setAttribute('aria-label','Recorded repair steps');
  const readout = node('div',undefined,'apex-graph-readout');
  readout.setAttribute('role','status');
  const inspector = node('div',undefined,'apex-canvas-inspector');
  inspector.id = id + '-evidence';
  const inspectorHeading = node('h3',undefined,'apex-inspector-heading');
  inspectorHeading.id = id + '-inspector';
  inspectorHeading.tabIndex = -1;
  inspector.setAttribute('aria-labelledby',inspectorHeading.id);
  const summary = node('div',undefined,'apex-inspector-bar');
  const body = node('div',undefined,'apex-inspector-body');
  const jump = node('button','Read selected evidence','apex-mobile-inspect');
  jump.type = 'button';
  jump.setAttribute('aria-controls',inspector.id);
  jump.addEventListener('click',()=>inspectorHeading.focus());
  const points = new Map<Point,HTMLButtonElement>();
  let selected = 'defect' as Point;
  let activeStage = stages[0] as Stage;
  const stageSelector = selectStage(stage=>{
    activeStage = stage;
    render(entryForStage[stage.id]);
  });
  function render(point: Point) {
    selected = point;
    activeStage = stageForPoint[point] ?? activeStage;
    const item = provenance[point];
    stageSelector.sync(activeStage);
    for (const [name,control] of points) control.setAttribute('aria-pressed',String(name===selected));
    highlightPath(selected);
    inspectorHeading.textContent = item.title;
    summary.replaceChildren(node('span','SELECTED EVIDENCE','apex-kicker'),inspectorHeading);
    if (item.state !== 'neutral') summary.append(outcome(item.state==='fail'?'FAIL':item.state==='pass'?'PASS':'PARTIAL'));
    body.replaceChildren(evidence(point,activeStage));
    readout.textContent = `${item.title} selected. ${checksRatio(activeStage)} ${activeStage.brief.toLowerCase()} assertions passed.`;
  }
  for (const point of Object.keys(provenance) as Point[]) {
    const item = provenance[point];
    const control = node('button',undefined,'apex-graph-node');
    control.type = 'button';
    control.dataset.point = point;
    control.dataset.state = item.state;
    control.setAttribute('aria-controls',inspector.id);
    const text = node('span',undefined,'apex-node-copy');
    text.append(node('strong',item.title),node('small',item.meta));
    control.append(node('i',undefined,'apex-node-dot'),text);
    control.addEventListener('click',()=>render(point));
    points.set(point,control);
    graph.append(control);
  }
  const highlightPath = drawEdges(id,graph,points);
  const textGraph = node('details',undefined,'apex-linear');
  const steps = node('ol');
  for (const step of flow) steps.append(node('li',step));
  textGraph.append(node('summary','Text version of the repair flow'),steps);
  board.append(graph,jump,textGraph,readout);
  inspector.append(summary,body);
  frame.append(board,inspector);
  section.append(header,stageSelector.list,frame);
  if (extended) {
    const footer = node('div',undefined,'apex-canvas-footer');
    footer.append(localLink('Read the case and reproduction',casePath),localLink('Open the frozen contract','#contract'),
      localLink('Inspect repair proof','#proof'));
    section.append(footer);
  }
  render('defect');
  return section;
}

export function engineeringCanvas() {
  const root = node('div',undefined,'apex-engineering');
  const evidenceSection = node('section',undefined,'work-card apex-evidence-card');
  evidenceSection.append(node('h2','Rejected proposals'),node('p','Recorded failures and intentional checks on copied artifacts.'),adversaryEvidence());
  root.append(repairCanvas('engineering-canvas',true),evidenceSection);
  return root;
}
