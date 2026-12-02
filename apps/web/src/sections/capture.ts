/**
 * Capture section — in-page live recorder on the controlled demo.
 *
 * Records ACTUAL native focusin and trusted Tab/Shift+Tab events.
 * Broken and repaired scenarios are shown side-by-side.
 * No synthetic focus injection; recorder only listens to real user input.
 * Receipt state is assembled from stop(), separate from live capture state.
 */

import { capturedFocusMap } from './journey-map.ts';
import { Recorder } from '../recorder.ts';
import { reportToMarkdown, type Report } from '../schema.ts';

// The two scenario modes
type ScenarioMode = 'broken' | 'repaired';

interface CaptureState {
  mode: ScenarioMode;
  recorder: Recorder;
  capturedReport: Report | null;
  barrierGoal: string;
}

const state: CaptureState = {
  mode: 'broken',
  recorder: new Recorder(),
  capturedReport: null,
  barrierGoal: '',
};

export function renderCapture(): HTMLElement {
  const root = document.createElement('section');
  root.id = 'capture';
  root.setAttribute('aria-labelledby', 'capture-heading');
  root.innerHTML = buildHTML();

  mount(root);
  return root;
}

function buildHTML(): string {
  return `
    <div class="section-heading">
      <h2 id="capture-heading">Live Capture</h2>
      <span class="pill pill-cobalt">
        <span class="status-dot dot-neutral" id="cap-dot"></span>
        <span id="cap-status-text">Not recording</span>
      </span>
    </div>

    <div class="callout callout-warning" role="note" style="margin-bottom:var(--space-5)">
      <span class="callout-icon" aria-hidden="true">⚠</span>
      <div>
        <strong>Controlled demonstration.</strong>
        Use Tab to try to reach Continue. The recorder shows where focus actually moves.
      </div>
    </div>

    <!-- Scenario toggle -->
    <div style="margin-bottom:var(--space-4); display:flex; gap:var(--space-3); align-items:center; flex-wrap:wrap">
      <span class="section-label" style="margin-bottom:0">Scenario:</span>
      <div role="group" aria-label="Keyboard scenario" style="display:flex; gap:var(--space-2)">
        <button class="btn btn-secondary btn-sm scenario-btn" data-scenario="broken"
          aria-pressed="true" id="btn-scenario-broken">
          Original
        </button>
        <button class="btn btn-ghost btn-sm scenario-btn" data-scenario="repaired"
          aria-pressed="false" id="btn-scenario-repaired">
          Repaired
        </button>
      </div>
    </div>

    <div class="grid-2" style="gap:var(--space-5)">
      <!-- Left: form demo -->
      <div>
        <div class="demo-wrap">
          <span class="demo-label" aria-hidden="true">⬛ Controlled fixture</span>
          <div class="demo-frame-container broken" id="demo-frame" role="region" aria-label="Controlled registration form">
            <div id="demo-form-mount" tabindex="-1" aria-label="Workshop registration demo"></div>
          </div>
        </div>
      </div>

      <!-- Right: recorder controls + live feed -->
      <div>
        <div class="recorder-panel">
          <div class="recorder-status">
            <strong style="font-size:0.875rem">Recorder</strong>
            <span id="recorder-pill" class="pill pill-neutral">
              <span class="status-dot dot-neutral" id="rec-dot"></span>
              <span id="rec-label">Idle</span>
            </span>
            <span class="event-counter" id="event-count" aria-live="polite" aria-atomic="true">0 events</span>
          </div>

          <div class="recorder-instructions" id="rec-instructions">
            <strong>How to use:</strong>
            Start the recorder, then use <kbd>Tab</kbd> and <kbd>Shift+Tab</kbd> in the exercise.
          </div>

          <div class="recorder-actions">
            <button class="btn btn-primary btn-sm" id="btn-start" aria-describedby="rec-instructions">
              Start recording
            </button>
            <button class="btn btn-ghost btn-sm" id="btn-stop" disabled>
              Stop &amp; capture
            </button>
            <button class="btn btn-ghost btn-sm" id="btn-clear" aria-label="Clear recording">
              Clear
            </button>
          </div>
        </div>

        <!-- Live event feed -->
        <div style="margin-top:var(--space-3)">
          <div class="section-label">Event feed <span style="font-weight:400;color:var(--ink-light)">(live)</span></div>
          <div class="live-feed" id="event-feed" role="region" aria-label="Live focus event feed" aria-relevant="additions" tabindex="0">
            <div class="live-feed-empty" id="feed-empty">Start recording to see events.</div>
          </div>
        </div>

        <!-- Barrier goal -->
        <div style="margin-top:var(--space-3)" id="barrier-section">
          <div class="field-group">
            <label class="field-label" for="barrier-goal">Barrier goal <span class="text-muted" style="font-weight:400">(optional)</span></label>
            <div class="field-hint">What keyboard action were you trying to perform?</div>
            <input class="field-input" id="barrier-goal" type="text"
              placeholder="e.g. Activate the Continue button to submit registration"
              maxlength="500" autocomplete="off" spellcheck="false" />
          </div>
        </div>

        <!-- Report preview -->
        <div style="margin-top:var(--space-3)" id="report-preview-section" hidden>
          <div class="section-label">Captured report</div>
          <div class="card-inset" id="report-summary"></div>
          <div style="display:flex; gap:var(--space-2); margin-top:var(--space-3); flex-wrap:wrap">
            <button class="btn btn-secondary btn-sm" id="btn-export-json">Export JSON</button>
            <button class="btn btn-ghost btn-sm" id="btn-export-md">Export Markdown</button>
            <button class="btn btn-ghost btn-sm" id="btn-clear-report">Clear report</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Keyboard instructions -->
    <div class="callout callout-info" role="note" style="margin-top:var(--space-5)">
      <span class="callout-icon" aria-hidden="true">⌨</span>
      <div>
        <strong>Keyboard navigation note:</strong>
        The form below responds to actual Tab and Shift+Tab. In the <em>Broken</em> scenario,
        focus skips the Continue action because it is a <code>&lt;div&gt;</code> with no <code>tabindex</code> or keyboard semantics.
        In the <em>Repaired</em> scenario, it is a <code>&lt;button&gt;</code> and Tab lands on it normally.
        The recorder observes your keystrokes; it does not inject or redirect focus.
      </div>
    </div>

    <!-- Live announcer for screen readers -->
    <div id="cap-announcer" aria-live="assertive" aria-atomic="true" class="sr-only"></div>
  `;
}

function buildBrokenForm(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'controlled-form';
  wrap.innerHTML = `
    <p class="controlled-form-title">Workshop Registration</p>
    <div class="form-field">
      <label for="broken-name">Full name</label>
      <input type="text" id="broken-name" name="name" autocomplete="off" placeholder="Your name" />
    </div>
    <div class="form-field">
      <label for="broken-email">Email address</label>
      <input type="email" id="broken-email" name="email" autocomplete="off" placeholder="you@example.com" />
    </div>
    <div class="form-field">
      <label for="broken-country">Country</label>
      <select id="broken-country" name="country" aria-label="Country">
        <option value="">Select country</option>
        <option value="us">United States</option>
        <option value="uk">United Kingdom</option>
        <option value="lt">Lithuania</option>
      </select>
    </div>
    <div class="form-actions-row">
      <div class="action-broken"
        role="presentation"
        aria-hidden="false"
        data-testid="continue-btn-broken"
        style="pointer-events:all"
        >
        Continue
      </div>
      <a href="#" class="form-link">Cancel</a>
      <button type="button" style="display:none">Hidden button (focus anchor)</button>
    </div>
    <p style="margin-top:var(--space-3); font-size:0.75rem; color:var(--ink-light)">
      <span class="pill pill-amber">Broken</span>
      "Continue" is a <code>&lt;div&gt;</code> — Tab skips it.
    </p>
  `;
  wireExercise(wrap, '.action-broken', 'Clicked (mouse only)');
  return wrap;
}

function buildRepairedForm(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'controlled-form';
  wrap.innerHTML = `
    <p class="controlled-form-title">Workshop Registration</p>
    <div class="form-field">
      <label for="repaired-name">Full name</label>
      <input type="text" id="repaired-name" name="name" autocomplete="off" placeholder="Your name" />
    </div>
    <div class="form-field">
      <label for="repaired-email">Email address</label>
      <input type="email" id="repaired-email" name="email" autocomplete="off" placeholder="you@example.com" />
    </div>
    <div class="form-field">
      <label for="repaired-country">Country</label>
      <select id="repaired-country" name="country" aria-label="Country">
        <option value="">Select country</option>
        <option value="us">United States</option>
        <option value="uk">United Kingdom</option>
        <option value="lt">Lithuania</option>
      </select>
    </div>
    <div class="form-actions-row">
      <button type="button" class="action-repaired"
        data-testid="continue-btn"
        >
        Continue
      </button>
      <a href="#" class="form-link">Cancel</a>
    </div>
    <p style="margin-top:var(--space-3); font-size:0.75rem; color:var(--ink-light)">
      <span class="pill pill-green">Repaired</span>
      "Continue" is a <code>&lt;button&gt;</code> — Tab reaches it normally.
    </p>
  `;
  wireExercise(wrap, '.action-repaired', 'Clicked ✓');
  return wrap;
}

function wireExercise(root: HTMLElement, selector: string, outcome: string) {
  const target = root.querySelector<HTMLElement>(selector)!;
  target.addEventListener('click', () => {
    target.textContent = outcome;
    setTimeout(() => { target.textContent = 'Continue'; }, 1200);
  });
  root.querySelector('.form-link')?.addEventListener('click', event => event.preventDefault());
}

function announce(msg: string, el: HTMLElement) {
  const a = el.querySelector('#cap-announcer') as HTMLElement | null;
  if (!a) return;
  a.textContent = '';
  setTimeout(() => { a.textContent = msg; }, 50);
}

function mount(root: HTMLElement) {
  // Insert form
  updateForm(root);

  // Scenario buttons
  root.querySelectorAll('.scenario-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const scenario = (btn as HTMLButtonElement).dataset['scenario'] as ScenarioMode;
      if (scenario === state.mode) return;

      // Stop recording if active
      if (state.recorder.getState().capturing) {
        state.recorder.stop();
      }
      state.mode = scenario;
      state.capturedReport = null;

      // Update aria-pressed
      root.querySelectorAll('.scenario-btn').forEach(b => {
        (b as HTMLButtonElement).setAttribute('aria-pressed',
          ((b as HTMLButtonElement).dataset['scenario'] === scenario).toString());
        (b as HTMLButtonElement).className = (b as HTMLButtonElement).dataset['scenario'] === scenario
          ? 'btn btn-secondary btn-sm scenario-btn'
          : 'btn btn-ghost btn-sm scenario-btn';
      });

      // Update frame border
      const frame = root.querySelector('#demo-frame') as HTMLElement;
      frame.className = `demo-frame-container ${scenario}`;

      updateForm(root);
      resetFeed(root);
      updateRecorderUI(root);
      announce(`Switched to ${scenario} scenario`, root);
    });
  });

  // Subscribe to recorder
  state.recorder.subscribe((_s) => updateRecorderUI(root));

  // Start
  root.querySelector('#btn-start')?.addEventListener('click', () => {
    const formEl = root.querySelector('#demo-form-mount') as HTMLElement;
    formEl.focus({ preventScroll: true });
    state.recorder.start(formEl);
    resetFeed(root);
    announce('Recording started. Use Tab and Shift+Tab to navigate the form.', root);
  });

  // Stop
  root.querySelector('#btn-stop')?.addEventListener('click', () => {
    const goalEl = root.querySelector('#barrier-goal') as HTMLInputElement;
    state.barrierGoal = goalEl.value.trim();
    const report = state.recorder.stop();
    if (report) {
      if (state.barrierGoal) {
        // Attach barrier to last event
        const lastFocus = [...report.events].reverse().find(e => e.kind === 'focus' || e.kind === 'gap');
        report.barrier = {
          goal: state.barrierGoal,
          eventId: lastFocus?.id,
        };
      }
      state.capturedReport = report;
    }
    updateRecorderUI(root);
    if (report) {
      showReportPreview(root, report);
      announce(`Recording stopped. Captured ${report.events.length} events.`, root);
    } else {
      announce('Recording stopped. No events captured.', root);
    }
  });

  // Clear
  root.querySelector('#btn-clear')?.addEventListener('click', () => {
    state.recorder.clear();
    state.capturedReport = null;
    resetFeed(root);
    updateRecorderUI(root);
    hideReportPreview(root);
    announce('Recording cleared.', root);
  });

  root.querySelector('#btn-clear-report')?.addEventListener('click', () => {
    state.capturedReport = null;
    hideReportPreview(root);
  });

  // Export JSON
  root.querySelector('#btn-export-json')?.addEventListener('click', () => {
    if (!state.capturedReport) return;
    downloadFile(
      `tablift-report-${state.capturedReport.id.slice(0, 8)}.json`,
      JSON.stringify(state.capturedReport, null, 2),
      'application/json',
    );
  });

  // Export Markdown
  root.querySelector('#btn-export-md')?.addEventListener('click', () => {
    if (!state.capturedReport) return;
    downloadFile(
      `tablift-report-${state.capturedReport.id.slice(0, 8)}.md`,
      reportToMarkdown(state.capturedReport),
      'text/markdown',
    );
  });

  // Live feed — update on recorder state changes via subscribe
  state.recorder.subscribe((s) => {
    updateFeed(root, s.events);
  });
}

function updateForm(root: HTMLElement) {
  const mount = root.querySelector('#demo-form-mount') as HTMLElement;
  mount.innerHTML = '';
  mount.appendChild(state.mode === 'broken' ? buildBrokenForm() : buildRepairedForm());
}

function resetFeed(root: HTMLElement) {
  const feed = root.querySelector('#event-feed') as HTMLElement;
  feed.innerHTML = '<div class="live-feed-empty" id="feed-empty">Start recording to see events.</div>';
}

function updateFeed(root: HTMLElement, events: ReturnType<Recorder['getState']>['events']) {
  const feed = root.querySelector('#event-feed') as HTMLElement;
  if (events.length === 0) {
    feed.innerHTML = '<div class="live-feed-empty" id="feed-empty">Start recording to see events.</div>';
    return;
  }
  // Rebuild rows (simple approach; for >200 events this could be virtualised)
  const header = `<div class="live-feed-row" style="font-weight:600; background:var(--paper-mid);">
    <span style="font-family:var(--font-sans);font-size:0.6875rem;text-transform:uppercase;letter-spacing:.06em;color:var(--ink-light)">#</span>
    <span style="font-family:var(--font-sans);font-size:0.6875rem;text-transform:uppercase;letter-spacing:.06em;color:var(--ink-light)">ms</span>
    <span style="font-family:var(--font-sans);font-size:0.6875rem;text-transform:uppercase;letter-spacing:.06em;color:var(--ink-light)">kind</span>
    <span style="font-family:var(--font-sans);font-size:0.6875rem;text-transform:uppercase;letter-spacing:.06em;color:var(--ink-light)">tag / role</span>
  </div>`;

  const rows = events.map((e, i) => {
    const tagRole = [e.tag, e.role].filter(Boolean).join(' · ') || '—';
    return `<div class="live-feed-row kind-${e.kind}">
      <span class="text-muted">${i + 1}</span>
      <span>${e.atMs}</span>
      <span class="feed-kind ${e.kind}">${e.kind}${e.direction ? ` ${e.direction === 'forward' ? '→' : '←'}` : ''}</span>
      <span>${esc(tagRole)}</span>
    </div>`;
  }).join('');

  feed.innerHTML = header + rows;
  // Scroll to bottom
  feed.scrollTop = feed.scrollHeight;
}

function updateRecorderUI(root: HTMLElement) {
  const s = state.recorder.getState();
  const dot = root.querySelector('#rec-dot') as HTMLElement | null;
  const label = root.querySelector('#rec-label') as HTMLElement | null;
  const pill = root.querySelector('#recorder-pill') as HTMLElement | null;
  const capDot = root.querySelector('#cap-dot') as HTMLElement | null;
  const capText = root.querySelector('#cap-status-text') as HTMLElement | null;
  const startBtn = root.querySelector('#btn-start') as HTMLButtonElement | null;
  const stopBtn = root.querySelector('#btn-stop') as HTMLButtonElement | null;
  const countEl = root.querySelector('#event-count') as HTMLElement | null;

  if (s.capturing) {
    if (dot) { dot.className = 'status-dot dot-cobalt dot-pulse'; }
    if (label) label.textContent = 'Recording';
    if (pill) pill.className = 'pill pill-cobalt';
    if (capDot) { capDot.className = 'status-dot dot-cobalt dot-pulse'; }
    if (capText) capText.textContent = 'Recording';
    if (startBtn) startBtn.disabled = true;
    if (stopBtn) stopBtn.disabled = false;
  } else {
    if (dot) { dot.className = 'status-dot dot-neutral'; }
    if (label) label.textContent = state.capturedReport ? 'Stopped' : 'Idle';
    if (pill) pill.className = state.capturedReport ? 'pill pill-amber' : 'pill pill-neutral';
    if (capDot) { capDot.className = 'status-dot dot-neutral'; }
    if (capText) capText.textContent = state.capturedReport ? 'Captured' : 'Not recording';
    if (startBtn) startBtn.disabled = false;
    if (stopBtn) stopBtn.disabled = true;
  }

  if (countEl) {
    countEl.textContent = `${s.events.length} event${s.events.length !== 1 ? 's' : ''}`;
  }
}

function showReportPreview(root: HTMLElement, report: Report) {
  const section = root.querySelector('#report-preview-section') as HTMLElement;
  const summary = root.querySelector('#report-summary') as HTMLElement;
  section.hidden = false;

  const focusCount = report.events.filter(e => e.kind === 'focus').length;
  const tabCount   = report.events.filter(e => e.kind === 'tab').length;
  const gapCount   = report.events.filter(e => e.kind === 'gap').length;

  summary.innerHTML = `
    <div style="display:flex; gap:var(--space-3); flex-wrap:wrap; margin-bottom:var(--space-3)">
      <div>
        <div class="section-label" style="font-size:0.625rem">ID</div>
        <code class="text-mono" style="font-size:0.75rem">${esc(report.id.slice(0, 16))}…</code>
      </div>
      <div>
        <div class="section-label" style="font-size:0.625rem">Source</div>
        <span class="pill pill-cobalt">${esc(report.source)}</span>
      </div>
      <div>
        <div class="section-label" style="font-size:0.625rem">Events</div>
        <strong>${report.events.length}</strong>
      </div>
    </div>
    <div style="display:flex; gap:var(--space-2); flex-wrap:wrap; margin-bottom:var(--space-3)">
      <span class="pill pill-cobalt">${focusCount} focus</span>
      <span class="pill pill-neutral">${tabCount} tab</span>
      ${gapCount > 0 ? `<span class="pill pill-amber">${gapCount} gap</span>` : ''}
    </div>
    ${report.barrier ? `
      <div style="font-size:0.8125rem; color:var(--ink-mid)">
        <strong>Barrier:</strong> ${esc(report.barrier.goal)}
      </div>
    ` : ''}
    <p style="margin-top:var(--space-2); font-size:0.75rem; color:var(--ink-light)">
      Ready to export. Capture does not include typed text, field values, or URLs.
    </p>
  `;
  summary.append(capturedFocusMap(report));
}

function hideReportPreview(root: HTMLElement) {
  (root.querySelector('#report-preview-section') as HTMLElement).hidden = true;
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
