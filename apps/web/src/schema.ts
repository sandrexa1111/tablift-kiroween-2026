/**
 * TABLIFT shared report wire format — web workspace edition.
 *
 * Mirrors apps/extension/src/schema.js.
 * schemaVersion: 1
 */

export const SCHEMA_VERSION = 1 as const;
export const EVENT_CAP = 200;
export const REPORT_SIZE_CAP = 256 * 1024; // 256 KiB

export type EventKind = 'focus' | 'tab' | 'gap';
export type EventDirection = 'forward' | 'backward';
export type ReportSource = 'extension' | 'workspace';

export interface CaptureEvent {
  id: string;
  atMs: number;
  kind: EventKind;
  tag?: string;
  role?: string;
  direction?: EventDirection;
}

export interface Barrier {
  goal: string;
  eventId?: string;
}

export interface Report {
  schemaVersion: 1;
  id: string;
  source: ReportSource;
  events: CaptureEvent[];
  barrier?: Barrier;
}

// ── Journey Contract ────────────────────────────────────────────────────────

export type ContractReviewState = 'draft' | 'approved' | 'needs_revision';
export type PredicateKind = 'reachableByTab' | 'activatesWithKeyboard' | 'focusRestoredOnClose' | 'modalContainsFocus';

export interface ContractPredicate {
  kind: PredicateKind;
  maxSteps?: number;
  direction?: EventDirection;
  key?: string;
  expectedLocalEffect?: string;
  steps?: number;
}

export interface JourneyContract {
  schemaVersion: 1;
  id: string;
  title: string;
  sourceReportId?: string;
  review: { state: ContractReviewState; reviewedFields: string[] };
  route: string;
  setup: { kind: 'fresh-page' | 'custom' };
  target: { kind: 'testId' | 'role+name'; value: string };
  checks: ContractPredicate[];
  limits: { timeoutMs: number };
  expected: string;
  _draftedAt?: number;
  _hash?: string;
}

// ── Guardian Receipt ────────────────────────────────────────────────────────

export type ReceiptStatus = 'PASS' | 'FAIL' | 'REVIEW_REQUIRED' | 'SETUP_ERROR' | 'NOT_RUN';

export interface ReceiptAssertion {
  predicateKind: PredicateKind;
  status: ReceiptStatus;
  observedSteps?: number;
  reason?: string;
}

export interface GuardianReceipt {
  schemaVersion: 1;
  contractHash: string;
  contractId: string;
  runnerVersion: string;
  appRevision: string;
  targetScope: string;
  browserVersion: string;
  viewport: string;
  timestamp: string;
  status: ReceiptStatus;
  assertions: ReceiptAssertion[];
  observedSteps: number;
  durationMs: number;
  limitations: string[];
  provenance: 'local-actual' | 'fixture' | 'imported';
}

// ── Privacy Review ──────────────────────────────────────────────────────────

export interface PrivacyField {
  field: string;
  collected: boolean;
  note: string;
}

export const PRIVACY_FIELDS: PrivacyField[] = [
  { field: 'Text content / input values', collected: false, note: 'Never read by capture' },
  { field: 'Element IDs / class names', collected: false, note: 'Not recorded in schema' },
  { field: 'URL path / query string', collected: false, note: 'No origin stored in report' },
  { field: 'Cookies / credentials', collected: false, note: 'Extension has no cookie access' },
  { field: 'HTML tag (safe list only)', collected: true, note: 'Coarse tag, no identifying info' },
  { field: 'ARIA role (safe list only)', collected: true, note: 'Role from allowlist only' },
  { field: 'Relative focus timestamp (ms)', collected: true, note: 'Relative to session start, not wall clock' },
  { field: 'Tab direction (forward / backward)', collected: true, note: 'Key direction only' },
  { field: 'User-stated barrier goal', collected: true, note: 'Entered voluntarily by user' },
  { field: 'Background tab activity', collected: false, note: 'Only active chosen tab' },
  { field: 'Network requests', collected: false, note: 'No network calls in extension' },
];

// ── Allowed tags & roles (mirrors content.js) ──────────────────────────────

export const SAFE_TAGS = new Set([
  'a','button','input','select','textarea','details','summary',
  'dialog','form','label','fieldset','legend','nav','main',
  'header','footer','section','article','aside','li','td','th',
  'tr','table','div','span','h1','h2','h3','h4','h5','h6',
  'p','img','video','audio','iframe','svg','canvas',
]);

export const SAFE_ROLES = new Set([
  'button','link','checkbox','radio','textbox','combobox','listbox',
  'option','menuitem','menuitemcheckbox','menuitemradio','tab','tabpanel',
  'tablist','dialog','alertdialog','navigation','main','banner',
  'contentinfo','complementary','region','form','search','grid',
  'gridcell','row','rowgroup','columnheader','rowheader','tree',
  'treeitem','treegrid','listitem','list','group','article',
  'heading','img','figure','presentation','none','separator',
  'progressbar','slider','spinbutton','scrollbar','switch','tooltip',
  'status','alert','log','marquee','timer','feed','menu','menubar',
  'toolbar','table','cell','term','definition','note','math',
  'application','document','generic','paragraph',
]);

// ── Validation ──────────────────────────────────────────────────────────────

export type ValidationResult =
  | { ok: true; report: Report }
  | { ok: false; error: string };

export function validateReport(raw: unknown): ValidationResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Report must be a plain object' };
  }
  const r = raw as Record<string, unknown>;
  if (r['schemaVersion'] !== SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported schemaVersion: ${r['schemaVersion']}` };
  }
  if (typeof r['id'] !== 'string' || r['id'].length === 0 || r['id'].length > 128) {
    return { ok: false, error: 'Invalid report id' };
  }
  if (r['source'] !== 'extension' && r['source'] !== 'workspace') {
    return { ok: false, error: 'Invalid source field' };
  }
  if (!Array.isArray(r['events'])) {
    return { ok: false, error: 'events must be an array' };
  }
  if ((r['events'] as unknown[]).length > EVENT_CAP) {
    return { ok: false, error: `Too many events (max ${EVENT_CAP})` };
  }

  const eventIds = new Set<string>();
  const events: CaptureEvent[] = [];

  for (let i = 0; i < (r['events'] as unknown[]).length; i++) {
    const e = (r['events'] as unknown[])[i] as Record<string, unknown>;
    if (typeof e !== 'object' || e === null) {
      return { ok: false, error: `Event ${i} is not an object` };
    }
    if (typeof e['id'] !== 'string' || e['id'].length === 0 || e['id'].length > 128) {
      return { ok: false, error: `Event ${i} has invalid id` };
    }
    if (eventIds.has(e['id'] as string)) {
      return { ok: false, error: `Duplicate event id: ${e['id']}` };
    }
    eventIds.add(e['id'] as string);
    if (!Number.isInteger(e['atMs']) || (e['atMs'] as number) < 0) {
      return { ok: false, error: `Event ${i} atMs must be a non-negative integer` };
    }
    if (e['kind'] !== 'focus' && e['kind'] !== 'tab' && e['kind'] !== 'gap') {
      return { ok: false, error: `Event ${i} has invalid kind: ${e['kind']}` };
    }
    const ev: CaptureEvent = {
      id: e['id'] as string,
      atMs: e['atMs'] as number,
      kind: e['kind'] as EventKind,
    };
    if (e['tag'] !== undefined) {
      const tag = String(e['tag']).toLowerCase().slice(0, 32);
      if (SAFE_TAGS.has(tag)) ev.tag = tag;
    }
    if (e['role'] !== undefined) {
      const role = String(e['role']).toLowerCase().slice(0, 64);
      if (SAFE_ROLES.has(role)) ev.role = role;
    }
    if (e['direction'] !== undefined) {
      if (e['direction'] !== 'forward' && e['direction'] !== 'backward') {
        return { ok: false, error: `Event ${i} direction must be 'forward' or 'backward'` };
      }
      ev.direction = e['direction'] as EventDirection;
    }
    events.push(ev);
  }

  const report: Report = {
    schemaVersion: SCHEMA_VERSION,
    id: r['id'] as string,
    source: r['source'] as ReportSource,
    events,
  };

  if (r['barrier'] !== undefined) {
    const b = r['barrier'] as Record<string, unknown>;
    if (typeof b !== 'object' || b === null) {
      return { ok: false, error: 'barrier must be an object' };
    }
    if (typeof b['goal'] !== 'string' || (b['goal'] as string).trim().length === 0) {
      return { ok: false, error: 'barrier.goal must be a non-empty string' };
    }
    const barrier: Barrier = { goal: (b['goal'] as string).slice(0, 500) };
    if (b['eventId'] !== undefined) {
      if (typeof b['eventId'] !== 'string') {
        return { ok: false, error: 'barrier.eventId must be a string' };
      }
      if (!eventIds.has(b['eventId'] as string)) {
        return { ok: false, error: 'barrier.eventId does not reference a known event' };
      }
      barrier.eventId = b['eventId'] as string;
    }
    report.barrier = barrier;
  }

  return { ok: true, report };
}

export function reportToMarkdown(report: Report): string {
  const esc = (s: string) => String(s).replace(/[\\`*_{}[\]()#+\-.!|]/g, c => '\\' + c);
  const lines: string[] = [];
  lines.push('# TABLIFT Capture Report');
  lines.push('');
  lines.push(`**Report ID:** \`${esc(report.id)}\``);
  lines.push(`**Source:** ${esc(report.source)}`);
  lines.push(`**Events:** ${report.events.length}`);
  lines.push('');

  if (report.barrier) {
    lines.push('## Barrier');
    lines.push('');
    lines.push(`**Goal:** ${esc(report.barrier.goal)}`);
    if (report.barrier.eventId) {
      lines.push(`**At event:** \`${esc(report.barrier.eventId)}\``);
    }
    lines.push('');
  }

  lines.push('## Focus Journey');
  lines.push('');
  lines.push('| # | ms | kind | tag | role | direction |');
  lines.push('|---|-----|------|-----|------|-----------|');
  for (let i = 0; i < report.events.length; i++) {
    const e = report.events[i];
    lines.push(`| ${i + 1} | ${e.atMs} | ${esc(e.kind)} | ${e.tag ? esc(e.tag) : '—'} | ${e.role ? esc(e.role) : '—'} | ${e.direction ? esc(e.direction) : '—'} |`);
  }

  lines.push('');
  lines.push('---');
  lines.push('*Generated by TABLIFT. Observations only; not a compliance assessment.*');
  return lines.join('\n');
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
