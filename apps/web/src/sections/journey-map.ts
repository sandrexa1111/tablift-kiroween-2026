import type { Report } from '../schema.ts';

export type FocusStep = { key: string; tag: string; match?: boolean };
export type CheckReceipt = { kind: string; status: string; reason: string; steps: FocusStep[] };
export type BrowserReceipt = { status: string; assertions: CheckReceipt[]; appRevision: string; contractHash: string | null };
export type MapRun = { label: string; receipt: BrowserReceipt };

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

export function button(text: string, handler: () => void, kind = 'ghost') {
  const element = node('button', text, 'btn btn-' + kind + ' btn-sm');
  element.type = 'button';
  element.addEventListener('click', handler);
  return element;
}

export function download(filename: string, value: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const link = node('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const checkLabel: Record<string, string> = {
  reachableByTab: 'Reach by Tab', activatesWithKeyboard: 'Activate by keyboard',
  focusRestoredOnClose: 'Restore focus on close', modalContainsFocus: 'Contain dialog focus',
};
export function checkName(kind: string) { return checkLabel[kind] ?? kind; }

export function outcome(status: string) {
  const normalized = status === 'PASS' ? 'pass' : status === 'FAIL' ? 'fail' : 'review';
  return node('span', status.replaceAll('_', ' '), 'work-outcome work-' + normalized);
}

function stepText(check: CheckReceipt, step: FocusStep, i: number, modalOpen: number) {
  if (check.kind === 'modalContainsFocus' && modalOpen >= 0 && i > modalOpen) {
    return step.match === false ? 'Focus left the dialog' : 'Focus stayed inside';
  }
  if (step.match && check.kind === 'reachableByTab') return 'Reviewed target reached';
  if (check.kind === 'focusRestoredOnClose' && step.key === 'Escape') {
    return step.match ? 'Focus returned to opener' : 'Focus did not return to opener';
  }
  if (step.key === 'Enter' && modalOpen === i) return 'Entered dialog';
  return 'Focus observed after ' + step.key;
}

export function focusJourneyMap(runs: readonly MapRun[], target: string, defaultKind?: string) {
  const root = node('div', undefined, 'journey-map');
  if (!runs.length) return node('p', 'Run independent verification to see observed keyboard steps.');
  const control = node('label', 'Browser check', 'journey-filter');
  const select = node('select', undefined, 'field-input');
  const available = runs[0].receipt.assertions.map((check, index) => {
    const option = node('option', checkName(check.kind));
    option.value = String(index);
    select.append(option);
    return check.kind;
  });
  const selected = available.indexOf(defaultKind ?? '');
  if (selected >= 0) select.value = String(selected);
  control.append(select);
  const output = node('div', undefined, 'journey-traces');
  const render = () => {
    output.replaceChildren();
    for (const run of runs) {
      const check = run.receipt.assertions[Number(select.value)];
      if (!check) continue;
      const row = node('section', undefined, 'journey-row');
      const header = node('div', undefined, 'journey-row-head');
      header.append(node('h3', run.label), outcome(check.status));
      row.append(header);
      const modalOpen = ['modalContainsFocus','focusRestoredOnClose'].includes(check.kind) ? check.steps.findIndex(step => step.key === 'Enter') : -1;
      const first = modalOpen >= 0 ? modalOpen : 0;
      const indexes = Array.from({ length: Math.min(check.steps.length - first, 6) }, (_, index) => first + index);
      const last = check.steps.length - 1;
      if (last >= 0 && !indexes.includes(last)) indexes.push(last);
      const path = node('ol', undefined, 'journey-path');
      path.setAttribute('aria-label', 'Selected observed steps');
      const active = node('p', check.reason, 'journey-detail');
      active.setAttribute('role','status');
      let current: HTMLButtonElement | undefined;
      for (const [position,index] of indexes.entries()) {
        const previous = indexes[position - 1];
        if (previous !== undefined && index - previous > 1) {
          const omitted = index - previous - 1;
          path.append(node('li', omitted + ' steps in full trace', 'journey-omission'));
        }
        const step = check.steps[index];
        const event = node('li');
        const stepDetails = stepText(check, step, index, modalOpen);
        const point = button('', () => {
          current?.removeAttribute('aria-current');
          point.setAttribute('aria-current','step');
          current = point;
          active.textContent = 'Step ' + (index + 1) + ' · ' + step.key + ' → ' + step.tag + ' · ' + stepDetails;
        });
        point.className = 'journey-point';
        if (index === last && check.status === 'FAIL') point.classList.add('journey-break');
        point.append(node('span', 'Step ', 'sr-only'), node('span', String(index + 1) + ' '),
          node('strong', step.tag + ' '), node('small', step.key), node('span', '. ' + stepDetails, 'sr-only'));
        event.append(point);
        path.append(event);
      }
      if (check.kind === 'reachableByTab' && check.status === 'FAIL' && check.steps.length) {
        const missed = node('li', undefined, 'journey-unreached');
        missed.append(node('strong', target), node('small', 'Unreached in this run'));
        path.append(missed);
      }
      const text = node('details', undefined, 'journey-text');
      const trace = node('ol');
      check.steps.forEach((step, index) => trace.append(node('li',
        step.key + ' → ' + step.tag + ' · ' + stepText(check, step, index, modalOpen))));
      text.append(node('summary', 'Full textual trace (' + check.steps.length + ' steps)'), trace);
      row.append(path, active, text);
      output.append(row);
    }
  };
  select.addEventListener('change', render);
  render();
  root.append(control, output);
  return root;
}


export function capturedFocusMap(report: Report) {
  const panel = node('section',undefined,'work-card captured-focus');
  panel.append(node('h3','Recorded focus path'));
  const focus = report.events.map((event,index)=>({event,index})).filter(({event})=>event.kind==='focus');
  if (!focus.length) {
    panel.append(node('p','This report contains no observed focus targets.'));
    return panel;
  }
  const path = node('ol',undefined,'journey-path');
  path.setAttribute('aria-label','Observed focus targets');
  const currentDetail = node('p','Choose an observed element to see its event details.','journey-detail');
  currentDetail.setAttribute('role','status');
  let active: HTMLButtonElement | undefined;
  for (const {event,index} of focus.slice(0,12)) {
    const row = node('li');
    const target = event.tag ?? 'Element';
    const point = button('Event ' + (index + 1) + ' · ' + target,()=>{
      active?.removeAttribute('aria-current');
      point.setAttribute('aria-current','step');
      active = point;
      currentDetail.textContent = 'Event ' + (index + 1) + ' · ' + target + ' · ' + event.atMs + ' ms' +
        (event.direction ? ' · ' + event.direction : '');
    });
    point.className='journey-point';
    if (event.id===report.barrier?.eventId) point.classList.add('journey-break');
    row.append(point);
    path.append(row);
  }
  const text = node('details',undefined,'journey-text');
  const trace = node('ol');
  for (const {event,index} of focus) trace.append(node('li','Event ' + (index + 1) + ' · ' + (event.tag ?? 'element') +
    ' · ' + event.atMs + ' ms' + (event.direction ? ' · ' + event.direction : '')));
  text.append(node('summary','Full textual focus path (' + focus.length + ' targets)'),trace);
  panel.append(path,currentDetail,text);
  return panel;
}
