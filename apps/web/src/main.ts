import './styles.css';
import './workspace.css';
import { renderCapture } from './sections/capture.ts';
import { renderReport } from './sections/report.ts';
import { contractStudio, engineeringEvidence, evidenceLab, observatory } from './sections/evidence.ts';
import { caseLibrary, guardianPanel, orbitContract, recordedOrbitRuns, repairArchive, repo, verificationSummary } from './sections/cases.ts';
import { focusJourneyMap, node, outcome } from './sections/journey-map.ts';
import { localMission, readLiveSession } from './sections/live.ts';
import { walkthrough, workshopProof } from './sections/walkthrough.ts';

const app = document.querySelector<HTMLElement>('#app')!;
const zip = import.meta.env.BASE_URL + 'tablift-capture.zip';
const capability = readLiveSession();
const routes = [
  ['mission','Mission Control','◈','Review an approved project and follow the evidence from discovery to verification.'],
  ['walkthrough','Verified Walkthrough','↪','Follow a genuine model-generated repair from keyboard evidence to a portable browser test.'],
  ['capture','Browser Capture','⌖','Record keyboard movement and inspect where focus lands.'],
  ['journey','Focus Journey Map','↳','Compare browser focus before and after a source correction.'],
  ['contract','Journey Contract','▤','Review the expected keyboard behavior and the checks that enforce it.'],
  ['repair','Repair Workspace','⌘','Inspect the exact changes and how they address the observed barrier.'],
  ['verification','Verification Lab','✓','Read independent browser assertions against each source version.'],
  ['guardian','Guardian','◇','Carry the reviewed requirement into continuous regression testing.'],
  ['cases','Case Library','▧','Explore real accessibility repairs with source, provenance, and reproduction steps.'],
  ['report','Capture Reports','⇧','Open an in-browser recording or import evidence exported from Chrome.'],
  ['observatory','Agent Observatory','≋','Inspect actual runtime events and their provenance.'],
  ['install','Chrome Extension','↓','Record an authorized site with the unpacked Manifest V3 extension.'],
] as const;

app.innerHTML = `
  <a class="skip-workspace" href="#workspace">Skip to workspace</a>
  <header class="v4-header">
    <a class="v4-brand" href="#mission" aria-label="TABLIFT Mission Control">
      <span class="v4-mark" aria-hidden="true">↹</span><strong>TABLIFT</strong>
    </a>
    <div class="v4-header-end">
      <span class="environment"><span aria-hidden="true"></span>${capability ? 'Local runtime' : 'Public workspace'}</span>
      <a class="btn btn-ghost btn-sm install-top" href="${zip}" download>Get Capture <span aria-hidden="true">↓</span></a>
    </div>
  </header>
  <nav class="mobile-workspace-nav" aria-label="Mobile workspace">
    <label for="mobile-route">Workspace view</label>
    <select class="field-input" id="mobile-route"></select>
    <button class="btn btn-ghost btn-sm" id="mobile-open-route" type="button">Open view</button>
  </nav>
  <div class="v4-shell">
    <aside class="v4-sidebar">
      <nav class="v4-nav" aria-label="Engineering workspace"></nav>
      <div class="v4-aside-footer"><a href="#install">Extension setup</a><a href="${repo}">Source on GitHub ↗</a></div>
    </aside>
    <main class="v4-main" id="workspace" tabindex="-1">
      <div class="v4-title">
        <p class="work-context">${capability ? 'AUTHORIZED ENGINEERING WORKSPACE' : 'ACCESSIBILITY ENGINEERING WORKSPACE'}</p>
        <h1 tabindex="-1"></h1>
        <p class="route-description"></p>
      </div>
      <div class="v4-panels"></div>
    </main>
  </div>
`;

const main = app.querySelector<HTMLElement>('main')!;
const nav = app.querySelector<HTMLElement>('.v4-nav')!;
const pages = app.querySelector<HTMLElement>('.v4-panels')!;
const heading = app.querySelector('h1')!;
const description = app.querySelector<HTMLElement>('.route-description')!;
const mobileRoute = app.querySelector<HTMLSelectElement>('#mobile-route')!;
app.querySelector('#mobile-open-route')?.addEventListener('click',()=> { location.hash = mobileRoute.value; });
const panels = new Map<string,HTMLElement>();
const links = new Map<string,HTMLAnchorElement>();
for (const [id,label,icon] of routes) {
  const panel = node('div', undefined, 'v4-panel');
  panel.dataset.route = id;
  panel.hidden = true;
  panels.set(id, panel);
  pages.append(panel);
  const link = node('a',undefined,'v4-nav-item');
  link.href = '#' + id;
  const mark = node('span',icon,'rail-icon');
  mark.setAttribute('aria-hidden','true');
  link.append(mark,node('span',label));
  if (id !== 'install' && (id !== 'walkthrough' || !capability)) nav.append(link);
  if (id !== 'walkthrough' || !capability) {
    const option = node('option',label);
    option.value = id;
    mobileRoute.append(option);
  }
  links.set(id,link);
}

function routeLink(text: string, route: string, style = 'ghost') {
  const anchor = node('a',text,'btn btn-' + style + ' btn-sm');
  anchor.href = '#' + route;
  return anchor;
}

function publicMission() {
  const root = node('div',undefined,'mission-overview');
  const top = node('section',undefined,'featured-case');
  const intro = node('div',undefined,'feature-copy');
  intro.append(node('p','KEYBOARD ACCESSIBILITY REPAIR','work-context'),node('h2','Turn a blocked keyboard journey into a verified repair'),
    node('p','See the browser evidence, inspect the AI-proposed source change, and download the regression contract that keeps the repair working.'));
  const actions = node('div',undefined,'work-actions');
  actions.append(routeLink('Experience a verified repair','walkthrough','primary'),routeLink('Try browser capture','capture'));
  intro.append(actions);
  const status = node('div',undefined,'feature-proof');
  status.append(node('p','RECORDED WORKSHOP RUN','work-context'));
  for (const [name,result] of [['Original source',workshopProof.receipt.baseline.status],['Approved Qwen patch',workshopProof.receipt.latest.status]]) {
    const row = node('div',undefined,'proof-line');
    row.append(node('span',name),outcome(result));
    status.append(row);
  }
  status.append(node('p','Independent Chromium · same contract','work-meta'));
  top.append(intro,status);
  const lower = node('div',undefined,'mission-lower');
  const start = node('section',undefined,'work-card launch-card');
  start.append(node('h2','Start a live mission'),node('p','Run Mission Control on your machine to authorize a pinned project, see genuine agent activity, and review source changes.'));
  const guide = node('details',undefined,'patch-expander');
  const setup = node('pre','git clone ' + repo + '.git\ncd tablift-kiroween-2026\nnpm ci\nnpx playwright install chromium\nnpm run workspace','code-diff');
  guide.append(node('summary','Open local setup'),setup,node('p','Start Ollama with qwen3.5:4b for the included Workshop project. Open the private address printed by the command.','work-meta'));
  start.append(guide);
  const protectedCard = node('section',undefined,'work-card launch-card');
  protectedCard.append(node('h2','Inspect a real-world case'),node('p','Follow the independently reported CodeOrbit dialog defect, exact source revision and confirmed local correction.'),
    routeLink('Open CodeOrbit dossier','cases'));
  lower.append(start,protectedCard);
  const preview = node('section',undefined,'work-card mission-preview');
  const previewHead = node('div',undefined,'work-card-head');
  previewHead.append(node('h2','Compare the recorded focus traces'),routeLink('Open full map','journey'));
  preview.append(previewHead,focusJourneyMap(recordedOrbitRuns,'Add your first skill','modalContainsFocus'));
  root.append(top,lower,preview);
  return root;
}

function installGuide() {
  const root = node('section',undefined,'work-card');
  const download = node('a','Download TABLIFT Capture','btn btn-primary');
  download.href = zip;
  download.download = 'tablift-capture.zip';
  const guide = node('ol',undefined,'contract-checks');
  for (const step of ['Download and extract the extension ZIP.',
    'Open chrome://extensions in Chrome and enable Developer mode.',
    'Choose Load unpacked and select the extracted folder.',
    'Open TABLIFT Capture from the toolbar on an authorized page and choose Start.',
    'Use Tab or Shift+Tab. Stop and export from the local extension report.']) guide.append(node('li',step));
  root.append(node('h2','Install Capture in Chrome'),download,guide,routeLink('Import a report','report'));
  return root;
}

function put(id: string, ...content: HTMLElement[]) { panels.get(id)?.append(...content); }

if (capability) {
  put('mission',localMission(capability,panels));
  const saved = node('section',undefined,'work-card');
  saved.append(node('h2','Live event journal'),node('p','Expand each recorded browser, model, approval, or verification event in Mission Control.'), routeLink('Open local mission','mission','primary'));
  put('observatory',saved);
} else {
  put('mission',publicMission());
  put('walkthrough',walkthrough());
  const journey = node('section',undefined,'work-card');
  journey.append(node('h2','CodeOrbit · Add a skill'),node('p','Observed Chromium focus events for the original source and the verified local correction.'),
    focusJourneyMap(recordedOrbitRuns,'Add your first skill','modalContainsFocus'));
  put('journey',journey);
  put('contract',orbitContract(),contractStudio());
  put('repair',repairArchive());
  put('verification',verificationSummary(recordedOrbitRuns));
  put('guardian',guardianPanel(),evidenceLab());
  put('observatory',observatory(),engineeringEvidence());
}
put('cases',caseLibrary());
put('capture',renderCapture());
put('report',renderReport());
put('install',installGuide());

let shown = '';
function navigate(focus: boolean) {
  if (location.hash === '#workspace') { if (focus) main.focus(); return; }
  const route = location.hash.slice(1);
  const [id,title,,summary] = routes.find(entry=>entry[0]===route) ?? routes[0];
  if (id === shown) return;
  shown = id;
  mobileRoute.value = id;
  heading.textContent = title;
  description.textContent = summary;
  document.title = title + ' · TABLIFT';
  for (const [key,panel] of panels) panel.hidden = key !== id;
  for (const [key,link] of links) {
    if (key === id) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (focus) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    heading.focus({ preventScroll:true });
  }
}
window.addEventListener('hashchange',()=>navigate(true));
navigate(false);
