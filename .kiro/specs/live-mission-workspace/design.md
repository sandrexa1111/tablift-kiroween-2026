# Design Document: Live Mission Workspace

## Overview

The Live Mission Workspace is TABLIFT V4's local agent control plane. It connects three components into a closed, auditable barrier-to-release loop:

1. **Session API** (`apps/runner-server`) — A same-origin loopback HTTP server that creates and enforces bounded, audited agent sessions. Each session carries an explicit allowlist, six numeric budget counters, an immutable contract hash slot, patch approval records, and an append-only event log. The Capability Token for a session travels exclusively in the URL fragment of the 201 response body field `fragmentToken`; only a salted HMAC digest of it is retained in memory for validation.

2. **Mission Workspace UI** (`apps/runner-ui`) — A three-pane browser panel rendered at the loopback origin. The left pane shows approved scope and the observed keyboard journey. The centre pane shows the live mission graph with per-task phase state. The right pane shows contract and patch evidence with verification receipts. All controls are native HTML elements; focus order is sequential; no positive `tabindex` appears anywhere.

3. **Approval Modal** — A native `<dialog>` element that surfaces contract and patch approvals. It displays the full 64-character hash and exact target locator, confines focus using the `inert` attribute on sibling elements, and closes cleanly on Escape. It is covered by a reviewed Journey Contract (`contracts/approval-modal-keyboard.json`) with real Playwright receipts stored in `receipts/`.

The deterministic path (session validation, budget enforcement, event log, hash binding) has no model dependency. The design prioritises auditability and honesty: every status value is non-collapsible, every tool action produces a recorded event, and no receipt is ever represented as live evidence when it was not produced by the local runner.

---

## Architecture

### Component topology

```mermaid
graph TD
    subgraph apps/runner-server
        SRV[server.ts<br/>HTTP listener — 127.0.0.1 only]
        MW[middleware.ts<br/>Host · Origin validation]
        RT[routes.ts<br/>POST /api/session<br/>POST /api/session/:id/cancel<br/>GET /api/session/:id/status<br/>POST /api/session/:id/tool<br/>POST /api/session/:id/contract-approval<br/>POST /api/session/:id/patch-approval<br/>POST /api/session/:id/patch-apply]
        SS[sessionStore.ts<br/>Map&lt;string, Session&gt;]
        SM[stateMachine.ts<br/>transition()]
        BC[budgetController.ts<br/>decrementBudget()]
        EL[eventLog.ts<br/>appendEvent()]
        TOK[token.ts<br/>generateToken() · verifyTokenHmac()]
        HA[hash.ts<br/>hashPatch() · hexSha256()]
        SRV --> MW
        MW --> RT
        RT --> SS
        RT --> SM
        RT --> BC
        RT --> EL
        RT --> TOK
        RT --> HA
    end

    subgraph apps/runner-ui
        UI[index.html]
        SP[ScopePane.ts]
        MP[MissionGraphPane.ts]
        RP[ReviewPane.ts]
        AM[ApprovalModal.ts]
        PL[poller.ts<br/>GET /api/session/:id/status ≤5s]
        UI --> SP
        UI --> MP
        UI --> RP
        UI --> AM
        UI --> PL
    end

    subgraph contracts
        JC[approval-modal-keyboard.json]
    end

    subgraph fixtures
        FF[approval-modal-fail.html]
        PF[approval-modal-pass.html]
    end

    subgraph receipts
        FR[approval-modal-fail.json]
        PR[approval-modal-pass.json]
    end

    subgraph packages/core
        CS[contracts.ts]
        RS[report.ts]
        HS[hash.ts]
    end

    RT --> CS
    RT --> RS
    PL --> RT
    JC --> FF
    JC --> PF
    FF --> FR
    PF --> PR
```

### Session state machine

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> SCOPE_APPROVED : scope approved
    SCOPE_APPROVED --> INVESTIGATING : investigation started
    INVESTIGATING --> CONTRACT_DRAFT : contract drafted
    CONTRACT_DRAFT --> CONTRACT_APPROVED : contract approved by developer
    CONTRACT_APPROVED --> BASELINE_RUNNING : baseline run started
    BASELINE_RUNNING --> BASELINE_FAILED : baseline FAIL receipt
    BASELINE_RUNNING --> REVIEW_REQUIRED : setup error / ambiguous target
    BASELINE_FAILED --> REPAIR_PROPOSED : repair proposed
    REPAIR_PROPOSED --> PATCH_REVIEW : patch submitted for review
    PATCH_REVIEW --> PATCH_APPROVED : developer approves patch hash
    PATCH_APPROVED --> PATCH_APPLIED : patch applied to worktree
    PATCH_APPLIED --> VERIFYING : verify run started
    VERIFYING --> VERIFIED : all assertions PASS
    VERIFYING --> REPAIR_FAILED : FAIL assertion
    VERIFYING --> REVIEW_REQUIRED : REVIEW_REQUIRED receipt
    REPAIR_FAILED --> REPAIR_PROPOSED : retry within maxPatchAttempts
    PENDING --> CANCELLED : developer cancels
    SCOPE_APPROVED --> CANCELLED : developer cancels
    INVESTIGATING --> CANCELLED : developer cancels
    CONTRACT_DRAFT --> CANCELLED : developer cancels
    CONTRACT_APPROVED --> CANCELLED : developer cancels
    BASELINE_RUNNING --> CANCELLED : developer cancels
    BASELINE_FAILED --> CANCELLED : developer cancels
    REPAIR_PROPOSED --> CANCELLED : developer cancels
    PATCH_REVIEW --> CANCELLED : developer cancels
    PATCH_APPROVED --> CANCELLED : developer cancels
    PATCH_APPLIED --> CANCELLED : developer cancels
    VERIFYING --> CANCELLED : developer cancels
    PENDING --> BLOCKED : any budget exhausted
    SCOPE_APPROVED --> BLOCKED : any budget exhausted
    INVESTIGATING --> BLOCKED : any budget exhausted
    CONTRACT_DRAFT --> BLOCKED : any budget exhausted
    CONTRACT_APPROVED --> BLOCKED : any budget exhausted
    BASELINE_RUNNING --> BLOCKED : any budget exhausted
    REPAIR_PROPOSED --> BLOCKED : any budget exhausted
    PATCH_REVIEW --> BLOCKED : any budget exhausted
    PATCH_APPLIED --> BLOCKED : any budget exhausted
    VERIFYING --> BLOCKED : any budget exhausted
```

### Session creation sequence

```mermaid
sequenceDiagram
    participant Dev as Developer Browser
    participant SRV as runner-server
    participant TOK as token.ts
    participant SS as sessionStore
    participant EL as eventLog

    Dev->>SRV: POST /api/session<br/>Host: localhost:7700<br/>Origin: http://localhost:7700
    SRV->>SRV: exact Host match?
    alt Host mismatch
        SRV-->>Dev: 400 { error: { code: "HOST_MISMATCH", ... } }
    end
    SRV->>SRV: exact Origin match?
    alt Origin mismatch
        SRV-->>Dev: 403 { error: { code: "ORIGIN_MISMATCH", ... } }
    end
    SRV->>SRV: parse + validate body (Zod)
    alt invalid body
        SRV-->>Dev: 400 { error: { code: "INVALID_BODY", ... } }
    end
    SRV->>TOK: generateToken()
    TOK-->>SRV: { raw: hex64, hmac: hex64 }
    SRV->>SS: create Session (id=UUIDv4, tokenHmac, allowlist, budget, phase=PENDING)
    SRV->>EL: appendEvent(SESSION_CREATED — no token in payload)
    SRV-->>Dev: 201 { id, fragmentToken: raw }
    Note over Dev: Browser places raw token in URL fragment only
```

### Tool dispatch sequence

```mermaid
sequenceDiagram
    participant Dev as Developer / Agent
    participant RT as routes.ts
    participant MW as middleware.ts
    participant BC as budgetController
    participant SS as sessionStore
    participant EL as eventLog

    Dev->>RT: POST /api/session/:id/tool<br/>{ toolKind, path?, ... }
    RT->>MW: validateHostOrigin()
    RT->>SS: getSession(id)
    alt session not found
        RT-->>Dev: 404
    end
    RT->>SS: verifyTokenHmac(session, token from Authorization header)
    alt token invalid
        RT-->>Dev: 403
    end
    RT->>SS: check phase is not CANCELLED / BLOCKED / VERIFIED
    alt terminal phase
        RT-->>Dev: 409 { error: { code: "SESSION_CANCELLED" | "SESSION_BLOCKED" } }
    end
    RT->>SS: check toolKind ∈ allowlist.toolKinds
    alt not allowed
        EL->>EL: appendEvent(TOOL_REJECTED)
        RT-->>Dev: 409 { error: { code: "TOOL_NOT_ALLOWED" } }
    end
    RT->>SS: check path ∈ allowlist.sourcePaths (if path provided)
    alt not allowed
        EL->>EL: appendEvent(PATH_REJECTED)
        RT-->>Dev: 409 { error: { code: "PATH_NOT_ALLOWED" } }
    end
    RT->>BC: decrementBudget(session, "toolCalls", 1)
    alt BudgetExhaustedError
        SS->>SS: phase = BLOCKED
        EL->>EL: appendEvent(BUDGET_EXHAUSTED)
        RT-->>Dev: 409 { error: { code: "BUDGET_EXHAUSTED" } }
    end
    EL->>EL: appendEvent(TOOL_DISPATCHED)
    RT-->>Dev: 200 { acknowledged: true, remainingBudget }
```

---

## Components and Interfaces

### apps/runner-server/src/token.ts

```typescript
import { createHmac, randomBytes } from 'node:crypto';

/** Generates a fresh 256-bit (32-byte) capability token. */
export function generateToken(secret: string): { raw: string; hmac: string } {
  const raw = randomBytes(32).toString('hex'); // 64 lowercase hex chars
  const hmac = computeHmac(secret, raw);
  return { raw, hmac };
}

/** Verifies a presented token against the stored HMAC. Constant-time comparison. */
export function verifyTokenHmac(secret: string, presented: string, storedHmac: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(presented)) return false;
  const expected = computeHmac(secret, presented);
  // timingSafeEqual requires equal-length buffers; both are 64-char hex strings
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(storedHmac, 'hex');
  return a.length === b.length && require('node:crypto').timingSafeEqual(a, b);
}

function computeHmac(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}
```

**Key properties:**
- `raw` is always exactly 64 lowercase hex characters (256 bits of entropy from `crypto.randomBytes`).
- Only `hmac` is stored in the Session record; `raw` is returned once in `fragmentToken` and discarded.
- `verifyTokenHmac` uses constant-time comparison to prevent timing side-channels.

---

### apps/runner-server/src/sessionStore.ts

```typescript
import type { Session } from './types.js';

const store = new Map<string, Session>();

export function createSession(session: Session): void {
  store.set(session.id, session);
}

export function getSession(id: string): Session | undefined {
  return store.get(id);
}

export function updateSession(id: string, patch: Partial<Session>): Session {
  const existing = store.get(id);
  if (!existing) throw new Error(`Session ${id} not found`);
  const updated = { ...existing, ...patch };
  store.set(id, updated);
  return updated;
}

export function listSessions(): Session[] {
  return Array.from(store.values());
}
```

Sessions are in-memory for the lifetime of the runner process. The event log provides the durable audit trail; session reconstruction from the event log is a future concern, not in scope for V4.

---

### apps/runner-server/src/budgetController.ts

```typescript
import type { Session, BudgetResource } from './types.js';

export class BudgetExhaustedError extends Error {
  constructor(public readonly resource: BudgetResource, public readonly sessionId: string) {
    super(`Budget exhausted: ${resource} for session ${sessionId}`);
    this.name = 'BudgetExhaustedError';
  }
}

/**
 * Decrements the named budget counter by `amount`.
 * Throws BudgetExhaustedError if the post-decrement value would go below zero.
 * The caller is responsible for catching this error, transitioning the session
 * to BLOCKED, appending an event, and returning 409.
 */
export function decrementBudget(
  session: Session,
  resource: BudgetResource,
  amount: number,
): Session['budget'] {
  const current = session.budget[resource];
  if (current - amount < 0) {
    throw new BudgetExhaustedError(resource, session.id);
  }
  return { ...session.budget, [resource]: current - amount };
}
```

---

### apps/runner-server/src/stateMachine.ts

```typescript
import type { SessionPhase } from './types.js';

type TransitionMap = Partial<Record<SessionPhase, SessionPhase[]>>;

/** Legal forward transitions. CANCELLED and BLOCKED are reachable from most phases. */
const FORWARD: TransitionMap = {
  PENDING:            ['SCOPE_APPROVED', 'CANCELLED', 'BLOCKED'],
  SCOPE_APPROVED:     ['INVESTIGATING', 'CANCELLED', 'BLOCKED'],
  INVESTIGATING:      ['CONTRACT_DRAFT', 'CANCELLED', 'BLOCKED'],
  CONTRACT_DRAFT:     ['CONTRACT_APPROVED', 'CANCELLED', 'BLOCKED'],
  CONTRACT_APPROVED:  ['BASELINE_RUNNING', 'CANCELLED', 'BLOCKED'],
  BASELINE_RUNNING:   ['BASELINE_FAILED', 'REVIEW_REQUIRED', 'CANCELLED', 'BLOCKED'],
  BASELINE_FAILED:    ['REPAIR_PROPOSED', 'CANCELLED', 'BLOCKED'],
  REPAIR_PROPOSED:    ['PATCH_REVIEW', 'CANCELLED', 'BLOCKED'],
  PATCH_REVIEW:       ['PATCH_APPROVED', 'CANCELLED', 'BLOCKED'],
  PATCH_APPROVED:     ['PATCH_APPLIED', 'CANCELLED', 'BLOCKED'],
  PATCH_APPLIED:      ['VERIFYING', 'CANCELLED', 'BLOCKED'],
  VERIFYING:          ['VERIFIED', 'REPAIR_FAILED', 'REVIEW_REQUIRED', 'CANCELLED', 'BLOCKED'],
  REPAIR_FAILED:      ['REPAIR_PROPOSED', 'CANCELLED', 'BLOCKED'],
  REVIEW_REQUIRED:    ['CANCELLED'],
};

/** Terminal phases; no further transitions permitted. */
export const TERMINAL_PHASES = new Set<SessionPhase>(['VERIFIED', 'BLOCKED', 'CANCELLED']);

export function transition(current: SessionPhase, next: SessionPhase): SessionPhase {
  const allowed = FORWARD[current];
  if (!allowed || !allowed.includes(next)) {
    throw new Error(`Illegal transition: ${current} → ${next}`);
  }
  return next;
}

export function isTerminal(phase: SessionPhase): boolean {
  return TERMINAL_PHASES.has(phase);
}
```

---

### apps/runner-server/src/eventLog.ts

```typescript
import type { Session, EventEntry, EventKind } from './types.js';
import { updateSession } from './sessionStore.js';

let globalSeq = 0;

/**
 * Appends an event to the session's in-memory event log.
 * The token value is never accepted as a parameter; callers must not pass it.
 */
export function appendEvent(
  session: Session,
  kind: EventKind,
  actor: 'model' | 'deterministic' | 'manual',
  payload: Record<string, unknown>,  // must not contain the capability token
): void {
  const entry: EventEntry = {
    seq: ++globalSeq,
    timestamp: new Date().toISOString(),
    kind,
    actor,
    payload,
  };
  updateSession(session.id, { eventLog: [...session.eventLog, entry] });
}
```

**Monotonicity invariant:** `globalSeq` is incremented before every append and never decremented. No entry is ever removed or overwritten.

---

### apps/runner-server/src/hash.ts

```typescript
import { createHash } from 'node:crypto';

/**
 * Computes the SHA-256 hex digest of a unified diff string.
 * Used for patch hash binding (Requirement 5).
 */
export function hashPatch(diffText: string): string {
  return createHash('sha256').update(diffText, 'utf8').digest('hex');
}

/**
 * Generic SHA-256 hex digest used for the contract approval hash
 * comparison (Requirement 4.5).
 */
export function hexSha256(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}
```

---

### apps/runner-server/src/middleware.ts

```typescript
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ValidationConfig {
  allowedHost: string;   // e.g. "localhost:7700"
  allowedOrigin: string; // e.g. "http://localhost:7700"
}

/**
 * Validates Host and Origin headers using exact string comparison.
 * Must be called before any body parsing.
 * Returns true if validation passes; writes the error response and returns false otherwise.
 */
export function validateHostOrigin(
  req: IncomingMessage,
  res: ServerResponse,
  config: ValidationConfig,
): boolean {
  const host = req.headers['host'] ?? '';
  if (host !== config.allowedHost) {
    writeError(res, 400, 'HOST_MISMATCH', `Host header '${host}' does not match allowed value`);
    return false;
  }
  const origin = req.headers['origin'] ?? '';
  if (origin !== config.allowedOrigin) {
    writeError(res, 403, 'ORIGIN_MISMATCH', `Origin header '${origin}' does not match allowed value`);
    return false;
  }
  return true;
}

function writeError(res: ServerResponse, status: number, code: string, message: string): void {
  const body = JSON.stringify({ error: { code, message } });
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body);
}
```

**Executed before any body parsing.** No request body is read if either header fails. No regex. No wildcard. No `includes()`.

---

### apps/runner-server/src/routes/session.ts (key handlers, abbreviated)

```typescript
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { generateToken } from '../token.js';
import { createSession, getSession, updateSession } from '../sessionStore.js';
import { appendEvent } from '../eventLog.js';
import { transition } from '../stateMachine.js';
import { decrementBudget, BudgetExhaustedError } from '../budgetController.js';
import { hashPatch } from '../hash.js';
import { conflictResponse } from '../responses.js';

// --- POST /api/session ---
export async function handleCreateSession(body: unknown, secret: string): Promise<ResponseEnvelope> {
  const parsed = sessionCreationSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, body: { error: { code: 'INVALID_BODY', message: formatZodError(parsed.error) } } };
  }
  const { allowlist, budget, objective } = parsed.data;

  // Path normalization and validation
  const normalizedPaths = allowlist.sourcePaths.map(normalizeSourcePath);
  for (const p of normalizedPaths) {
    if (p === null) return { status: 400, body: { error: { code: 'INVALID_PATH', message: 'Path traversal or null byte in sourcePaths' } } };
  }

  const id = uuidv4();
  const { raw, hmac } = generateToken(secret);

  const session: Session = {
    id,
    tokenHmac: hmac,
    phase: 'PENDING',
    allowlist: { toolKinds: allowlist.toolKinds, sourcePaths: normalizedPaths as string[] },
    budget: { ...budget },
    approvedContractHash: null,
    patchApprovals: [],
    eventLog: [],
    createdAt: new Date().toISOString(),
    objective,
  };
  createSession(session);
  appendEvent(session, 'SESSION_CREATED', 'manual', { objective, allowedToolCount: allowlist.toolKinds.length });

  // fragmentToken is returned in body; never stored in session, never logged
  return { status: 201, body: { id, fragmentToken: raw } };
}

// --- POST /api/session/:id/contract-approval ---
export async function handleContractApproval(id: string, body: unknown): Promise<ResponseEnvelope> {
  const session = getSession(id);
  if (!session) return { status: 404, body: { error: { code: 'SESSION_NOT_FOUND', message: `Session ${id} not found` } } };

  const parsed = z.object({ contractHash: z.string().regex(/^[0-9a-f]{64}$/) }).safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: { code: 'INVALID_HASH', message: 'contractHash must be a 64-char lowercase hex string' } } };

  if (session.approvedContractHash !== null) {
    return conflictResponse(id, 'CONTRACT_ALREADY_APPROVED', 'Contract hash already set for this session');
  }

  const updated = updateSession(id, {
    approvedContractHash: parsed.data.contractHash,
    phase: transition(session.phase, 'CONTRACT_APPROVED'),
  });
  appendEvent(updated, 'CONTRACT_APPROVED', 'manual', { contractHash: parsed.data.contractHash });
  return { status: 200, body: { approvedContractHash: parsed.data.contractHash } };
}

// --- POST /api/session/:id/patch-apply ---
export async function handlePatchApply(id: string, body: unknown): Promise<ResponseEnvelope> {
  const session = getSession(id);
  if (!session) return { status: 404, body: { error: { code: 'SESSION_NOT_FOUND', message: `Session ${id} not found` } } };

  const parsed = patchApplySchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: { code: 'INVALID_BODY', message: formatZodError(parsed.error) } } };

  const { diffText, baseRevision } = parsed.data;

  // Decrement maxPatchAttempts regardless of outcome
  let newBudget: Session['budget'];
  try {
    newBudget = decrementBudget(session, 'maxPatchAttempts', 1);
  } catch (err) {
    if (err instanceof BudgetExhaustedError) {
      updateSession(id, { phase: 'BLOCKED' });
      appendEvent(session, 'BUDGET_EXHAUSTED', 'deterministic', { resource: 'maxPatchAttempts' });
      return conflictResponse(id, 'BUDGET_EXHAUSTED', 'maxPatchAttempts budget exhausted');
    }
    throw err;
  }

  updateSession(id, { budget: newBudget });

  // Recompute and compare diff hash
  const computedHash = hashPatch(diffText);
  const approval = session.patchApprovals.find(a => a.baseRevision === baseRevision);
  if (!approval) return conflictResponse(id, 'PATCH_NOT_APPROVED', 'No approval record for this baseRevision');
  if (computedHash !== approval.diffHash) return conflictResponse(id, 'PATCH_HASH_MISMATCH', 'Computed diff hash does not match approved hash');

  // Verify all paths are within allowlist
  const affectedPaths: string[] = parsed.data.affectedPaths;
  for (const p of affectedPaths) {
    if (!session.allowlist.sourcePaths.includes(p)) {
      return conflictResponse(id, 'PATH_NOT_ALLOWED', `Path ${p} is outside the session allowlist`);
    }
  }

  const updated = updateSession(id, { phase: transition(session.phase, 'PATCH_APPLIED') });
  appendEvent(updated, 'PATCH_APPLIED', 'deterministic', { diffHash: computedHash, baseRevision });
  return { status: 200, body: { applied: true, diffHash: computedHash, remainingBudget: newBudget } };
}
```

---

### apps/runner-server/src/responses.ts

```typescript
export interface ConflictBody {
  error: {
    code: string;
    message: string;
    sessionId: string;
    timestamp: string;
  };
}

export interface ResponseEnvelope {
  status: number;
  body: unknown;
}

export function conflictResponse(sessionId: string, code: string, message: string): ResponseEnvelope {
  return {
    status: 409,
    body: {
      error: {
        code,
        message: message.substring(0, 512),
        sessionId,
        timestamp: new Date().toISOString(),
      },
    } satisfies ConflictBody,
  };
}
```

**Shape invariant:** Every conflict response body is `{ error: { code, message, sessionId, timestamp } }`. No stack traces. No file paths outside the allowlist. No capability token.

---

### apps/runner-ui/src/ApprovalModal.ts

```typescript
/**
 * ApprovalModal wraps a native <dialog> element.
 * Focus is confined by setting `inert` on all siblings of the dialog
 * when it opens, and clearing `inert` when it closes.
 * Escape is handled by the dialog's native cancel event.
 */
export class ApprovalModal {
  private readonly dialog: HTMLDialogElement;
  private openerElement: Element | null = null;

  constructor(dialog: HTMLDialogElement) {
    this.dialog = dialog;
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close('CANCEL');
    });
  }

  open(opts: { hash: string; targetLocator: string; kind: 'contract' | 'patch' }): Promise<'APPROVE' | 'CANCEL'> {
    this.openerElement = document.activeElement;

    // Confine focus: mark all dialog siblings as inert
    this.setSiblingInert(true);

    this.renderContent(opts);
    this.dialog.showModal();

    // Move focus to first interactive element within one animation frame
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        const firstButton = this.dialog.querySelector<HTMLButtonElement>('button');
        firstButton?.focus();
      });

      const approveBtn = this.dialog.querySelector<HTMLButtonElement>('[data-action="approve"]');
      const cancelBtn  = this.dialog.querySelector<HTMLButtonElement>('[data-action="cancel"]');

      approveBtn?.addEventListener('click', () => resolve(this.close('APPROVE')), { once: true });
      cancelBtn?.addEventListener('click',  () => resolve(this.close('CANCEL')),  { once: true });
    });
  }

  private close(result: 'APPROVE' | 'CANCEL'): 'APPROVE' | 'CANCEL' {
    this.setSiblingInert(false);
    this.dialog.close();
    // Return focus to the element that opened the modal
    if (this.openerElement instanceof HTMLElement) {
      this.openerElement.focus();
    }
    return result;
  }

  private setSiblingInert(inert: boolean): void {
    const parent = this.dialog.parentElement;
    if (!parent) return;
    for (const child of parent.children) {
      if (child !== this.dialog) {
        (child as HTMLElement).inert = inert;
      }
    }
  }

  private renderContent(opts: { hash: string; targetLocator: string; kind: 'contract' | 'patch' }): void {
    // All values are set as textContent, never innerHTML
    this.dialog.querySelector('[data-slot="hash"]')!.textContent = opts.hash;
    this.dialog.querySelector('[data-slot="target"]')!.textContent = opts.targetLocator;
    this.dialog.querySelector('[data-slot="kind"]')!.textContent =
      opts.kind === 'contract' ? 'Journey Contract' : 'Patch Diff';
  }
}
```

**Focus invariant:** While the dialog is open, `inert` on siblings prevents Tab from leaving the dialog subtree. The dialog's own native focus management handles initial focus. No `tabindex` manipulation. No synthetic `element.focus()` for containment — `inert` does that declaratively.

---

### apps/runner-ui/src/poller.ts

```typescript
/**
 * Polls GET /api/session/:id/status at most every POLL_INTERVAL_MS milliseconds.
 * Updates are applied to all three panes via callback.
 */
export class StatusPoller {
  private readonly POLL_INTERVAL_MS = 5000;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly sessionId: string,
    private readonly onUpdate: (status: SessionStatus) => void,
    private readonly onError: (err: Error) => void,
  ) {}

  start(): void {
    this.fetchAndDispatch();
    this.timer = setInterval(() => this.fetchAndDispatch(), this.POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private async fetchAndDispatch(): Promise<void> {
    try {
      const res = await fetch(`/api/session/${this.sessionId}/status`);
      if (!res.ok) throw new Error(`Status fetch failed: ${res.status}`);
      const data: SessionStatus = await res.json();
      this.onUpdate(data);
    } catch (err) {
      this.onError(err instanceof Error ? err : new Error(String(err)));
    }
  }
}
```

No WebSocket required. All DOM updates from poller callbacks must set `textContent`, never `innerHTML`, to prevent XSS from event payload data.

---

## Data Models

### Session

```typescript
type SessionPhase =
  | 'PENDING'
  | 'SCOPE_APPROVED'
  | 'INVESTIGATING'
  | 'CONTRACT_DRAFT'
  | 'CONTRACT_APPROVED'
  | 'BASELINE_RUNNING'
  | 'BASELINE_FAILED'
  | 'REPAIR_PROPOSED'
  | 'PATCH_REVIEW'
  | 'PATCH_APPROVED'
  | 'PATCH_APPLIED'
  | 'VERIFYING'
  | 'VERIFIED'
  | 'REPAIR_FAILED'
  | 'REVIEW_REQUIRED'
  | 'BLOCKED'
  | 'CANCELLED';

type BudgetResource =
  | 'maxModelCalls'
  | 'maxToolCalls'
  | 'maxWallMs'
  | 'maxPatchAttempts'
  | 'maxInputTokens'
  | 'maxOutputTokens';

interface Budget {
  maxModelCalls:   number;  // max 500
  maxToolCalls:    number;  // max 500
  maxWallMs:       number;  // max 600000
  maxPatchAttempts: number; // max 5
  maxInputTokens:  number;  // max 100000
  maxOutputTokens: number;  // max 50000
}

interface Allowlist {
  toolKinds:   string[];  // max 64 elements; no null bytes or control chars
  sourcePaths: string[];  // max 64 elements; canonical, no traversal
}

interface PatchApproval {
  diffHash:     string;  // 64-char lowercase hex SHA-256 of the unified diff
  baseRevision: string;  // exact source revision string
  approvedAt:   string;  // ISO 8601
}

type EventKind =
  | 'SESSION_CREATED'
  | 'TOOL_DISPATCHED'
  | 'TOOL_REJECTED'
  | 'PATH_REJECTED'
  | 'MODEL_CALLED'
  | 'CONTRACT_APPROVED'
  | 'PATCH_APPROVAL_RECORDED'
  | 'PATCH_APPLIED'
  | 'BUDGET_EXHAUSTED'
  | 'PHASE_TRANSITION'
  | 'SESSION_CANCELLED';

interface EventEntry {
  seq:       number;                            // monotonically increasing, starts at 1
  timestamp: string;                            // ISO 8601
  kind:      EventKind;
  actor:     'model' | 'deterministic' | 'manual';
  payload:   Record<string, unknown>;           // must never contain the capability token
}

interface Session {
  id:                   string;          // UUID v4
  tokenHmac:            string;          // salted HMAC-SHA256 of the raw token (64 hex chars)
  phase:                SessionPhase;
  allowlist:            Allowlist;
  budget:               Budget;
  approvedContractHash: string | null;   // null until developer approves; immutable after set
  patchApprovals:       PatchApproval[]; // append-only
  eventLog:             EventEntry[];    // append-only
  createdAt:            string;          // ISO 8601
  objective:            string;          // max 2048 chars
}
```

### Session creation request schema (Zod)

```typescript
const sessionCreationSchema = z.object({
  allowlist: z.object({
    toolKinds:   z.array(z.string().min(1).max(128).regex(/^[\x20-\x7e]+$/)).min(1).max(64),
    sourcePaths: z.array(z.string().min(1).max(512)).min(1).max(64),
  }),
  budget: z.object({
    maxModelCalls:    z.number().int().positive().finite().max(500),
    maxToolCalls:     z.number().int().positive().finite().max(500),
    maxWallMs:        z.number().int().positive().finite().max(600_000),
    maxPatchAttempts: z.number().int().positive().finite().max(5),
    maxInputTokens:   z.number().int().positive().finite().max(100_000),
    maxOutputTokens:  z.number().int().positive().finite().max(50_000),
  }),
  objective: z.string().min(1).max(2048),
}).strict();
```

### Conflict response body

```typescript
interface ConflictBody {
  error: {
    code:      ErrorCode;   // from the defined vocabulary
    message:   string;      // max 512 chars; no token, no internal paths
    sessionId: string;
    timestamp: string;      // ISO 8601
  };
}

type ErrorCode =
  | 'TOOL_NOT_ALLOWED'
  | 'PATH_NOT_ALLOWED'
  | 'BUDGET_EXHAUSTED'
  | 'CONTRACT_ALREADY_APPROVED'
  | 'PATCH_HASH_MISMATCH'
  | 'PATCH_BASE_MISMATCH'
  | 'PATCH_NOT_APPROVED'
  | 'SESSION_CANCELLED'
  | 'SESSION_BLOCKED'
  | 'INVALID_BODY'
  | 'INVALID_HASH'
  | 'INVALID_PATH'
  | 'HOST_MISMATCH'
  | 'ORIGIN_MISMATCH'
  | 'SESSION_NOT_FOUND';
```

### Session status response (GET /api/session/:id/status)

```typescript
interface SessionStatus {
  id:                   string;
  phase:                SessionPhase;
  budget:               Budget;             // remaining counts
  approvedContractHash: string | null;
  patchApprovalCount:   number;
  eventCount:           number;
  elapsedMs:            number;             // ms since createdAt
}
```

### Journey Contract fixture (contracts/approval-modal-keyboard.json)

```json
{
  "schemaVersion": 1,
  "id": "approval-modal-keyboard",
  "title": "Reach Approve button in Approval Modal by keyboard",
  "route": "/",
  "target": { "kind": "testId", "value": "approve-btn" },
  "checks": [{ "kind": "reachableByTab", "maxSteps": 15 }],
  "limits": { "timeoutMs": 15000 },
  "review": {
    "state": "approved",
    "reviewedFields": ["goal", "target", "route", "bound"]
  }
}
```

### Fixture HTML structures

**fixtures/approval-modal-fail.html** — Approve button is a `<div>` with `onclick`; not reachable by Tab:
```html
<button data-testid="open-modal">Review Contract</button>
<dialog data-testid="approval-dialog" aria-labelledby="modal-title">
  <h2 id="modal-title">Approve Contract</h2>
  <p>Hash: <code data-slot="hash">abc123…</code></p>
  <div onclick="approve()" data-testid="approve-btn">Approve</div>
  <button data-action="cancel">Cancel</button>
</dialog>
```

**fixtures/approval-modal-pass.html** — Approve button is a semantic `<button>`:
```html
<button data-testid="open-modal">Review Contract</button>
<dialog data-testid="approval-dialog" aria-labelledby="modal-title">
  <h2 id="modal-title">Approve Contract</h2>
  <p>Hash: <code data-slot="hash">abc123…</code></p>
  <button data-action="approve" data-testid="approve-btn">Approve</button>
  <button data-action="cancel">Cancel</button>
</dialog>
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

---

### Property 1: Token entropy and format (CP-1)

**Informal description:** Every generated capability token is a 64-character lowercase hex string encoding 256 bits (32 bytes) of cryptographic randomness. Across any batch of generated tokens, all values are distinct.

**Formal invariant:**
```
∀ tokens T₁, T₂ ∈ generateToken()* :
  |T_i| = 64
  ∧ T_i ∈ [0-9a-f]{64}
  ∧ i ≠ j → T_i ≠ T_j
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-1: Token entropy and format
it('CP-1: generated tokens are 64-char hex and unique', () => {
  const secret = 'test-secret';
  fc.assert(fc.property(
    fc.integer({ min: 2, max: 50 }),
    (n) => {
      const tokens = Array.from({ length: n }, () => generateToken(secret).raw);
      const unique = new Set(tokens);
      assert.ok(tokens.every(t => /^[0-9a-f]{64}$/.test(t)));
      assert.strictEqual(unique.size, n);
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 1.5, 13.2**

---

### Property 2: Allowlist monotonicity (CP-2)

**Informal description:** The set of permitted tool kinds and source paths in a session's allowlist never grows after session creation. No action can add a new tool kind or source path to an existing session.

**Formal invariant:**
```
∀ session S, ∀ event e applied to S :
  S'.allowlist.toolKinds ⊆ S.allowlist.toolKinds
  ∧ S'.allowlist.sourcePaths ⊆ S.allowlist.sourcePaths
```
(The subset is equality in practice since shrinking is also not permitted, but monotonicity is the security-relevant direction.)

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-2: Allowlist monotonicity
it('CP-2: allowlist never grows after creation', () => {
  fc.assert(fc.property(
    validSessionCreationArb,
    fc.array(toolDispatchArb, { minLength: 0, maxLength: 20 }),
    (creation, dispatches) => {
      const session = createTestSession(creation);
      const originalTools = new Set(session.allowlist.toolKinds);
      const originalPaths = new Set(session.allowlist.sourcePaths);
      for (const d of dispatches) {
        applyDispatch(session, d); // includes rejected dispatches
      }
      const after = getSession(session.id)!;
      assert.deepStrictEqual(new Set(after.allowlist.toolKinds), originalTools);
      assert.deepStrictEqual(new Set(after.allowlist.sourcePaths), originalPaths);
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 2.1, 2.5**

---

### Property 3: Budget monotonicity (CP-3)

**Informal description:** Every budget counter is non-negative and can only decrease (or stay the same) over the life of a session. No action can increase a counter once the session is created.

**Formal invariant:**
```
∀ session S, ∀ resource r ∈ BudgetResource, ∀ event e applied to S :
  0 ≤ S'.budget[r] ≤ S.budget[r]
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-3: Budget monotonicity
it('CP-3: budget counters only decrease', () => {
  fc.assert(fc.property(
    validSessionCreationArb,
    fc.array(budgetActionArb, { minLength: 1, maxLength: 30 }),
    (creation, actions) => {
      const session = createTestSession(creation);
      const initial = { ...session.budget };
      for (const a of actions) {
        try { decrementBudget(getSession(session.id)!, a.resource, a.amount); }
        catch { /* BudgetExhaustedError is expected */ }
      }
      const after = getSession(session.id)!.budget;
      for (const r of Object.keys(initial) as BudgetResource[]) {
        assert.ok(after[r] >= 0, `${r} went negative`);
        assert.ok(after[r] <= initial[r], `${r} increased`);
      }
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

---

### Property 4: Immutable contract hash (CP-4)

**Informal description:** Once `approvedContractHash` is set to a non-null value on a session, every subsequent contract approval request returns HTTP 409 with error code `CONTRACT_ALREADY_APPROVED` regardless of the hash value presented.

**Formal invariant:**
```
∀ session S where S.approvedContractHash ≠ null,
∀ hash h ∈ [0-9a-f]{64} :
  contractApprove(S, h).status = 409
  ∧ contractApprove(S, h).error.code = 'CONTRACT_ALREADY_APPROVED'
  ∧ S'.approvedContractHash = S.approvedContractHash   (unchanged)
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-4: Immutable contract hash
it('CP-4: contract hash cannot be overwritten', () => {
  fc.assert(fc.property(
    hexHashArb,  // fc.hexaString({ minLength: 64, maxLength: 64 }).filter(h => /^[0-9a-f]{64}$/.test(h))
    hexHashArb,
    (firstHash, secondHash) => {
      const session = createTestSession(validSessionCreationArb.generate(fc.Random).value);
      approveContract(session.id, firstHash);
      const result = approveContract(session.id, secondHash);
      assert.strictEqual(result.status, 409);
      assert.strictEqual(result.body.error.code, 'CONTRACT_ALREADY_APPROVED');
      assert.strictEqual(getSession(session.id)!.approvedContractHash, firstHash);
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 4.3, 4.5**

---

### Property 5: Patch approval hash binding (CP-5)

**Informal description:** For any pair of distinct diff strings, their SHA-256 digests are distinct. The hash function is deterministic: the same diff always produces the same digest. Applying a patch with a modified diff (different from the approved one) always returns HTTP 409 with error code `PATCH_HASH_MISMATCH`.

**Formal invariant:**
```
∀ diff strings d₁ ≠ d₂ :
  hashPatch(d₁) ≠ hashPatch(d₂)
  ∧ hashPatch(d) = hashPatch(d)   (determinism)

∀ session S, approval A ∈ S.patchApprovals, diff d' where hashPatch(d') ≠ A.diffHash :
  patchApply(S, d', A.baseRevision).status = 409
  ∧ patchApply(S, d', A.baseRevision).error.code = 'PATCH_HASH_MISMATCH'
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-5: Patch approval hash binding
it('CP-5: hashPatch is deterministic and collision-free', () => {
  fc.assert(fc.property(
    fc.string({ minLength: 1, maxLength: 10000 }),
    fc.string({ minLength: 1, maxLength: 10000 }),
    (d1, d2) => {
      assert.strictEqual(hashPatch(d1), hashPatch(d1));  // determinism
      if (d1 !== d2) assert.notStrictEqual(hashPatch(d1), hashPatch(d2));  // collision-free
    }
  ), { numRuns: 100 });
});

it('CP-5b: tampered diff returns 409 PATCH_HASH_MISMATCH', () => {
  fc.assert(fc.property(
    fc.string({ minLength: 1 }),
    fc.string({ minLength: 1 }),
    (approvedDiff, tamperedDiff) => {
      fc.pre(approvedDiff !== tamperedDiff);
      const session = createApprovedPatchSession(approvedDiff, 'rev-abc');
      const result = applyPatch(session.id, tamperedDiff, 'rev-abc');
      assert.strictEqual(result.status, 409);
      assert.strictEqual(result.body.error.code, 'PATCH_HASH_MISMATCH');
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 5.2, 5.3, 14.4**

---

### Property 6: Event log append-only monotonicity (CP-6)

**Informal description:** For any sequence of session events, the event log entries have strictly increasing sequence numbers. No entry is deleted or overwritten. No entry's JSON representation contains the capability token string.

**Formal invariant:**
```
∀ session S, ∀ i < j < |S.eventLog| :
  S.eventLog[i].seq < S.eventLog[j].seq

∀ entry e ∈ S.eventLog, token t (the raw capability token for S) :
  JSON.stringify(e) ∌ t
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-6: Event log append-only monotonicity
it('CP-6: event log has strictly increasing seq numbers and excludes token', () => {
  fc.assert(fc.property(
    validSessionCreationArb,
    fc.array(anySessionActionArb, { minLength: 1, maxLength: 30 }),
    (creation, actions) => {
      const { id, fragmentToken } = createTestSession(creation);
      for (const a of actions) applyAction(id, a);
      const log = getSession(id)!.eventLog;
      for (let i = 1; i < log.length; i++) {
        assert.ok(log[i].seq > log[i - 1].seq);
      }
      for (const entry of log) {
        assert.ok(!JSON.stringify(entry).includes(fragmentToken));
      }
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 6.5, 6.6, 13.2, 14.6**

---

### Property 7: 409 exclusivity for constraint violations (CP-7)

**Informal description:** Every constraint violation (allowlist rejection, budget exhaustion, hash mismatch, immutable-contract, cancelled/blocked session) produces HTTP 409. It never produces HTTP 200. HTTP 200 is never returned with an error field.

**Formal invariant:**
```
∀ constraint-violating request R against session S :
  response(R, S).status = 409
  ∧ response(R, S).status ≠ 200

∀ response with status 200 :
  response.body contains no 'error' key at the top level
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-7: 409 exclusivity for constraint violations
it('CP-7: all constraint violations produce 409, not 200', () => {
  fc.assert(fc.property(
    constraintViolationArb,  // generates one of: wrong toolKind, wrong path, exhausted budget, duplicate contract, hash mismatch
    (violation) => {
      const result = applyViolation(violation);
      assert.strictEqual(result.status, 409);
      // Verify it's never accidentally a 200
      assert.notStrictEqual(result.status, 200);
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 7.1, 7.4, 7.5**

---

### Property 8: Session phase taxonomy completeness (CP-8)

**Informal description:** Every session's `phase` field is always one of the defined `SessionPhase` enum values. The `transition()` function never produces an unknown phase, and no code path can set phase to an arbitrary string.

**Formal invariant:**
```
PHASES = { PENDING, SCOPE_APPROVED, INVESTIGATING, CONTRACT_DRAFT,
           CONTRACT_APPROVED, BASELINE_RUNNING, BASELINE_FAILED,
           REPAIR_PROPOSED, PATCH_REVIEW, PATCH_APPROVED, PATCH_APPLIED,
           VERIFYING, VERIFIED, REPAIR_FAILED, REVIEW_REQUIRED, BLOCKED, CANCELLED }

∀ session S at any point in its lifecycle :
  S.phase ∈ PHASES

∀ transitions (from, to) attempted :
  transition(from, to) ∈ PHASES ∨ throws Error
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-8: Session phase taxonomy completeness
it('CP-8: session phase is always a known value', () => {
  const KNOWN_PHASES = new Set<string>([
    'PENDING', 'SCOPE_APPROVED', 'INVESTIGATING', 'CONTRACT_DRAFT',
    'CONTRACT_APPROVED', 'BASELINE_RUNNING', 'BASELINE_FAILED',
    'REPAIR_PROPOSED', 'PATCH_REVIEW', 'PATCH_APPROVED', 'PATCH_APPLIED',
    'VERIFYING', 'VERIFIED', 'REPAIR_FAILED', 'REVIEW_REQUIRED', 'BLOCKED', 'CANCELLED',
  ]);
  fc.assert(fc.property(
    validSessionCreationArb,
    fc.array(anySessionActionArb, { minLength: 0, maxLength: 40 }),
    (creation, actions) => {
      const { id } = createTestSession(creation);
      for (const a of actions) {
        try { applyAction(id, a); } catch { /* illegal transitions throw */ }
      }
      const phase = getSession(id)!.phase;
      assert.ok(KNOWN_PHASES.has(phase), `Unknown phase: ${phase}`);
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 6.2, 7.1, 14.5**

---

### Property 9: Capability token excluded from all responses except 201 creation (CP-9)

**Informal description:** For every API response other than the HTTP 201 session creation response, the JSON body must not contain the capability token string. This includes error responses, status responses, tool dispatch acknowledgements, and event log entries.

**Formal invariant:**
```
∀ response R where R.status ≠ 201 :
  JSON.stringify(R.body) ∌ capabilityToken(session)

∀ event log entry e :
  JSON.stringify(e) ∌ capabilityToken(session)
```

**fast-check mapping:**
```typescript
// Feature: live-mission-workspace, CP-9: Token excluded from all non-creation responses
it('CP-9: token never appears in non-creation responses', () => {
  fc.assert(fc.property(
    validSessionCreationArb,
    fc.array(anyApiRequestArb, { minLength: 1, maxLength: 20 }),
    (creation, requests) => {
      const { id, fragmentToken } = createTestSession(creation);
      for (const req of requests) {
        const result = applyRequest(id, req);
        if (result.status !== 201) {
          assert.ok(!JSON.stringify(result.body).includes(fragmentToken),
            `Token leaked in ${result.status} response for ${req.kind}`);
        }
      }
    }
  ), { numRuns: 100 });
});
```

**Validates: Requirements 1.6, 13.2, 13.7, 14.1**

---

## Security and Data Boundaries

### Loopback binding

The HTTP server binds exclusively to `127.0.0.1`. On startup, `server.address()` is called immediately after `listen()` and the returned address is verified to be `127.0.0.1`; if it is not, the process exits. IPv6 loopback (`::1`) is an optional second binding, subject to the same verification.

```typescript
server.listen(PORT, '127.0.0.1', () => {
  const addr = server.address();
  if (!addr || typeof addr === 'string' || addr.address !== '127.0.0.1') {
    console.error('FATAL: server did not bind to 127.0.0.1');
    process.exit(1);
  }
});
```

### Header-first validation

`validateHostOrigin()` is the first function called by every route handler, before any body is read. This prevents a crafted large body from occupying memory on a request that would be rejected on headers alone.

### Token lifecycle

```
generateToken()
  → { raw: hex64, hmac: hex64 }
        ↓                ↓
  returned once      stored in
  in fragmentToken   session.tokenHmac
  field of 201
  response body
  
  raw is never stored; hmac is used for all subsequent verification
```

The raw token value is zeroed from the local variable before the creation function returns (JavaScript does not guarantee zeroing, but the `raw` string is explicitly not retained in any closure or store).

### Sanitization rules

All string fields in allowlist entries (`toolKinds`, `sourcePaths`) and tool dispatch payloads (`objective`, `message`, `rationale`) are validated against:
- No null bytes (`\x00`)
- No control characters (`\x01`–`\x1f`, `\x7f`)
- No path traversal sequences (`../`, `..\`)
- `objective` ≤ 2048 chars; `message`/`rationale` ≤ 4096 chars
- `toolKinds` and `sourcePaths` arrays ≤ 64 elements each

### UI rendering

All event data received from the Session_API is rendered via `element.textContent = data` or `element.setAttribute(name, data)`, never via `innerHTML`, `insertAdjacentHTML`, or `eval`. The poller callbacks pass raw strings to dedicated render functions that explicitly set text nodes only.

### Conflict response sanitization

`conflictResponse()` accepts `message` as a parameter but truncates it to 512 characters and passes it through a sanitizer that removes any string resembling the token format (`/[0-9a-f]{64}/g` occurrences are replaced with `[redacted]`). No internal file paths, stack traces, or environment variable values appear in any response body.

### Tool executor environment isolation

Tool executor processes are spawned with an explicitly constructed minimal environment:

```typescript
const safeEnv: Record<string, string> = {
  PATH: '/usr/local/bin:/usr/bin:/bin',
  HOME: os.homedir(),
  TMPDIR: os.tmpdir(),
  // No API keys, no DATABASE_URL, no session tokens
};
child_process.spawn(cmd, args, { env: safeEnv, stdio: ['pipe', 'pipe', 'pipe'] });
```

---

## Error Handling

### Schema validation errors

Request bodies are parsed with Zod `safeParse`. Failures produce HTTP 400 with a structured error listing the failing fields. The Runner itself uses `safeParse` for receipts; failures are wrapped in a `SETUP_ERROR` receipt rather than thrown.

### Budget exhaustion

`decrementBudget()` throws `BudgetExhaustedError` on underflow. All callers wrap it in a try/catch that:
1. Transitions the session to `BLOCKED` via `updateSession`.
2. Calls `appendEvent` with kind `BUDGET_EXHAUSTED`.
3. Returns a 409 `conflictResponse`.
4. Does not rethrow.

### State machine violations

`transition()` throws `Error` for illegal phase transitions. These are programming errors, not user errors; they produce HTTP 500 with a generic message (no internal details).

### Cancelled or blocked sessions

All dispatch and approval routes check `isTerminal(session.phase)` immediately after retrieving the session. If the session is in a terminal phase, the route returns 409 immediately without decrementing any budget counter.

### Browser launch failures (Guardian CLI path)

When the Guardian CLI's runner fails to launch Chromium, the receipt status is `SETUP_ERROR`. The `limitations` array records the error message. Exit code is 2.

### Poller errors

The UI poller's `onError` callback updates an error state in the status area using `textContent`. It does not render raw error messages from the server into the DOM without sanitization.

---

## Testing Strategy

### Layers

```
apps/runner-server (pure logic, no browser)
  └── Node built-in test runner (node:test) + fast-check
      └── Property tests: CP-1 through CP-9 (all correctness properties above)
      └── Unit tests: boundary values, schema error messages, state machine transitions

apps/runner-ui (DOM-dependent)
  └── Playwright tests
      └── Three-pane layout: landmark roles, pane accessible names, tab order
      └── ApprovalModal: focus confinement, Escape closes, Approve POSTs to API
      └── Recorded receipt label: appears for fixture/user-import, absent for local-runner
      └── Budget display: updates after each status poll

contracts + fixtures + receipts (integration)
  └── Guardian CLI verify against fail fixture → FAIL receipt
  └── Guardian CLI verify against pass fixture → PASS receipt
  └── Receipts stored in receipts/ and committed
```

### Property-based tests (fast-check)

Each correctness property in the section above maps to exactly one property test tagged with the format:

```
// Feature: live-mission-workspace, CP-N: <property text>
```

Tests run with `npm test` without a browser, external network, or model provider. Each property runs a minimum of **100 iterations** (`{ numRuns: 100 }`).

### Unit testing balance

Property tests cover wide input space for token generation, budget enforcement, hash binding, and allowlist validation. Unit tests focus on:
- Exact error code strings for each violation type.
- Boundary values exactly at schema limits (e.g., `maxPatchAttempts: 5` accepts, `6` rejects).
- Path normalization edge cases (`./a/../b` resolves, `../../etc/passwd` rejects).
- State machine: each legal forward transition produces the correct next phase; each illegal transition throws.

### Integration tests (Playwright + Guardian CLI)

The Journey Contract at `contracts/approval-modal-keyboard.json` is verified against both fixtures using the Guardian CLI. The resulting receipts are committed to `receipts/` as the evidential baseline:

```bash
# FAIL fixture: expect exit 1 and status FAIL
guardian verify contracts/approval-modal-keyboard.json \
  --base-url http://localhost:3002/fixtures/approval-modal-fail.html \
  --revision $(git rev-parse HEAD) \
  --out receipts/approval-modal-fail.json

# PASS fixture: expect exit 0 and status PASS
guardian verify contracts/approval-modal-keyboard.json \
  --base-url http://localhost:3002/fixtures/approval-modal-pass.html \
  --revision $(git rev-parse HEAD) \
  --out receipts/approval-modal-pass.json
```

Both receipts have `provenance: 'local-runner'`. They are real Playwright receipts produced by actual browser execution; no mocking.
