import './styles.css';
import './workspace.css';
import './apex.css';
import { renderCapture } from './sections/capture.ts';
import { renderReport } from './sections/report.ts';
import { contractStudio, engineeringEvidence, evidenceLab, observatory } from './sections/evidence.ts';
import { caseLibrary, orbitContract, repo } from './sections/cases.ts';
import { engineeringCanvas, repairCanvas } from './sections/apex-canvas.ts';
import { apexFocusJourney, apexGuardian, apexVerification } from './sections/apex-views.ts';
import { apexRepairStudio, apexProofInspector } from './sections/apex-repair.ts';
import { node } from './sections/journey-map.ts';
import { localMission, readLiveSession } from './sections/live.ts';
import { walkthrough } from './sections/walkthrough.ts';

const app = document.querySelector<HTMLElement>('#app')!;
const zip = import.meta.env.BASE_URL + 'tablift-capture.zip';
const capability = readLiveSession();
const routes = [
  ['mission','Mission Control','Overview','◈','Review an approved project and follow the evidence from discovery to verification.'],
  ['walkthrough','Verified Walkthrough','Verified walkthrough','↪','Follow the recorded CodeOrbit repair from keyboard behavior to a portable browser test.'],
  ['engineering','Repair Intelligence Canvas','Repair canvas','⌘','Inspect the causal path from a pinned defect to an independently verified repair.'],
  ['capture','Browser Capture','Browser Capture','⌖','Record keyboard movement and inspect where focus lands.'],
  ['journey','Focus Journey Map','Focus journey','↳','Compare browser focus across the original, partial, and composed repair.'],
  ['contract','Journey Contract','Journey Contracts','▤','Review the expected keyboard behavior and the checks that enforce it.'],
  ['repair','Repair Studio','Repair Studio','⌑','Inspect the original source, both model contributions, and the approved patch.'],
  ['verification','Verification Lab','Verification','✓','Compare independent browser assertions against each source version.'],
  ['proof','Proof-Carrying Repair','Proof inspector','◇','Inspect the identities, approval, and Chromium receipts behind the verified artifact.'],
  ['guardian','Guardian','Guardian','◫','Carry the reviewed requirement into continuous regression testing.'],
  ['cases','Case Library','Case library','▧','Explore real accessibility repairs with source, provenance, and reproduction steps.'],
  ['report','Capture Reports','Capture reports','⇧','Open an in-browser recording or import evidence exported from Chrome.'],
  ['observatory','Agent Observatory','Missions','≋','Inspect actual runtime events and their provenance.'],
  ['install','Chrome Extension','Extension','↓','Record an authorized site with the unpacked Manifest V3 extension.'],
] as const;

app.innerHTML = `
  <a class="skip-workspace" href="#workspace">Skip to workspace</a>
  <header class="v4-header">
    <a class="v4-brand" href="#mission" aria-label="TABLIFT Mission Control">
      <img class="v4-mark" src="${import.meta.env.BASE_URL}favicon.svg" alt="" width="32" height="32"><strong>TABLIFT</strong>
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
for (const [id,label,navLabel,icon] of routes) {
  const panel = node('div', undefined, 'v4-panel');
  panel.dataset.route = id;
  panel.hidden = true;
  panels.set(id, panel);
  pages.append(panel);
  const link = node('a',undefined,'v4-nav-item');
  link.href = '#' + id;
  const mark = node('span',icon,'rail-icon');
  mark.setAttribute('aria-hidden','true');
  link.append(mark,node('span',navLabel));
  if (navLabel !== label) link.setAttribute('aria-label',navLabel + ' · ' + label);
  if (id !== 'install' && (!capability || !['walkthrough','engineering','proof'].includes(id))) nav.append(link);
  if (!capability || !['walkthrough','engineering','proof'].includes(id)) {
    const option = node('option',navLabel);
    option.value = id;
    mobileRoute.append(option);
  }
  links.set(id,link);
}

const navGroup = (title: string, ids: string[]) => {
  const group = node('div');
  group.setAttribute('role','group');
  group.setAttribute('aria-label',title);
  group.append(node('p',title,'apex-nav-group'));
  for (const id of ids) {
    const link = links.get(id);
    if (link?.parentElement === nav) group.append(link);
  }
  nav.append(group);
};
navGroup('Workspace',['mission','observatory','capture','report']);
navGroup('Repair workflow',['journey','contract','repair','verification','guardian']);
if (!capability) navGroup('Evidence',['walkthrough','engineering','proof','cases']);
else navGroup('Evidence',['cases']);

function routeLink(text: string, route: string, style = 'ghost') {
  const anchor = node('a',text,'btn btn-' + style + ' btn-sm');
  anchor.href = '#' + route;
  return anchor;
}

function publicMission() {
  const root = node('div',undefined,'apex-home');
  const intro = node('section',undefined,'apex-intro');
  const actions = node('div',undefined,'work-actions');
  actions.append(routeLink('Experience a verified repair','walkthrough','primary'),routeLink('Explore the engineering','engineering'));
  intro.append(node('p','TABLIFT combines scoped AI edits with independent browser verification. Inspect the CodeOrbit repair, from its original keyboard failure to the frozen test that proves the fix.'),actions);
  const followup = node('div',undefined,'apex-home-note');
  const start = node('article');
  start.append(node('h2','Start a live mission'),node('p','Run Mission Control locally to authorize a pinned project, observe agent operations, and review source changes.'));
  const guide = node('details',undefined,'patch-expander');
  const setup = node('pre','git clone ' + repo + '.git\ncd tablift-kiroween-2026\nnpm ci\nnpx playwright install chromium\nnpm run workspace','code-diff');
  guide.append(node('summary','Open local setup'),setup,node('p','Start Ollama with qwen3.5:4b for the included Workshop project. Open the private address printed by the command.','work-meta'));
  start.append(guide);
  const capture = node('article');
  capture.append(node('h2','Try the keyboard barrier yourself'),node('p','Use native Tab on the live Workshop. The example runs inside this browser.'),routeLink('Open Browser Capture','capture'));
  followup.append(start,capture);
  root.append(intro,repairCanvas('overview-canvas'),followup);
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
  put('engineering',engineeringCanvas());
  put('journey',apexFocusJourney());
  put('contract',orbitContract(),contractStudio());
  put('repair',apexRepairStudio());
  put('verification',apexVerification());
  put('proof',apexProofInspector());
  put('guardian',apexGuardian(),evidenceLab());
  put('observatory',observatory(),engineeringEvidence());
}
put('cases',caseLibrary());
put('capture',renderCapture());
put('report',renderReport());
put('install',installGuide());

let shown = '';
function navigate(focus: boolean) {
  if (location.hash === '#workspace') { if (focus) main.focus(); return; }
  const [route,view] = location.hash.slice(1).split('/');
  const [id,title,,,summary] = routes.find(entry=>entry[0]===route &&
    (!capability || !['walkthrough','engineering','proof'].includes(route))) ?? routes[0];
  if (id==='repair' && !capability) panels.get(id)?.querySelector<HTMLElement>('[data-apex-diff]')?.dispatchEvent(new CustomEvent('select-patch',{detail:view}));
  if (id === shown) return;
  shown = id;
  mobileRoute.value = id;
  const isOverview = id==='mission' && !capability;
  main.dataset.apexView = isOverview ? 'overview' : id;
  heading.textContent = isOverview ? 'Real barriers. Verified repairs.' : title;
  description.textContent = isOverview ? '' : summary;
  description.hidden = isOverview;
  const kicker = main.querySelector<HTMLElement>('.work-context')!;
  kicker.textContent = isOverview ? 'THE AGENTIC ACCESSIBILITY ENGINEER' : capability ? 'AUTHORIZED ENGINEERING WORKSPACE' : 'TABLIFT WORKSPACE';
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
