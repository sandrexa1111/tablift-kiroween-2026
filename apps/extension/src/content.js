/**
 * TABLIFT Capture — content script (isolated world)
 *
 * Records Tab/Shift+Tab keyboard navigation and actual focusin events.
 * Never reads text content, input values, DOM IDs, URL queries, or credentials.
 * Starts only after explicit message from popup/service-worker.
 * Stops on navigation, page unload, tab switch, or explicit stop command.
 * Cap: 200 events.
 */

// ─── Constants ─────────────────────────────────────────────────────────────

(() => {
if (globalThis.__tabliftContentInstalled) return;
globalThis.__tabliftContentInstalled = true;

const EVENT_CAP = 200;
const MAX_DURATION_MS = 15 * 60 * 1000;
const GAP_THRESHOLD_MS = 1500; // ms between a tab key and resulting focus to flag as gap

// Allowlisted safe HTML tags (no text, no IDs)
const SAFE_TAGS = new Set([
  'a', 'button', 'input', 'select', 'textarea', 'details', 'summary',
  'dialog', 'form', 'label', 'fieldset', 'legend', 'nav', 'main',
  'header', 'footer', 'section', 'article', 'aside', 'li', 'td', 'th',
  'tr', 'table', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'img', 'video', 'audio', 'iframe', 'svg', 'canvas'
]);

// Allowlisted ARIA roles
const SAFE_ROLES = new Set([
  'button', 'link', 'checkbox', 'radio', 'textbox', 'combobox', 'listbox',
  'option', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'tabpanel',
  'tablist', 'dialog', 'alertdialog', 'navigation', 'main', 'banner',
  'contentinfo', 'complementary', 'region', 'form', 'search', 'grid',
  'gridcell', 'row', 'rowgroup', 'columnheader', 'rowheader', 'tree',
  'treeitem', 'treegrid', 'listitem', 'list', 'group', 'article',
  'heading', 'img', 'figure', 'presentation', 'none', 'separator',
  'progressbar', 'slider', 'spinbutton', 'scrollbar', 'switch', 'tooltip',
  'status', 'alert', 'log', 'marquee', 'timer', 'feed', 'menu', 'menubar',
  'toolbar', 'table', 'cell', 'term', 'definition', 'note', 'math',
  'application', 'document', 'generic', 'paragraph'
]);

// ─── State ──────────────────────────────────────────────────────────────────

let capturing = false;
let startMs = 0;
let events = [];
let pendingTab = null;   // { direction, timeMs } — a Tab key awaiting its focus event
let sessionId = null;
let expirationTimer;

// ─── Helpers ────────────────────────────────────────────────────────────────

function relMs() {
  return Math.round(performance.now() - startMs);
}

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

function safeTag(el) {
  if (!el || typeof el.tagName !== 'string') return undefined;
  const t = el.tagName.toLowerCase();
  return SAFE_TAGS.has(t) ? t : undefined;
}

function safeRole(el) {
  if (!el) return undefined;
  const r = el.getAttribute && el.getAttribute('role');
  if (r) {
    const rn = r.trim().toLowerCase();
    if (SAFE_ROLES.has(rn)) return rn;
  }
  // Implicit ARIA roles for common elements
  const tag = el.tagName && el.tagName.toLowerCase();
  const implicit = {
    button: 'button',
    a: 'link',
    input: implicitInputRole(el),
    select: 'listbox',
    textarea: 'textbox',
    nav: 'navigation',
    main: 'main',
    header: 'banner',
    footer: 'contentinfo',
    aside: 'complementary',
    dialog: 'dialog',
    table: 'table',
    td: 'cell',
    th: 'columnheader',
    tr: 'row',
    li: 'listitem',
    ul: 'list',
    ol: 'list',
    summary: 'button',
    h1: 'heading', h2: 'heading', h3: 'heading',
    h4: 'heading', h5: 'heading', h6: 'heading',
  };
  const r2 = implicit[tag];
  if (r2 && SAFE_ROLES.has(r2)) return r2;
  return undefined;
}

function implicitInputRole(el) {
  const type = (el.type || 'text').toLowerCase();
  const map = {
    button: 'button', submit: 'button', reset: 'button', image: 'button',
    checkbox: 'checkbox', radio: 'radio',
    text: 'textbox', email: 'textbox', password: 'textbox',
    search: 'searchbox', tel: 'textbox', url: 'textbox',
    number: 'spinbutton', range: 'slider',
  };
  return map[type];
}

function pushEvent(evt) {
  if (events.length >= EVENT_CAP) {
    stopCapture('cap');
    return;
  }
  events.push(evt);
  chrome.runtime.sendMessage({ type: 'TABLIFT_EVENT', sessionId, event: evt }).catch(() => {});
  if (events.length === EVENT_CAP) stopCapture('cap');
}

// ─── Event handlers ──────────────────────────────────────────────────────────

function onKeydown(e) {
  if (!capturing || !e.isTrusted || e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
  const active = document.activeElement;
  const direction = e.shiftKey ? 'backward' : 'forward';
  const timeMs = relMs();

  // Record a 'tab' event immediately
  const tabEvt = {
    id: newId(),
    atMs: timeMs,
    kind: 'tab',
    direction,
    tag: safeTag(active),
    role: safeRole(active),
  };
  // Strip undefined fields
  if (tabEvt.tag === undefined) delete tabEvt.tag;
  if (tabEvt.role === undefined) delete tabEvt.role;

  pushEvent(tabEvt);
  pendingTab = { direction, timeMs, tabEventId: tabEvt.id };
}

function onFocusin(e) {
  if (!capturing || !e.isTrusted) return;
  const el = e.target;
  if (!el || el === document || el === document.body) return;

  const now = relMs();
  let direction;

  if (pendingTab) {
    const elapsed = now - pendingTab.timeMs;
    if (elapsed <= GAP_THRESHOLD_MS) {
      direction = pendingTab.direction;
    } else {
      // Gap: Tab keypress and focus event too far apart — record gap
      const gapEvt = {
        id: newId(),
        atMs: now,
        kind: 'gap',
        direction: pendingTab.direction,
      };
      pushEvent(gapEvt);
    }
    pendingTab = null;
  }

  const focusEvt = {
    id: newId(),
    atMs: now,
    kind: 'focus',
    tag: safeTag(el),
    role: safeRole(el),
  };
  if (direction) focusEvt.direction = direction;
  if (focusEvt.tag === undefined) delete focusEvt.tag;
  if (focusEvt.role === undefined) delete focusEvt.role;

  pushEvent(focusEvt);
}

function onBlur() {
  // Document lost focus (tab switch, window blur, popup opening)
  if (!capturing) return;
  pushEvent({ id: newId(), atMs: relMs(), kind: 'gap' });
  pendingTab = null;
}

function onBeforeUnload() {
  if (capturing) stopCapture('navigate');
}

// ─── Start / Stop ────────────────────────────────────────────────────────────

function startCapture(sid) {
  if (capturing) return;
  sessionId = sid;
  capturing = true;
  startMs = performance.now();
  events = [];
  pendingTab = null;

  document.addEventListener('keydown', onKeydown, true);
  document.addEventListener('focusin', onFocusin, true);
  window.addEventListener('blur', onBlur, true);
  window.addEventListener('pagehide', onBeforeUnload);
  expirationTimer = setTimeout(() => stopCapture('limit'), MAX_DURATION_MS);
}

function stopCapture(reason) {
  if (!capturing) return;
  capturing = false;

  document.removeEventListener('keydown', onKeydown, true);
  document.removeEventListener('focusin', onFocusin, true);
  window.removeEventListener('blur', onBlur, true);
  window.removeEventListener('pagehide', onBeforeUnload);
  clearTimeout(expirationTimer);

  pendingTab = null;

  if (reason === 'user') return;
  chrome.runtime.sendMessage({
    type: 'TABLIFT_STOPPED',
    sessionId,
    reason,
    events: events.slice()
  }).catch(() => {});
}

// ─── Message handler ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  switch (msg.type) {
    case 'TABLIFT_START':
      startCapture(msg.sessionId);
      sendResponse({ ok: true, capturing: true });
      break;

    case 'TABLIFT_STOP':
      if (msg.sessionId !== sessionId) {
        sendResponse({ ok: false });
        break;
      }
      stopCapture('user');
      sendResponse({ ok: true, capturing: false, events: events.slice() });
      break;

    case 'TABLIFT_STATUS':
      sendResponse({ ok: true, capturing, eventCount: events.length });
      break;

    case 'TABLIFT_GET_EVENTS':
      sendResponse({ ok: true, events: events.slice() });
      break;

    default:
      break;
  }
});
})();
