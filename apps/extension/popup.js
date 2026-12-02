/**
 * TABLIFT Capture — popup script
 *
 * Communicates with the service worker via chrome.runtime.sendMessage.
 * Renders the report timeline and handles export.
 * No inline HTML injection; all rendering uses DOM APIs or textContent.
 */

'use strict';

// ─── DOM refs ──────────────────────────────────────────────────────────────

const btnStart        = document.getElementById('btn-start');
const btnStop         = document.getElementById('btn-stop');
const btnMarkBarrier  = document.getElementById('btn-mark-barrier');
const btnClearAll     = document.getElementById('btn-clear-all');
const btnClosePreview = document.getElementById('btn-close-preview');
const btnExportJson   = document.getElementById('btn-export-json');
const btnExportMd     = document.getElementById('btn-export-md');
const statusDot       = document.getElementById('status-dot');
const statusText      = document.getElementById('status-text');
const eventCount      = document.getElementById('event-count');
const recordingGuide  = document.getElementById('recording-guide');
const errorMsg        = document.getElementById('error-msg');
const barrierSection  = document.getElementById('barrier-section');
const barrierInput    = document.getElementById('barrier-input');
const reportsList     = document.getElementById('reports-list');
const previewSection  = document.getElementById('preview-section');
const previewBarrier  = document.getElementById('preview-barrier');
const previewTimeline = document.getElementById('preview-timeline');
const btnRow          = document.querySelector('.btn-row');

// ─── State ─────────────────────────────────────────────────────────────────

let currentReport = null;  // report being previewed

// ─── Init ───────────────────────────────────────────────────────────────────

refreshStatus();
loadReports();

// ─── Polling for event count during capture ──────────────────────────────────

let pollTimer = null;

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    send('TABLIFT_CMD_STATUS').then(resp => {
      if (resp && resp.capturing) {
        setCountDisplay(resp.eventCount);
      } else {
        stopPolling();
        setIdleState();
        loadReports();
      }
    }).catch(() => stopPolling());
  }, 800);
}

function stopPolling() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

// ─── UI helpers ─────────────────────────────────────────────────────────────

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.classList.add('visible');
}

function clearError() {
  errorMsg.textContent = '';
  errorMsg.classList.remove('visible');
}

function setRecordingState(eventCountVal) {
  statusDot.className = 'recording';
  statusText.textContent = 'Recording…';
  setCountDisplay(eventCountVal || 0);
  btnStart.disabled = true;
  btnStop.disabled = false;
  btnMarkBarrier.disabled = false;
  barrierSection.hidden = false;
  recordingGuide.textContent = 'Close this popup, use Tab or Shift+Tab on the page, then reopen Capture to stop.';
  startPolling();
}

function setIdleState() {
  statusDot.className = 'idle';
  statusText.textContent = 'Idle';
  eventCount.textContent = '';
  btnStart.disabled = false;
  btnStop.disabled = true;
  btnMarkBarrier.disabled = true;
  barrierSection.hidden = true;
  recordingGuide.textContent = 'Start on the page you want to test. Changing pages or tabs ends the recording.';
  stopPolling();
}

function setCountDisplay(n) {
  eventCount.textContent = n >= 200 ? '200 (max)' : `${n} event${n !== 1 ? 's' : ''}`;
}

function send(type, extra) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type, ...extra }, resp => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(resp);
      });
    } catch (e) { reject(e); }
  });
}

// ─── Status refresh ──────────────────────────────────────────────────────────

function refreshStatus() {
  send('TABLIFT_CMD_STATUS').then(resp => {
    if (resp && resp.capturing) {
      setRecordingState(resp.eventCount);
    } else {
      setIdleState();
    }
  }).catch(() => setIdleState());
}

// ─── Reports list ─────────────────────────────────────────────────────────────

function loadReports() {
  send('TABLIFT_CMD_GET_REPORTS').then(resp => {
    renderReportsList(resp && resp.reports ? resp.reports : []);
  }).catch(() => renderReportsList([]));
}

function renderReportsList(reports) {
  reportsList.textContent = '';
  btnClearAll.disabled = reports.length === 0;

  if (reports.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-state';
    li.textContent = 'No reports yet. Start a capture.';
    reportsList.appendChild(li);
    return;
  }

  for (const r of reports) {
    const li = document.createElement('li');

    const idSpan = document.createElement('span');
    idSpan.className = 'report-id';
    idSpan.title = r.id;
    idSpan.textContent = r.id.slice(0, 8) + '…';

    const metaSpan = document.createElement('span');
    metaSpan.className = 'report-meta';
    metaSpan.textContent = `${r.eventCount} evt`;

    if (r.hasBarrier) {
      const badge = document.createElement('span');
      badge.className = 'barrier-badge';
      badge.textContent = 'B';
      badge.title = 'Has barrier';
      metaSpan.appendChild(badge);
    }

    const actions = document.createElement('div');
    actions.className = 'report-actions';

    const btnPreview = document.createElement('button');
    btnPreview.className = 'btn btn-secondary btn-xs';
    btnPreview.type = 'button';
    btnPreview.textContent = 'Preview';
    btnPreview.addEventListener('click', () => openPreview(r.id));

    const btnDelete = document.createElement('button');
    btnDelete.className = 'btn btn-secondary btn-xs';
    btnDelete.type = 'button';
    btnDelete.textContent = '✕';
    btnDelete.setAttribute('aria-label', `Delete report ${r.id.slice(0, 8)}`);
    btnDelete.addEventListener('click', () => deleteReport(r.id));

    actions.appendChild(btnPreview);
    actions.appendChild(btnDelete);

    li.appendChild(idSpan);
    li.appendChild(metaSpan);
    li.appendChild(actions);
    reportsList.appendChild(li);
  }
}

// ─── Buttons ─────────────────────────────────────────────────────────────────

btnStart.addEventListener('click', () => {
  clearError();
  send('TABLIFT_CMD_START').then(resp => {
    if (resp && resp.ok) {
      setRecordingState(0);
    } else {
      showError(resp ? resp.error : 'Could not start capture');
    }
  }).catch(e => showError(e.message));
});

btnStop.addEventListener('click', () => {
  clearError();
  send('TABLIFT_CMD_STOP').then(resp => {
    setIdleState();
    if (resp && resp.ok && resp.report) {
      loadReports();
    } else {
      loadReports();
    }
  }).catch(e => { setIdleState(); showError(e.message); loadReports(); });
});

btnMarkBarrier.addEventListener('click', () => {
  const goal = barrierInput.value.trim();
  if (!goal) {
    showError('Please describe what you were trying to do before marking a barrier.');
    barrierInput.focus();
    return;
  }
  clearError();
  send('TABLIFT_CMD_MARK_BARRIER', { goal }).then(resp => {
    if (resp && resp.ok) {
      barrierInput.value = '';
      barrierInput.placeholder = '✓ Barrier marked';
      setTimeout(() => { barrierInput.placeholder = 'e.g. Activate the Continue button'; }, 2000);
    } else {
      showError(resp ? resp.error : 'Could not mark barrier');
    }
  }).catch(e => showError(e.message));
});

btnClearAll.addEventListener('click', () => {
  if (!confirm('Delete all saved reports? This cannot be undone.')) return;
  send('TABLIFT_CMD_CLEAR_ALL').then(() => {
    closePreview();
    loadReports();
  });
});

btnClosePreview.addEventListener('click', closePreview);

// ─── Preview ──────────────────────────────────────────────────────────────────

function openPreview(id) {
  send('TABLIFT_CMD_GET_REPORT', { id }).then(resp => {
    if (!resp || !resp.ok) { showError('Could not load report'); return; }
    currentReport = resp.report;
    renderPreview(currentReport);
    previewSection.classList.add('visible');
    previewSection.style.display = 'block';
  }).catch(e => showError(e.message));
}

function closePreview() {
  previewSection.classList.remove('visible');
  previewSection.style.display = 'none';
  currentReport = null;
}

function renderPreview(report) {
  previewTimeline.textContent = '';
  previewBarrier.style.display = 'none';

  if (report.barrier) {
    previewBarrier.textContent = `⚑ Barrier: ${report.barrier.goal}`;
    previewBarrier.style.display = 'block';
  }

  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const h of ['#', 'ms', 'kind', 'tag', 'role', 'dir']) {
    const th = document.createElement('th');
    th.textContent = h;
    headerRow.appendChild(th);
  }
  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  report.events.forEach((e, i) => {
    const tr = document.createElement('tr');

    const tdIdx = document.createElement('td'); tdIdx.textContent = i + 1;
    const tdMs  = document.createElement('td'); tdMs.textContent  = e.atMs;
    const tdKind = document.createElement('td');
    tdKind.textContent = e.kind;
    tdKind.className = `kind-${e.kind}`;
    const tdTag  = document.createElement('td'); tdTag.textContent  = e.tag  || '—';
    const tdRole = document.createElement('td'); tdRole.textContent = e.role || '—';
    const tdDir  = document.createElement('td'); tdDir.textContent  = e.direction || '—';

    for (const td of [tdIdx, tdMs, tdKind, tdTag, tdRole, tdDir]) tr.appendChild(td);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  previewTimeline.appendChild(table);
}

// ─── Export ───────────────────────────────────────────────────────────────────

btnExportJson.addEventListener('click', () => {
  if (!currentReport) return;
  downloadFile(
    JSON.stringify(currentReport, null, 2),
    `tablift-${currentReport.id.slice(0, 8)}.json`,
    'application/json'
  );
});

btnExportMd.addEventListener('click', () => {
  if (!currentReport) return;
  downloadFile(
    reportToMarkdown(currentReport),
    `tablift-${currentReport.id.slice(0, 8)}.md`,
    'text/markdown'
  );
});

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Delete report ─────────────────────────────────────────────────────────────

function deleteReport(id) {
  if (currentReport && currentReport.id === id) closePreview();
  send('TABLIFT_CMD_CLEAR_REPORT', { id }).then(() => loadReports()).catch(() => loadReports());
}

// ─── Markdown renderer (inline, no import needed in popup context) ────────────

function escMd(str) {
  return String(str).replace(/[\\`*_{}[\]()#+\-.!|]/g, c => '\\' + c);
}

function reportToMarkdown(report) {
  const lines = [];
  lines.push('# TABLIFT Capture Report');
  lines.push('');
  lines.push(`**Report ID:** \`${escMd(report.id)}\``);
  lines.push(`**Source:** ${escMd(report.source)}`);
  lines.push(`**Events:** ${report.events.length}`);
  lines.push('');

  if (report.barrier) {
    lines.push('## Barrier');
    lines.push('');
    lines.push(`**Goal:** ${escMd(report.barrier.goal)}`);
    if (report.barrier.eventId) {
      lines.push(`**At event:** \`${escMd(report.barrier.eventId)}\``);
    }
    lines.push('');
  }

  lines.push('## Focus Journey');
  lines.push('');
  lines.push('| # | ms | kind | tag | role | direction |');
  lines.push('|---|-----|------|-----|------|-----------|');

  for (let i = 0; i < report.events.length; i++) {
    const e = report.events[i];
    const tag = e.tag ? escMd(e.tag) : '—';
    const role = e.role ? escMd(e.role) : '—';
    const dir = e.direction ? escMd(e.direction) : '—';
    lines.push(`| ${i + 1} | ${e.atMs} | ${escMd(e.kind)} | ${tag} | ${role} | ${dir} |`);
  }

  lines.push('');
  lines.push('---');
  lines.push('*Generated by TABLIFT Capture. Observations only; not a compliance assessment.*');
  return lines.join('\n');
}
