import { guardianPack, verificationSummary } from './cases.ts';
import { button, checkName, download, focusJourneyMap, node, outcome, type BrowserReceipt } from './journey-map.ts';

type ScopeView = {
  objective: string; revision: string; route: string; source: string[];
  provider: { kind: string; model: string; ollamaReasoning?: boolean }; localActivation: boolean;
  budgets: Record<string, number>; target: { kind: string; value: string };
  checks: { kind: string }[]; evidence: { id: string; observation: string }[];
};
type Project = { id: string; label: string; scopeHash: string; scope: ScopeView };
type Contract = { expected: string; target: { value: string }; checks: { kind: string }[];
  evidenceIds?: string[]; limitations?: string[] };
type Receipt = {
  phase: string; missionId: string; contractHash: string | null;
  budget: Record<string, number>; limits: Record<string, number>; baseline?: BrowserReceipt; latest?: BrowserReceipt;
  models: { model: string; durationMs: number; inputTokens?: number; outputTokens?: number }[];
  events: { seq: number; timestamp: string; role: string; kind: string; detail: Record<string, unknown> }[];
  critic?: { verdict: string; concerns: string[] };
};
type Patch = { hash: string; baseRevision: string; contractHash: string; changes: { path: string; fromLine: number; removed: string[]; added: string[] }[] };
type Mission = {
  busy: boolean; error?: string; receipt?: Receipt; draft?: Contract; draftHash?: string; frozen?: Contract;
  proposal?: { rationale: string; evidenceIds: string[] }; patch?: Patch; evidence?: ScopeView['evidence'];
};

const readable: Record<string, string> = {
  SCOPE_APPROVED: 'Scope authorized', INVESTIGATING: 'Investigation underway', CONTRACT_DRAFT: 'Journey Contract ready for review',
  BASELINE_RUNNING: 'Original source verification underway', BASELINE_FAILED: 'Original barrier reproduced',
  REPAIR_RUNNING: 'Repair investigation underway', PATCH_REVIEW: 'Source proposal ready for review',
  PATCH_APPLYING: 'Applying exact patch in isolated checkout', VERIFYING: 'Independent verification underway',
  VERIFIED: 'Repair verified', REPAIR_FAILED: 'Candidate requires follow-up', REVIEW_REQUIRED: 'Operator review required',
  BLOCKED: 'Mission blocked', CANCELLED: 'Mission cancelled', BROWSER_TEST: 'Browser test executed',
  MODEL_REQUEST: 'Model request sent', MODEL_RESPONSE: 'Model response recorded', MODEL_ERROR: 'Provider error',
  TOOL_REQUEST: 'Tool called', TOOL_RESULT: 'Tool completed', TOOL_DENIED: 'Tool request rejected',
  BROWSER_OBSERVATION: 'Browser observation', FINDING: 'Evidence-backed hypothesis',
  REPAIR_PLAN: 'Source repair plan recorded', SOURCE_VALIDATED: 'Source fragment passed static checks',
  SOURCE_VALIDATION_FAILED: 'Source fragment failed static checks', SOURCE_UNCHANGED: 'Source function preserved',
  PATCH_PROPOSED: 'Source candidate proposed', PATCH_REJECTED: 'Candidate declined', APPROVAL: 'Operator approved exact revision',
  CONTRACT_DRAFT_REVIEWED: 'Expected behavior revised',
};
const activePhases = new Set(['INVESTIGATING','BASELINE_RUNNING','REPAIR_RUNNING','PATCH_APPLYING','VERIFYING']);
const label = (key: string) => readable[key] ?? key.toLowerCase().replaceAll('_', ' ');

export function readLiveSession() {
  if (location.hostname !== '127.0.0.1') return undefined;
  const capability = /^#live=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];
  if (capability) {
    history.replaceState(null, '', location.pathname + '#mission');
    sessionStorage.setItem('tablift-workspace', capability);
  }
  return capability ?? sessionStorage.getItem('tablift-workspace') ?? undefined;
}

export function localMission(token: string, panels: Map<string, HTMLElement>) {
  const root = node('div', undefined, 'live-workspace');
  const banner = node('p', 'Connecting to the authorized workspace…', 'work-notice');
  banner.setAttribute('role', 'status');
  const selection = node('div', undefined, 'work-card project-select');
  const projectControl = node('label', 'Authorized project');
  const select = node('select', undefined, 'field-input');
  projectControl.append(select);
  selection.append(projectControl);
  selection.hidden = true;
  const work = node('div', undefined, 'live-current');
  const log = node('section', undefined, 'work-card event-card');
  log.append(node('h2','Observatory'), node('p','Model calls and tool operations appear after they are recorded.'));
  const events = node('ol', undefined, 'mission-events');
  log.append(events);
  const layout = node('div', undefined, 'live-grid');
  layout.append(work, log);
  root.append(banner, selection, layout);
  let projects: Project[] = [];
  let active: Project | undefined;
  let latest: Mission | undefined;
  let version = '';
  let phaseSignature = '';
  let fetching = false;
  let sending = false;
  let timer: ReturnType<typeof setTimeout>;
  const stages = new Map<string, HTMLElement>();
  for (const id of ['journey','contract','repair','verification','guardian']) {
    const target = panels.get(id);
    const stage = node('div');
    target?.append(stage);
    stages.set(id,stage);
  }

  async function request<T>(route: string, action?: Record<string, unknown>) {
    const headers: Record<string, string> = { Authorization: 'Bearer ' + token };
    if (action) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/' + route, {
      method: action ? 'POST' : 'GET', credentials: 'omit', redirect: 'error', cache: 'no-store', headers,
      ...(action ? { body: JSON.stringify(action) } : {}),
    });
    const data = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(data.error ?? 'The local workspace could not complete this request.');
    return data;
  }

  async function act(kind: string, payload: Record<string, unknown> = {}) {
    if (!active || sending) return;
    sending = true;
    try {
      await request('actions?project=' + encodeURIComponent(active.id), { kind, ...payload });
      await poll();
    } catch (error) {
      banner.textContent = error instanceof Error ? error.message : 'The local action failed.';
    } finally { sending = false; }
  }

  function control(label: string, kind: string, payload: Record<string, unknown> = {}, style = 'primary') {
    return button(label, () => { void act(kind, payload); }, style);
  }

  function scopeCard(project: Project, showButton: boolean) {
    const box = node('details', undefined, 'work-card scope-card');
    box.open = showButton;
    box.append(node('summary','Investigation permissions'));
    const { scope } = project;
    const details = node('dl',undefined,'case-facts');
    const operations = 'Inspect semantics and focus. Press Tab or Shift+Tab. ' +
      (scope.localActivation ? 'Approved local keyboard activation is permitted.' : 'Activation is disabled.');
    for (const [k,v] of [['Objective',scope.objective], ['Revision',scope.revision], ['Static route',scope.route],
      ['Browser operations',operations], ['Target',scope.target.kind + ' · ' + scope.target.value],
      ['Source allowlist',scope.source.join(', ')], ['Model',scope.provider.kind + ' · ' + scope.provider.model +
        (scope.provider.ollamaReasoning ? ' · reasoning enabled for repair' : '')],
      ['Checks',scope.checks.map(check=>checkName(check.kind)).join(', ')],
      ['Model and tool budget',scope.budgets.modelCalls + ' model calls · ' + scope.budgets.toolCalls + ' tool calls · ' + scope.budgets.attempts + ' repair attempts'],
      ['Time and tokens',Math.round(scope.budgets.activeMs/1000) + ' active seconds · ' + scope.budgets.inputTokens + ' input · ' + scope.budgets.outputTokens + ' output'],
      ['Scope hash',project.scopeHash]]) details.append(node('dt',k),node('dd',v));
    box.append(details);
    for (const entry of scope.evidence) box.append(node('p',entry.id + ' — ' + entry.observation,'work-meta'));
    box.append(node('p','The named provider receives approved evidence and bounded excerpts from the allowlist. Contract and patch approval are separate.','work-meta'));
    if (showButton) box.append(control('Authorize this scope','init',{ project: project.id, hash: project.scopeHash }));
    return box;
  }

  function contractCard(mission: Mission, interactive: boolean) {
    const box = node('section', undefined, 'work-card');
    const { draft, frozen, draftHash, receipt } = mission;
    const value = frozen ?? draft;
    box.append(node('h2',frozen ? 'Frozen Journey Contract' : 'Review Journey Contract'));
    if (!value) {
      box.append(node('p','A draft appears here after the browser investigation is recorded.'));
      return box;
    }
    const checks = node('ul',undefined,'contract-checks');
    for (const check of value.checks) checks.append(node('li',checkName(check.kind)));
    box.append(node('p',value.expected), checks, node('p','Target · ' + value.target.value,'work-meta'));
    if (value.evidenceIds?.length) box.append(node('p','Evidence · ' + value.evidenceIds.join(', '),'work-meta'));
    for (const limit of value.limitations ?? []) box.append(node('p',limit,'work-meta'));
    if (interactive && !frozen && draftHash) {
      const field = node('label','Intended accessible behavior','edit-field');
      const input = node('textarea',undefined,'field-input');
      input.value = value.expected;
      input.maxLength = 500;
      input.rows = 3;
      field.append(input);
      const actions = node('div',undefined,'work-actions');
      const approve = control('Approve contract and run baseline','approve-contract',{ hash:draftHash });
      const revise = button('Save revised behavior',()=>{ void act('review-contract',{ hash:draftHash, expected:input.value }); });
      revise.disabled = true;
      input.addEventListener('input',()=>{
        const changed = input.value.trim() !== value.expected;
        approve.disabled = changed;
        revise.disabled = !changed || !input.value.trim();
      });
      actions.append(approve,revise);
      box.append(field,actions);
    }
    if (receipt?.contractHash) box.append(node('code',receipt.contractHash,'digest'));
    return box;
  }

  function patchCard(mission: Mission, interactive: boolean) {
    const box = node('section',undefined,'work-card');
    const { patch, proposal, receipt } = mission;
    box.append(node('h2','Exact source proposal'));
    if (!patch) {
      box.append(node('p','Source review appears after a failing baseline and a validated runtime proposal.'));
      return box;
    }
    if (proposal) box.append(node('p',proposal.rationale),node('p','Evidence · ' + proposal.evidenceIds.join(', '),'work-meta'));
    if (receipt?.critic) {
      const review = node('div',undefined,'critic-card');
      review.append(node('h3','Independent critic · ' + receipt.critic.verdict));
      const concerns = node('ul',undefined,'contract-checks');
      for (const concern of receipt.critic.concerns) concerns.append(node('li',concern));
      if (concerns.childElementCount) review.append(concerns);
      box.append(review);
    }
    for (const change of patch.changes) {
      box.append(node('h3',change.path + ' · line ' + change.fromLine));
      const diff = node('pre', [
        ...change.removed.map(line => '- ' + line),
        ...change.added.map(line => '+ ' + line),
      ].join('\n'),'code-diff');
      diff.tabIndex = 0;
      box.append(diff);
    }
    box.append(node('p','Pinned revision · ' + patch.baseRevision,'work-meta'), node('p','Contract · ' + patch.contractHash,'work-meta'), node('code',patch.hash,'digest'));
    if (interactive) {
      const review = node('label','I reviewed this exact diff and authorize its application to an isolated local checkout.','confirmation');
      const confirm = node('input');
      confirm.type = 'checkbox';
      review.prepend(confirm);
      const approve = control('Apply and verify approved patch','approve-patch',{ hash:patch.hash });
      approve.disabled = true;
      confirm.addEventListener('change',()=> { approve.disabled = !confirm.checked; });
      const decline = node('details',undefined,'patch-expander');
      const why = node('label','Reason for declining','edit-field');
      const reason = node('textarea',undefined,'field-input');
      reason.maxLength = 500;
      why.append(reason);
      decline.append(node('summary','Decline patch'),why,button('Save review and decline',()=>{
        if (reason.value.trim()) void act('reject-patch',{ hash:patch.hash, reason:reason.value });
        else reason.focus();
      }));
      box.append(review,approve,decline);
    }
    return box;
  }

  function findingCard(mission: Mission) {
    const finding = mission.receipt?.events.find(event => event.kind === 'FINDING');
    if (!finding || typeof finding.detail.hypothesis !== 'string') return undefined;
    const box = node('details',undefined,'work-card patch-expander');
    box.append(node('summary','Investigation evidence'),node('p',finding.detail.hypothesis));
    if (typeof finding.detail.limitation === 'string') box.append(node('p',finding.detail.limitation,'work-meta'));
    for (const entry of mission.evidence ?? []) box.append(node('p',entry.id + ' · ' + entry.observation,'work-meta'));
    return box;
  }

  function current(mission: Mission) {
    if (!active) return;
    const { receipt, busy } = mission;
    const phase = receipt?.phase;
    const box = node('section',undefined,'work-card');
    box.append(node('h2',phase ? label(phase) : 'Authorize a project'));
    box.append(node('p',active.scope.objective));
    if (busy) box.append(control('Cancel active operation','cancel',{},'ghost'));
    else if (phase && activePhases.has(phase)) box.append(control('Recover interrupted mission','recover'));
    else if (phase === 'SCOPE_APPROVED') box.append(control('Launch AI investigation','investigate'));
    else if (phase === 'BASELINE_FAILED' || phase === 'REPAIR_FAILED') {
      if (receipt && receipt.budget.attempts < receipt.limits.attempts) box.append(control('Request runtime repair','repair'));
      else box.append(node('p','The approved repair budget is exhausted. The dossier preserves the attempt evidence.'));
    }
    const items: HTMLElement[] = [box, scopeCard(active,!receipt)];
    if (phase === 'CONTRACT_DRAFT') items.push(contractCard(mission,!busy));
    if (phase === 'PATCH_REVIEW') items.push(patchCard(mission,!busy));
    const finding = findingCard(mission);
    if (finding) items.push(finding);
    if (receipt) {
      box.append(button('Export repair dossier',()=>download('tablift-mission-' + receipt.missionId + '.json',JSON.stringify({
        receipt, contract:mission.frozen ?? mission.draft, patch: mission.patch, proposal:mission.proposal, evidence:mission.evidence,
      },null,2))));
    }
    if (receipt?.phase === 'VERIFIED') {
      box.append(button('Download proof-carrying repair',()=>{
        if (!active) return;
        void request('proof?project=' + encodeURIComponent(active.id)).then(dossier=>{
          download('tablift-repair-proof.json',JSON.stringify(dossier,null,2));
        }).catch(error=>{ banner.textContent = error instanceof Error ? error.message : 'Proof export failed.'; });
      }));
      box.append(node('p','The proof export includes the exact before and after source for each changed file. Review it before sharing.','work-meta'));
    }
    if (receipt?.latest) box.append(outcome(receipt.latest.status));
    work.replaceChildren(...items);
  }

  function render(mission: Mission) {
    latest = mission;
    const receipt = mission.receipt;
    if (mission.error) banner.textContent = mission.error;
    else if (mission.busy) banner.textContent = receipt ? label(receipt.phase) + ' · work is running locally.' : 'Waiting for the local operation.';
    else banner.textContent = receipt ? label(receipt.phase) + ' · changes are recorded locally.' : 'Connected to the local runtime.';
    const signature = JSON.stringify([active?.id, receipt?.phase, mission.busy, mission.draftHash, mission.patch?.hash,
      receipt?.latest?.status, receipt?.events.some(event => event.kind === 'FINDING')]);
    if (signature !== phaseSignature) {
      const focused = document.activeElement;
      const restore = focused instanceof HTMLElement && work.contains(focused);
      phaseSignature = signature;
      current(mission);
      if (restore) {
        const heading = work.querySelector('h2');
        heading?.setAttribute('tabindex','-1');
        heading?.focus({ preventScroll:true });
      }
      const runs = [];
      if (receipt?.baseline) runs.push({ label:'Original source', receipt:receipt.baseline });
      if (receipt?.latest) runs.push({ label:'Candidate source', receipt:receipt.latest });
      stages.get('journey')?.replaceChildren(focusJourneyMap(runs,mission.frozen?.target.value ?? 'Reviewed target'));
      stages.get('contract')?.replaceChildren(contractCard(mission,false));
      stages.get('repair')?.replaceChildren(patchCard(mission,false));
      stages.get('verification')?.replaceChildren(runs.length ? verificationSummary(runs) : node('p','Run an approved contract to record browser results.'));
      const guard = node('section',undefined,'work-card');
      guard.append(node('h2','Export local regression protection'));
      const frozen = mission.frozen;
      if (frozen && runs.length) {
        const bundle = guardianPack(frozen,runs.map(run=>run.receipt));
        guard.append(button('Download approved contract',()=>download('contract.json',JSON.stringify(frozen,null,2)),'primary'),
          button('Download CI template',()=>download('guardian-step.yml',bundle.ci.step,'text/yaml')),
          button('Export regression dossier',()=>download('guardian-dossier.json',JSON.stringify(bundle,null,2))));
      } else guard.append(node('p','Approve a contract and run the original source to prepare an export.'));
      stages.get('guardian')?.replaceChildren(guard);
    }
    const eventSignature = active?.id + ':' + (receipt?.events.length ?? 0);
    if (version !== eventSignature) {
      version = eventSignature;
      const items = (receipt?.events ?? []).slice().reverse().map(event => {
        const item = node('li');
        const detail = node('details');
        detail.append(node('summary',event.role + ' · ' + label(event.kind)),
          node('time',new Date(event.timestamp).toLocaleTimeString()),
          node('pre',JSON.stringify(event.detail,null,2),'event-detail'));
        item.append(detail);
        return item;
      });
      events.replaceChildren(...items);
    }
  }

  async function poll() {
    if (fetching || !active) return;
    fetching = true;
    const project = active;
    clearTimeout(timer);
    try {
      const mission = await request<Mission>('mission?project=' + encodeURIComponent(project.id));
      if (active === project) render(mission);
    } catch (error) {
      banner.textContent = error instanceof Error ? error.message : 'Local workspace unavailable.';
    } finally {
      fetching = false;
      timer = setTimeout(()=>{ void poll(); }, latest?.busy || sending ? 600 : 1600);
    }
  }

  select.addEventListener('change',()=>{
    active = projects.find(project=>project.id === select.value);
    events.replaceChildren();
    void poll();
  });
  void request<Project[]>('projects').then(result => {
    projects = result;
    for (const project of projects) {
      const option = node('option',project.label);
      option.value = project.id;
      select.append(option);
    }
    active = projects[0];
    selection.hidden = false;
    return poll();
  }).catch(error => { banner.textContent = error.message; });
  return root;
}
