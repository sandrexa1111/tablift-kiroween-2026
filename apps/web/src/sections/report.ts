/**
 * Report section — import, preview, and export a TABLIFT report JSON.
 * Shows the fixture report when no import is loaded.
 * No upload; file is read locally by FileReader.
 */

import {
  validateReport,
  reportToMarkdown,
  type Report,
  type CaptureEvent,
} from '../schema.ts';
import { capturedFocusMap } from './journey-map.ts';
import capturedCase from '../../../../docs/evaluation/codeorbit-capture.json';

type ActiveReport = { report: Report; label: string; isFixture: boolean };
const recorded = validateReport(capturedCase);
let active: ActiveReport | null = null;

export function renderReport(): HTMLElement {
  const root = document.createElement('section');
  root.id = 'report';
  root.setAttribute('aria-labelledby', 'report-heading');
  root.innerHTML = buildHTML();
  mount(root);
  return root;
}

function buildHTML(): string {
  return `
    <div class="section-heading">
      <h2 id="report-heading">Report Inspector</h2>
    </div>

    <p class="text-muted text-sm" style="margin-bottom:var(--space-5); max-width:60ch">
      Import a TABLIFT JSON report from your file system. No upload; the file is read locally.
      You can also inspect the recorded keyboard journey from our independent local case.
    </p>

    <div class="report-import-area" id="import-area" style="margin-bottom:var(--space-5)">
      <input type="file" id="file-input" accept=".json,application/json" hidden />
      <button type="button" class="btn btn-secondary btn-sm import-launch" id="import-launch">Import a report</button>
      <p class="text-sm text-muted" style="margin-inline:auto">Choose or drop a TABLIFT JSON report here.</p>
    </div>

    <button class="btn btn-ghost btn-sm" type="button" id="btn-recorded-report">Load recorded CodeOrbit report</button>

    <!-- Report display -->
    <div id="report-display"></div>

    <!-- Error -->
    <div id="report-error" hidden>
      <div class="callout callout-error" role="alert">
        <span class="callout-icon" aria-hidden="true">✕</span>
        <div id="report-error-text"></div>
      </div>
    </div>

    <!-- Announcer -->
    <div id="report-announcer" aria-live="polite" aria-atomic="true" class="sr-only"></div>
  `;
}

function mount(root: HTMLElement) {
  // File input
  const fileInput = root.querySelector('#file-input') as HTMLInputElement;
  const importArea = root.querySelector('#import-area') as HTMLElement;

  root.querySelector('#import-launch')?.addEventListener('click', () => fileInput.click());

  // Drag and drop
  importArea.addEventListener('dragover', (e) => { e.preventDefault(); importArea.style.borderColor = 'var(--cobalt)'; });
  importArea.addEventListener('dragleave', () => { importArea.style.borderColor = ''; });
  importArea.addEventListener('drop', (e: DragEvent) => {
    e.preventDefault();
    importArea.style.borderColor = '';
    const file = e.dataTransfer?.files[0];
    if (file) handleFile(file, root);
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleFile(file, root);
    fileInput.value = '';
  });

  root.querySelector('#btn-recorded-report')?.addEventListener('click', () => {
    if (!recorded.ok) return;
    active = { report: recorded.report, label: 'Recorded local case', isFixture: false };
    showReport(root);
    announce('Loaded the recorded CodeOrbit journey.', root);
  });

  // Initial render
  showReport(root);
}

function handleFile(file: File, root: HTMLElement) {
  if (!file.name.endsWith('.json') && file.type !== 'application/json') {
    showError('File must be a .json TABLIFT report.', root);
    return;
  }
  if (file.size > 256 * 1024) {
    showError(`File too large (max 256 KiB; this file is ${Math.round(file.size / 1024)} KiB).`, root);
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    let raw: unknown;
    try {
      raw = JSON.parse(ev.target?.result as string);
    } catch {
      showError('File is not valid JSON.', root);
      return;
    }
    const result = validateReport(raw);
    if (!result.ok) {
      showError(`Invalid TABLIFT report: ${result.error}`, root);
      return;
    }
    hideError(root);
    active = { report: result.report, label: `Imported: ${file.name}`, isFixture: false };
    showReport(root);
    announce(`Report loaded: ${result.report.events.length} events.`, root);
  };
  reader.readAsText(file, 'utf-8');
}

function showReport(root: HTMLElement) {
  const display = root.querySelector('#report-display') as HTMLElement;
  if (!active) {
    display.innerHTML = '<p class="text-muted text-sm">No report loaded.</p>';
    return;
  }
  const { report, label, isFixture } = active;

  const focusEvs  = report.events.filter(e => e.kind === 'focus');
  const tabEvs    = report.events.filter(e => e.kind === 'tab');
  const gapEvs    = report.events.filter(e => e.kind === 'gap');
  const totalMs   = report.events.length > 0
    ? report.events[report.events.length - 1].atMs
    : 0;

  display.innerHTML = `
    <!-- Header -->
    <div class="card" style="margin-bottom:var(--space-4)">
      <div style="display:flex; gap:var(--space-3); align-items:center; flex-wrap:wrap; margin-bottom:var(--space-3)">
        <span class="pill ${isFixture ? 'pill-amber' : 'pill-cobalt'}">${isFixture ? 'Fixture' : 'Imported'}</span>
        <span class="text-sm text-muted">${esc(label)}</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(130px,1fr)); gap:var(--space-3)">
        <div>
          <div class="section-label" style="font-size:0.625rem">Report ID</div>
          <code class="text-mono" style="font-size:0.75rem; word-break:break-all">${esc(report.id.slice(0,20))}…</code>
        </div>
        <div>
          <div class="section-label" style="font-size:0.625rem">Source</div>
          <span class="pill pill-cobalt" style="font-size:0.75rem">${esc(report.source)}</span>
        </div>
        <div>
          <div class="section-label" style="font-size:0.625rem">Total events</div>
          <strong>${report.events.length}</strong>
        </div>
        <div>
          <div class="section-label" style="font-size:0.625rem">Duration</div>
          <span>${totalMs} ms</span>
        </div>
      </div>
      <div style="display:flex; gap:var(--space-2); margin-top:var(--space-3); flex-wrap:wrap">
        <span class="pill pill-cobalt">${focusEvs.length} focus</span>
        <span class="pill pill-neutral">${tabEvs.length} tab</span>
        ${gapEvs.length > 0 ? `<span class="pill pill-amber">${gapEvs.length} gap</span>` : ''}
        ${report.barrier ? `<span class="pill pill-red">1 barrier</span>` : ''}
      </div>
    </div>

    <!-- Barrier callout -->
    ${report.barrier ? `
      <div class="callout callout-warning" style="margin-bottom:var(--space-4)">
        <span class="callout-icon" aria-hidden="true">⚑</span>
        <div>
          <strong>Barrier recorded:</strong> ${esc(report.barrier.goal)}
          ${report.barrier.eventId ? `<span class="text-muted" style="margin-left:var(--space-2)">at event <code>${esc(report.barrier.eventId.slice(0,8))}</code></span>` : ''}
        </div>
      </div>` : ''}

    <div id="imported-focus-map"></div>

    <!-- Timeline -->
    <div style="margin-bottom:var(--space-4)">
      <div class="section-label">Focus journey timeline</div>
      <ul class="timeline" aria-label="Focus journey events">
        ${report.events.map((e, i) => renderTimelineItem(e, i, report.barrier?.eventId)).join('')}
      </ul>
    </div>

    <!-- Table -->
    <details>
      <summary>Show full event table</summary>
      <div style="overflow-x:auto; margin-top:var(--space-3)">
        <table class="report-table">
          <caption class="sr-only">Focus journey events</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">ms</th>
              <th scope="col">kind</th>
              <th scope="col">tag</th>
              <th scope="col">role</th>
              <th scope="col">direction</th>
              <th scope="col">notes</th>
            </tr>
          </thead>
          <tbody>
            ${report.events.map((e, i) => `
              <tr class="${e.id === report.barrier?.eventId ? 'barrier-row' : ''}">
                <td>${i + 1}</td>
                <td>${e.atMs}</td>
                <td><span class="pill ${kindPill(e.kind)}">${esc(e.kind)}</span></td>
                <td>${e.tag ? `<code>${esc(e.tag)}</code>` : '—'}</td>
                <td>${e.role ? `<code>${esc(e.role)}</code>` : '—'}</td>
                <td>${e.direction ? esc(e.direction) : '—'}</td>
                <td>${e.id === report.barrier?.eventId ? '<span class="pill pill-red">barrier</span>' : ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </details>

    <!-- Export -->
    <div style="display:flex; gap:var(--space-2); margin-top:var(--space-4); flex-wrap:wrap">
      <button class="btn btn-secondary btn-sm" id="btn-rpt-export-json">Export JSON</button>
      <button class="btn btn-ghost btn-sm" id="btn-rpt-export-md">Export Markdown</button>
    </div>
  `;

  display.querySelector('#imported-focus-map')?.append(capturedFocusMap(report));

  // Wire export buttons
  display.querySelector('#btn-rpt-export-json')?.addEventListener('click', () => {
    if (!active) return;
    downloadFile(`tablift-report-${active.report.id.slice(0,8)}.json`,
      JSON.stringify(active.report, null, 2), 'application/json');
  });

  display.querySelector('#btn-rpt-export-md')?.addEventListener('click', () => {
    if (!active) return;
    downloadFile(`tablift-report-${active.report.id.slice(0,8)}.md`,
      reportToMarkdown(active.report), 'text/markdown');
  });
}

function renderTimelineItem(e: CaptureEvent, i: number, barrierId?: string): string {
  const isBarrier = barrierId && e.id === barrierId;
  const tagRole = [e.tag, e.role].filter(Boolean).join(' · ');
  return `
    <li class="timeline-item kind-${e.kind}${isBarrier ? ' is-barrier' : ''}">
      <div class="timeline-dot" aria-hidden="true"></div>
      <div class="timeline-meta">
        <span class="timeline-ms">${e.atMs}ms</span>
        <div class="timeline-tags">
          <span class="pill ${kindPill(e.kind)}">${esc(e.kind)}${e.direction ? ` ${e.direction === 'forward' ? '→' : '←'}` : ''}</span>
          ${tagRole ? `<span class="pill pill-neutral" style="font-family:var(--font-mono); font-size:0.6875rem">${esc(tagRole)}</span>` : ''}
          ${isBarrier ? `<span class="pill pill-red">⚑ barrier</span>` : ''}
        </div>
        <span class="text-muted" style="font-size:0.6875rem; font-family:var(--font-mono)">ev-${i + 1}</span>
      </div>
    </li>`;
}

function kindPill(kind: string): string {
  if (kind === 'focus') return 'pill-cobalt';
  if (kind === 'gap')   return 'pill-amber';
  return 'pill-neutral';
}

function showError(msg: string, root: HTMLElement) {
  const err = root.querySelector('#report-error') as HTMLElement;
  const txt = root.querySelector('#report-error-text') as HTMLElement;
  err.hidden = false;
  txt.textContent = msg;
}

function hideError(root: HTMLElement) {
  (root.querySelector('#report-error') as HTMLElement).hidden = true;
}

function announce(msg: string, root: HTMLElement) {
  const a = root.querySelector('#report-announcer') as HTMLElement | null;
  if (!a) return;
  a.textContent = '';
  setTimeout(() => { a.textContent = msg; }, 50);
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
