/**
 * TABLIFT shared report wire format.
 *
 * Report shape:
 * {
 *   schemaVersion: 1,
 *   id: string,          // nanoid-style local UUID
 *   source: 'extension' | 'workspace',
 *   events: Event[],
 *   barrier?: Barrier
 * }
 *
 * Event shape:
 * {
 *   id: string,
 *   atMs: integer,       // relative ms from capture start
 *   kind: 'focus' | 'tab' | 'gap',
 *   tag?: string,        // lowercase HTML tag only, e.g. 'button'
 *   role?: string,       // ARIA role only, e.g. 'button'
 *   direction?: 'forward' | 'backward'
 * }
 *
 * Barrier shape:
 * {
 *   goal: string,        // user-stated intended action
 *   eventId?: string     // linked event id
 * }
 *
 * No origin field. Cap: 200 events.
 */

export const SCHEMA_VERSION = 1;
export const EVENT_CAP = 200;
export const REPORT_SIZE_CAP = 256 * 1024; // 256 KiB

/** Allowed HTML tags to record (safe, non-identifying). */
export const SAFE_TAGS = new Set([
  'a', 'button', 'input', 'select', 'textarea', 'details', 'summary',
  'dialog', 'form', 'label', 'fieldset', 'legend', 'nav', 'main',
  'header', 'footer', 'section', 'article', 'aside', 'li', 'td', 'th',
  'tr', 'table', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'img', 'video', 'audio', 'iframe', 'svg', 'canvas'
]);

/** Allowed ARIA roles to record. */
export const SAFE_ROLES = new Set([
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

/**
 * Generate a simple collision-resistant local ID.
 * Uses crypto.randomUUID if available, otherwise a manual fallback.
 */
export function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback: hex string from random bytes
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Validate and normalize a report object from untrusted input.
 * Returns { ok: true, report } or { ok: false, error: string }.
 */
export function validateReport(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Report must be a plain object' };
  }
  if (raw.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported schemaVersion: ${raw.schemaVersion}` };
  }
  if (typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 128) {
    return { ok: false, error: 'Invalid report id' };
  }
  if (raw.source !== 'extension' && raw.source !== 'workspace') {
    return { ok: false, error: 'Invalid source field' };
  }
  if (!Array.isArray(raw.events)) {
    return { ok: false, error: 'events must be an array' };
  }
  if (raw.events.length > EVENT_CAP) {
    return { ok: false, error: `Too many events (max ${EVENT_CAP})` };
  }

  const eventIds = new Set();
  const events = [];
  for (let i = 0; i < raw.events.length; i++) {
    const e = raw.events[i];
    if (typeof e !== 'object' || e === null) {
      return { ok: false, error: `Event ${i} is not an object` };
    }
    if (typeof e.id !== 'string' || e.id.length === 0 || e.id.length > 128) {
      return { ok: false, error: `Event ${i} has invalid id` };
    }
    if (eventIds.has(e.id)) {
      return { ok: false, error: `Duplicate event id: ${e.id}` };
    }
    eventIds.add(e.id);
    if (!Number.isInteger(e.atMs) || e.atMs < 0) {
      return { ok: false, error: `Event ${i} atMs must be a non-negative integer` };
    }
    if (e.kind !== 'focus' && e.kind !== 'tab' && e.kind !== 'gap') {
      return { ok: false, error: `Event ${i} has invalid kind: ${e.kind}` };
    }
    const event = { id: e.id, atMs: e.atMs, kind: e.kind };
    if (e.tag !== undefined) {
      if (typeof e.tag !== 'string') return { ok: false, error: `Event ${i} tag must be a string` };
      const tag = e.tag.toLowerCase().slice(0, 32);
      if (SAFE_TAGS.has(tag)) event.tag = tag;
    }
    if (e.role !== undefined) {
      if (typeof e.role !== 'string') return { ok: false, error: `Event ${i} role must be a string` };
      const role = e.role.toLowerCase().slice(0, 64);
      if (SAFE_ROLES.has(role)) event.role = role;
    }
    if (e.direction !== undefined) {
      if (e.direction !== 'forward' && e.direction !== 'backward') {
        return { ok: false, error: `Event ${i} direction must be 'forward' or 'backward'` };
      }
      event.direction = e.direction;
    }
    events.push(event);
  }

  const report = {
    schemaVersion: SCHEMA_VERSION,
    id: raw.id,
    source: raw.source,
    events
  };

  if (raw.barrier !== undefined) {
    if (typeof raw.barrier !== 'object' || raw.barrier === null) {
      return { ok: false, error: 'barrier must be an object' };
    }
    if (typeof raw.barrier.goal !== 'string' || raw.barrier.goal.trim().length === 0) {
      return { ok: false, error: 'barrier.goal must be a non-empty string' };
    }
    const barrier = { goal: raw.barrier.goal.slice(0, 500) };
    if (raw.barrier.eventId !== undefined) {
      if (typeof raw.barrier.eventId !== 'string') {
        return { ok: false, error: 'barrier.eventId must be a string' };
      }
      if (!eventIds.has(raw.barrier.eventId)) {
        return { ok: false, error: 'barrier.eventId does not reference a known event' };
      }
      barrier.eventId = raw.barrier.eventId;
    }
    report.barrier = barrier;
  }

  return { ok: true, report };
}

/**
 * Render a report as human-readable Markdown.
 * Keeps only allowlisted fields; never injects raw HTML.
 */
export function reportToMarkdown(report) {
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

function escMd(str) {
  return String(str).replace(/[\\`*_{}[\]()#+\-.!|]/g, c => '\\' + c);
}
