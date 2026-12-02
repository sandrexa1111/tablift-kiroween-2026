/**
 * TABLIFT in-page recorder — web workspace edition.
 *
 * Records ACTUAL native focusin and trusted Tab/Shift+Tab keyboard events
 * within the controlled demo iframe page. No synthetic events, no focus()
 * calls injected by this recorder. Events from real user keyboard input only.
 *
 * Separation: capture state is distinct from receipt state.
 * This module fires events; receipt is assembled on Stop.
 */

import { generateId, EVENT_CAP, type CaptureEvent, type Report, SAFE_TAGS, SAFE_ROLES } from './schema.ts';

const GAP_THRESHOLD_MS = 1500;

export interface RecorderState {
  capturing: boolean;
  events: CaptureEvent[];
  startMs: number | null;
  pendingTab: { direction: 'forward' | 'backward'; timeMs: number } | null;
}

export type RecorderListener = (state: Readonly<RecorderState>) => void;

export class Recorder {
  private state: RecorderState = {
    capturing: false,
    events: [],
    startMs: null,
    pendingTab: null,
  };
  private listeners = new Set<RecorderListener>();
  private target: EventTarget | null = null;

  // Bound handlers kept for removeEventListener
  private _onKeydown = (e: Event) => this.handleKeydown(e as KeyboardEvent);
  private _onFocusin = (e: Event) => this.handleFocusin(e as FocusEvent);

  subscribe(fn: RecorderListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    const snap = { ...this.state, events: [...this.state.events] };
    this.listeners.forEach(fn => fn(snap));
  }

  /**
   * Start recording on the given EventTarget (a document or element).
   * Pass the controlled demo document to capture within the demo area.
   */
  start(target: EventTarget) {
    if (this.state.capturing) return;
    this.target = target;
    this.state = {
      capturing: true,
      events: [],
      startMs: performance.now(),
      pendingTab: null,
    };
    target.addEventListener('keydown', this._onKeydown, { capture: true });
    target.addEventListener('focusin', this._onFocusin, { capture: true });
    this.notify();
  }

  stop(): Report | null {
    if (!this.state.capturing) return null;
    this.state.capturing = false;
    if (this.target) {
      this.target.removeEventListener('keydown', this._onKeydown, { capture: true });
      this.target.removeEventListener('focusin', this._onFocusin, { capture: true });
      this.target = null;
    }
    this.state.pendingTab = null;
    this.notify();

    if (this.state.events.length === 0) return null;
    const report: Report = {
      schemaVersion: 1,
      id: generateId(),
      source: 'workspace',
      events: [...this.state.events],
    };
    return report;
  }

  clear() {
    if (this.state.capturing) this.stop();
    this.state = { capturing: false, events: [], startMs: null, pendingTab: null };
    this.notify();
  }

  getState(): Readonly<RecorderState> {
    return { ...this.state, events: [...this.state.events] };
  }

  private relMs(): number {
    if (this.state.startMs === null) return 0;
    return Math.round(performance.now() - this.state.startMs);
  }

  private push(ev: CaptureEvent) {
    if (this.state.events.length >= EVENT_CAP) return;
    this.state.events.push(ev);
    this.notify();
  }

  private handleKeydown(e: KeyboardEvent) {
    if (!this.state.capturing) return;
    // Only record trusted Tab/Shift+Tab
    if (e.key !== 'Tab' || !e.isTrusted) return;
    const direction = e.shiftKey ? 'backward' : 'forward';
    this.state.pendingTab = { direction, timeMs: this.relMs() };
    this.push({
      id: generateId(),
      atMs: this.state.pendingTab.timeMs,
      kind: 'tab',
      direction,
    });
    this.notify();
  }

  private handleFocusin(e: FocusEvent) {
    if (!this.state.capturing) return;
    // Only record trusted focusin (real user action)
    if (!e.isTrusted) return;

    const target = e.target as Element | null;
    if (!target) return;

    const now = this.relMs();
    const ev: CaptureEvent = {
      id: generateId(),
      atMs: now,
      kind: 'focus',
    };

    const tagRaw = target.tagName?.toLowerCase() ?? '';
    if (SAFE_TAGS.has(tagRaw)) ev.tag = tagRaw;

    const roleRaw = target.getAttribute('role')?.toLowerCase() ?? '';
    if (SAFE_ROLES.has(roleRaw)) ev.role = roleRaw;

    // Determine direction from pending Tab
    if (this.state.pendingTab) {
      const gap = now - this.state.pendingTab.timeMs;
      ev.direction = this.state.pendingTab.direction;
      if (gap > GAP_THRESHOLD_MS) {
        ev.kind = 'gap';
      }
      this.state.pendingTab = null;
    }

    this.push(ev);
  }
}
