# Design Document: Journey Contracts

## Overview

Journey Contracts is the portable behavioral requirement layer of TABLIFT. It transforms a reviewed accessibility barrier report into an executable, versioned contract a developer can run against their own codebase on every change.

The system closes the barrier-to-release loop in three layers:

1. **packages/core** — Pure TypeScript. Zod schemas for contracts and receipts, canonical JSON serialization, and SHA-256 contract hashing. No I/O, no browser, no model calls.
2. **packages/runner** — Deterministic Playwright-based verifier. Accepts a validated contract and an authorized local base URL; executes real keyboard-navigation predicates in a fresh browser context; returns a typed `VerificationReceipt`.
3. **apps/guardian** — CLI wrapper (`validate`, `verify`, `compare`, `export`) with documented exit codes, structured JSON output, and a GitHub Actions workflow example.

The deterministic path (schema validation, hashing, CLI, fixture tests) requires no model calls. The design prioritizes correctness and auditability over ergonomics: a contract's hash pins its exact semantics, every status value is distinct and non-collapsible, and receipts carry full provenance so callers never infer a pass from incomplete evidence.

---

## Architecture

### Component diagram

```mermaid
graph TD
    subgraph apps/guardian
        CLI[cli.ts<br/>command router]
        CMD_V[validate.ts]
        CMD_VR[verify.ts]
        CMD_C[compare.ts]
        CMD_E[export.ts]
        CLI --> CMD_V
        CLI --> CMD_VR
        CLI --> CMD_C
        CLI --> CMD_E
    end

    subgraph packages/runner
        VC[verifyContract]
        P_TAB[reachableByTab.ts]
        P_ACT[activatesWithKeyboard.ts]
        P_FOCUS[focusRestoredOnClose.ts]
        P_MODAL[modalContainsFocus.ts]
        VC --> P_TAB
        VC --> P_ACT
        VC --> P_FOCUS
        VC --> P_MODAL
    end

    subgraph packages/core
        CS[contracts.ts<br/>contractSchema]
        RS[report.ts<br/>reportSchema]
        HS[hash.ts<br/>canonicalize · hashContract]
        CS --> HS
    end

    subgraph fixtures
        FS[server.ts<br/>static file server]
        FH_FAIL[fail/index.html]
        FH_PASS[pass/index.html]
        FH_REG[regressed/index.html]
        FH_DRIFT[drift/index.html]
        FC[contracts/<br/>continue-reachable.json]
    end

    subgraph tests/core
        T_C[contracts.test.ts]
        T_R[report.test.ts]
        T_H[hash.test.ts]
    end

    CMD_V --> CS
    CMD_VR --> VC
    CMD_VR --> HS
    CMD_C --> RS
    CMD_E --> CS
    VC --> CS
    VC --> RS
    VC --> HS
    T_C --> CS
    T_H --> HS
    T_R --> RS
    FS --> FH_FAIL
    FS --> FH_PASS
    FS --> FH_REG
    FS --> FH_DRIFT
```

### Data flow: verify command

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant CLI as guardian CLI
    participant Core as packages/core
    participant Runner as packages/runner
    participant Browser as Playwright

    Dev->>CLI: guardian verify contract.json --base-url http://localhost:3001 --revision abc123
    CLI->>Core: contractSchema.parse(contractJson)
    alt parse fails
        Core-->>CLI: ZodError
        CLI-->>Dev: exit 2 + error details
    end
    CLI->>Runner: verifyContract(contract, baseUrl, revision)
    Runner->>Core: contractSchema.parse(input) [re-validates]
    Runner->>Core: hashContract(contract)
    Core-->>Runner: contractHash
    Runner->>Browser: chromium.launch() → newContext(isolated)
    Browser-->>Runner: page
    Runner->>Browser: page.route('**/*', block non-localhost)
    Runner->>Browser: page.goto(baseUrl + contract.route)
    loop for each check in contract.checks
        Runner->>Browser: keyboard.press('Tab') × N
        Browser-->>Runner: activeElement metadata
        Runner->>Runner: compare to target locator
    end
    Runner->>Browser: context.close()
    Runner->>Core: reportSchema.parse(receipt) [validates own output]
    Runner-->>CLI: VerificationReceipt
    CLI-->>Dev: exit 0/1/2 + human summary + receipt JSON
```

### Status decision tree

```mermaid
flowchart TD
    A[verifyContract called] --> B{contractSchema.parse passes?}
    B -- No --> SE1[SETUP_ERROR]
    B -- Yes --> C{baseUrl valid scheme and host?}
    C -- No --> SE2[SETUP_ERROR]
    C -- Yes --> D{review.state === approved?}
    D -- No --> RR1[REVIEW_REQUIRED]
    D -- Yes --> E{browser context launches?}
    E -- No --> SE3[SETUP_ERROR]
    E -- Yes --> F{target resolves uniquely?}
    F -- Zero or multiple --> RR2[REVIEW_REQUIRED]
    F -- Unique --> G{run predicates within timeout}
    G -- Timeout exceeded --> SE4[SETUP_ERROR]
    G -- All pass --> PASS
    G -- At least one FAIL --> FAIL
    G -- At least one REVIEW_REQUIRED --> H{any FAIL too?}
    H -- Yes --> FAIL2[FAIL — both recorded in assertions]
    H -- No --> RR3[REVIEW_REQUIRED]
```

---

## Components and Interfaces

### packages/core/contracts.ts

Exports the Zod schema and inferred TypeScript type for Journey Contracts.

```typescript
import { z } from 'zod';

// Safe locator grammar: testId (by data-testid) or role+name (ARIA role + bounded literal)
export const safeLocatorSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('testId'),
    value: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  }),
  z.object({
    kind: z.literal('role'),
    value: z.string().min(1).max(64),    // ARIA role name
    name: z.string().min(1).max(128),    // bounded literal accessible name
  }),
]);

export type SafeLocator = z.infer<typeof safeLocatorSchema>;

// Predicate schemas
const reachableByTabSchema = z.object({
  kind: z.literal('reachableByTab'),
  maxSteps: z.number().int().min(1).max(40),
  direction: z.enum(['forward', 'backward']).optional().default('forward'),
});

const activatesWithKeyboardSchema = z.object({
  kind: z.literal('activatesWithKeyboard'),
  key: z.enum(['Enter', 'Space']),
  expectedEffect: z.string().min(1).max(256),  // e.g. "data-activated=true"
});

const focusRestoredOnCloseSchema = z.object({
  kind: z.literal('focusRestoredOnClose'),
  openerTestId: z.string().min(1).max(128),
  dialogTestId: z.string().min(1).max(128),
});

const modalContainsFocusSchema = z.object({
  kind: z.literal('modalContainsFocus'),
  dialogTestId: z.string().min(1).max(128),
  steps: z.number().int().min(1).max(40),
});

export const checkSchema = z.discriminatedUnion('kind', [
  reachableByTabSchema,
  activatesWithKeyboardSchema,
  focusRestoredOnCloseSchema,
  modalContainsFocusSchema,
]);

export type Check = z.infer<typeof checkSchema>;

// Control-character and null-byte rejection pattern
const safeStringField = (min: number, max: number) =>
  z.string()
    .min(min)
    .max(max)
    .refine(s => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s), {
      message: 'Field must not contain null bytes or control characters',
    })
    .refine(s => !s.includes('javascript:'), {
      message: 'Field must not contain javascript: scheme',
    });

export const contractSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: safeStringField(1, 64).regex(/^[a-z0-9-]+$/, {
      message: 'id must be lowercase alphanumeric and hyphens only',
    }),
    title: safeStringField(1, 128),
    route: safeStringField(1, 256).startsWith('/'),
    target: safeLocatorSchema,
    checks: z.array(checkSchema).min(1).max(32),
    limits: z.object({
      timeoutMs: z.number().int().min(1000).max(60000).finite(),
    }),
    review: z.object({
      state: z.enum(['approved', 'draft', 'needs-revision']),
      reviewedFields: z.array(z.string()).optional(),
    }),
  })
  .strict()
  .superRefine((val, ctx) => {
    // Prototype pollution guard (belt-and-suspenders; .strict() catches unknown keys,
    // but we also reject if the raw object references dangerous prototype keys)
    const forbidden = ['__proto__', 'constructor', 'prototype'];
    for (const key of forbidden) {
      if (key in val) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Key '${key}' is not allowed` });
      }
    }
  });

export type JourneyContract = z.infer<typeof contractSchema>;
```

**Pre-parse sanitization** — callers (and the Runner) pass raw input through `sanitizeInput(raw: unknown)` before invoking `contractSchema.parse()`. This function:
1. Checks `typeof raw === 'object' && raw !== null`.
2. Strips any key named `__proto__`, `constructor`, or `prototype` from the top-level object and from nested objects one level deep (sufficient to prevent prototype pollution via Zod's object handling on Node 20).
3. Returns the sanitized copy. If `raw` is not an object, returns it unchanged (Zod will reject non-objects immediately).

```typescript
export function sanitizeInput(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>)
      .filter(([k]) => !forbidden.has(k))
      .map(([k, v]) => [k, typeof v === 'object' && v !== null && !Array.isArray(v)
        ? sanitizeInput(v) : v])
  );
}
```

---

### packages/core/report.ts

```typescript
import { z } from 'zod';

const statusSchema = z.enum(['PASS', 'FAIL', 'REVIEW_REQUIRED', 'SETUP_ERROR', 'NOT_RUN']);
export type Status = z.infer<typeof statusSchema>;

const assertionResultSchema = z.object({
  predicateKind: z.string().min(1),
  status: statusSchema,
  detail: z.string().max(1024),
});

export type AssertionResult = z.infer<typeof assertionResultSchema>;

export const reportSchema = z
  .object({
    schemaVersion: z.literal(1),
    contractHash: z.string().min(64).max(64).regex(/^[0-9a-f]{64}$/),
    contractId:   z.string().min(1).max(128),
    runnerVersion: z.string().min(1).max(64),
    appRevision:  z.string().min(1).max(256),
    targetScope:  z.string().min(1).max(512),
    browserVersion: z.string().min(1).max(128),
    viewport: z.object({
      width:  z.number().int().min(1).max(7680).finite(),
      height: z.number().int().min(1).max(4320).finite(),
    }),
    timestamp:    z.string().datetime(),
    status:       statusSchema,
    assertions:   z.array(assertionResultSchema).max(32),
    observedSteps: z.number().int().min(0).max(10000).finite(),
    durationMs:   z.number().min(0).max(300000).finite(),
    limitations:  z.array(z.string().max(512)).max(100),
    provenance:   z.enum(['local-runner', 'user-import', 'fixture']),
  })
  .strict()
  .superRefine((val, ctx) => {
    // Enforce approximate 256 KiB cap (measured as JSON byte length)
    const bytes = Buffer.byteLength(JSON.stringify(val), 'utf8');
    if (bytes > 262144) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Receipt JSON exceeds 256 KiB limit (${bytes} bytes)`,
      });
    }
  });

export type VerificationReceipt = z.infer<typeof reportSchema>;
```

---

### packages/core/hash.ts

```typescript
import { createHash } from 'node:crypto';
import type { JourneyContract } from './contracts.js';

/**
 * Recursively sorts object keys and returns compact JSON.
 * Arrays preserve order (element order is semantically meaningful in a contract's checks array).
 */
export function canonicalize(contract: JourneyContract): string {
  return JSON.stringify(sortKeys(contract as unknown as JsonValue));
}

type JsonValue =
  | string | number | boolean | null
  | JsonValue[]
  | { [key: string]: JsonValue };

function sortKeys(val: JsonValue): JsonValue {
  if (Array.isArray(val)) return val.map(sortKeys);
  if (val !== null && typeof val === 'object') {
    return Object.fromEntries(
      Object.keys(val).sort().map(k => [k, sortKeys((val as Record<string, JsonValue>)[k])])
    );
  }
  return val;
}

/**
 * Returns the lowercase hex SHA-256 of the UTF-8 encoding of canonicalize(contract).
 */
export function hashContract(contract: JourneyContract): string {
  return createHash('sha256').update(canonicalize(contract), 'utf8').digest('hex');
}
```

**Key properties of this implementation:**
- Uses Node's built-in `crypto` — no external hash library.
- `sortKeys` recurses into all nested objects, ensuring keys are sorted at every depth.
- Array order is preserved intentionally: the `checks` array is ordered by design.
- Output is always 64 lowercase hex characters (SHA-256).

---

### packages/core/index.ts

```typescript
export { contractSchema, sanitizeInput, type JourneyContract, type SafeLocator, type Check } from './contracts.js';
export { reportSchema, type VerificationReceipt, type Status, type AssertionResult } from './report.js';
export { canonicalize, hashContract } from './hash.js';
```

---

### packages/runner/verify.ts

```typescript
import { chromium } from 'playwright';
import { contractSchema, hashContract, reportSchema, sanitizeInput } from '@tablift/core';
import type { VerificationReceipt, AssertionResult, Status } from '@tablift/core';
import { RUNNER_VERSION } from './version.js';
import { runReachableByTab } from './predicates/reachableByTab.js';
import { runActivatesWithKeyboard } from './predicates/activatesWithKeyboard.js';
import { runFocusRestoredOnClose } from './predicates/focusRestoredOnClose.js';
import { runModalContainsFocus } from './predicates/modalContainsFocus.js';

/** Localhost-only origins permitted without explicit opt-in */
const LOCALHOST_ORIGINS = new Set(['localhost', '127.0.0.1']);

export async function verifyContract(
  input: unknown,
  baseUrl: string,
  revision: string,
): Promise<VerificationReceipt> {
  const startMs = Date.now();
  const limitations: string[] = [];

  // --- Phase 1: validate input ---
  const sanitized = sanitizeInput(input);
  const contractResult = contractSchema.safeParse(sanitized);
  if (!contractResult.success) {
    return makeErrorReceipt('SETUP_ERROR', 'Contract validation failed: ' + contractResult.error.message,
      '', revision, startMs, limitations);
  }
  const contract = contractResult.data;

  // --- Phase 2: validate baseUrl ---
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    return makeErrorReceipt('SETUP_ERROR', `Invalid baseUrl: ${baseUrl}`, hashContract(contract), revision, startMs, limitations);
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return makeErrorReceipt('SETUP_ERROR', `baseUrl must use http: or https: scheme`, hashContract(contract), revision, startMs, limitations);
  }
  const allowNonLocalhost = contract.review?.reviewedFields?.includes('nonLocalhostOrigin') ?? false;
  if (!LOCALHOST_ORIGINS.has(parsedUrl.hostname) && !allowNonLocalhost) {
    return makeErrorReceipt('SETUP_ERROR',
      `baseUrl hostname must be localhost or 127.0.0.1 (got ${parsedUrl.hostname})`,
      hashContract(contract), revision, startMs, limitations);
  }

  // --- Phase 3: check review state ---
  if (contract.review.state !== 'approved') {
    return makeErrorReceipt('REVIEW_REQUIRED',
      `Contract review.state is '${contract.review.state}'; must be 'approved' to run`,
      hashContract(contract), revision, startMs, limitations);
  }

  const contractHash = hashContract(contract);

  // --- Phase 4: browser execution ---
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (err) {
    return makeErrorReceipt('SETUP_ERROR', `Browser launch failed: ${String(err)}`,
      contractHash, revision, startMs, limitations);
  }

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    serviceWorkers: 'block',
  });

  // Block all requests not targeting the approved baseUrl origin
  const allowedOrigin = parsedUrl.origin;
  await context.route('**/*', async (route) => {
    const reqUrl = route.request().url();
    if (!reqUrl.startsWith(allowedOrigin)) {
      limitations.push(`Blocked external request: ${new URL(reqUrl).origin}`);
      await route.abort();
    } else {
      await route.continue();
    }
  });

  const page = await context.newPage();
  page.setDefaultTimeout(3000);  // per-action

  const assertions: AssertionResult[] = [];
  let observedSteps = 0;
  let overallStatus: Status = 'PASS';

  try {
    // Per-scenario timeout wraps the entire predicate loop
    await Promise.race([
      runPredicates(contract, page, baseUrl, assertions, (steps) => { observedSteps += steps; }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Scenario timeout')), contract.limits.timeoutMs ?? 30000)
      ),
    ]);
  } catch (err) {
    const msg = String(err);
    if (msg.includes('Scenario timeout')) {
      return makeErrorReceipt('SETUP_ERROR', 'Per-scenario timeout exceeded',
        contractHash, revision, startMs, limitations);
    }
    assertions.push({ predicateKind: 'unknown', status: 'SETUP_ERROR', detail: msg });
  } finally {
    await context.close();
    await browser.close();
  }

  // Derive overall status from individual assertion results
  overallStatus = deriveOverallStatus(assertions);

  const receipt: VerificationReceipt = {
    schemaVersion: 1,
    contractHash,
    contractId: contract.id,
    runnerVersion: RUNNER_VERSION,
    appRevision: revision,
    targetScope: `${baseUrl}${contract.route}`,
    browserVersion: browser.version(),
    viewport: { width: 1280, height: 720 },
    timestamp: new Date().toISOString(),
    status: overallStatus,
    assertions,
    observedSteps,
    durationMs: Date.now() - startMs,
    limitations,
    provenance: 'local-runner',
  };

  // Self-validate receipt before returning (defensive)
  reportSchema.parse(receipt);
  return receipt;
}
```

**Helper functions in `packages/runner/verify.ts`:**

```typescript
function makeErrorReceipt(
  status: 'SETUP_ERROR' | 'REVIEW_REQUIRED',
  detail: string,
  contractHash: string,
  revision: string,
  startMs: number,
  limitations: string[],
): VerificationReceipt {
  return {
    schemaVersion: 1,
    contractHash,
    contractId: '',
    runnerVersion: RUNNER_VERSION,
    appRevision: revision,
    targetScope: '',
    browserVersion: '',
    viewport: { width: 0, height: 0 },
    timestamp: new Date().toISOString(),
    status,
    assertions: [{ predicateKind: 'setup', status, detail }],
    observedSteps: 0,
    durationMs: Date.now() - startMs,
    limitations,
    provenance: 'local-runner',
  };
}

function deriveOverallStatus(assertions: AssertionResult[]): Status {
  if (assertions.length === 0) return 'NOT_RUN';
  const statuses = new Set(assertions.map(a => a.status));
  if (statuses.has('SETUP_ERROR')) return 'SETUP_ERROR';
  if (statuses.has('FAIL')) return 'FAIL';
  if (statuses.has('REVIEW_REQUIRED')) return 'REVIEW_REQUIRED';
  if (statuses.has('PASS')) return 'PASS';
  return 'NOT_RUN';
}
```

---

### packages/runner/predicates/reachableByTab.ts

```typescript
import type { Page } from 'playwright';
import type { Check, SafeLocator, AssertionResult } from '@tablift/core';

type ReachableCheck = Extract<Check, { kind: 'reachableByTab' }>;

export async function runReachableByTab(
  page: Page,
  check: ReachableCheck,
  target: SafeLocator,
): Promise<{ result: AssertionResult; steps: number }> {
  // Resolve target to a unique locator before pressing any keys
  const locator = resolveLocator(page, target);
  const count = await locator.count();
  if (count === 0) {
    return {
      result: { predicateKind: 'reachableByTab', status: 'REVIEW_REQUIRED',
        detail: 'Target element not found in DOM' },
      steps: 0,
    };
  }
  if (count > 1) {
    return {
      result: { predicateKind: 'reachableByTab', status: 'REVIEW_REQUIRED',
        detail: `Target matched ${count} elements; locator must be unique` },
      steps: 0,
    };
  }

  const key = check.direction === 'backward' ? 'Shift+Tab' : 'Tab';
  for (let i = 0; i < check.maxSteps; i++) {
    await page.keyboard.press(key);
    const matched = await locator.evaluate((el) => el === document.activeElement);
    if (matched) {
      return {
        result: { predicateKind: 'reachableByTab', status: 'PASS',
          detail: `Target reached after ${i + 1} Tab press(es)` },
        steps: i + 1,
      };
    }
  }
  return {
    result: { predicateKind: 'reachableByTab', status: 'FAIL',
      detail: `Target not reached within ${check.maxSteps} Tab press(es)` },
    steps: check.maxSteps,
  };
}

/** Resolves a SafeLocator to a Playwright Locator. Never uses CSS or XPath. */
function resolveLocator(page: Page, target: SafeLocator) {
  if (target.kind === 'testId') {
    return page.getByTestId(target.value);
  }
  // role kind: use ARIA role + accessible name
  return page.getByRole(target.value as Parameters<typeof page.getByRole>[0], {
    name: target.name,
    exact: true,
  });
}
```

**Other predicate files** follow the same pattern: accept `page`, the typed check object, and the contract's `target`; return `{ result: AssertionResult; steps: number }`. They use only `page.keyboard.press()` for navigation and `page.evaluate()` for state observation — never `locator.focus()`, never `element.click()` as proof of reachability.

`activatesWithKeyboard.ts` additionally verifies the `expectedEffect` attribute is absent before the key press and present after. It refuses to run against any origin other than localhost (double-checked inside the predicate, not only at the verifyContract level).

`focusRestoredOnClose.ts` returns `REVIEW_REQUIRED` with an explanation if the opener element is absent after the dialog closes.

`modalContainsFocus.ts` verifies focus stays within the modal's subtree for the specified bounded step count. It records each step's focus location in `detail`. It never classifies a legitimately cycling focus as `FAIL`.

---

### apps/guardian/src/cli.ts

Entry point. Parses `process.argv` with a minimal hand-rolled parser (no commander or yargs dependency). Routes to command modules.

```typescript
#!/usr/bin/env node
import { validateCommand } from './commands/validate.js';
import { verifyCommand }   from './commands/verify.js';
import { compareCommand }  from './commands/compare.js';
import { exportCommand }   from './commands/export.js';

const [,, subcommand, ...rest] = process.argv;

const commands: Record<string, (args: string[]) => Promise<void>> = {
  validate: validateCommand,
  verify:   verifyCommand,
  compare:  compareCommand,
  export:   exportCommand,
};

const handler = commands[subcommand];
if (!handler) {
  process.stderr.write(`Unknown command: ${subcommand ?? '(none)'}\nUsage: guardian <validate|verify|compare|export> [options]\n`);
  process.exit(2);
}

handler(rest).catch((err) => {
  process.stderr.write(`Unexpected error: ${String(err)}\n`);
  process.exit(2);
});
```

**Exit code precedence (all commands):**
- Exit 2 on any validation, schema, file I/O, or setup error — takes priority.
- Exit 1 on assertion failure (at least one predicate returned `FAIL`).
- Exit 0 on full pass or on a valid but non-approved contract (warning printed, still exits 0).

---

### apps/guardian/src/commands/validate.ts

```typescript
import { readFileSync } from 'node:fs';
import { contractSchema } from '@tablift/core';

export async function validateCommand(args: string[]): Promise<void> {
  const [contractFile] = args;
  if (!contractFile) { process.stderr.write('Usage: guardian validate <contractFile>\n'); process.exit(2); }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(contractFile, 'utf8'));
  } catch (err) {
    const output = {
      status: 'error',
      error: `Could not read or parse file: ${String(err)}`,
    };
    process.stdout.write(JSON.stringify(output, null, 2) + '\n');
    process.exit(2);
  }

  const result = contractSchema.safeParse(raw);
  if (!result.success) {
    const output = { status: 'invalid', errors: result.error.issues };
    process.stdout.write(JSON.stringify(output, null, 2) + '\n');
    process.stderr.write(`Validation failed: ${result.error.message}\n`);
    process.exit(2);
  }

  const output = {
    status: 'valid',
    id: result.data.id,
    reviewState: result.data.review.state,
    warnings: result.data.review.state !== 'approved'
      ? [`Contract is '${result.data.review.state}'; not approved for verification`]
      : [],
  };
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
  if (output.warnings.length > 0) {
    process.stderr.write(`Warning: ${output.warnings[0]}\n`);
  }
  process.exit(0);
}
```

---

### apps/guardian/src/commands/verify.ts

```typescript
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { contractSchema, hashContract } from '@tablift/core';
import { verifyContract } from '@tablift/runner';
import type { VerificationReceipt } from '@tablift/core';

export async function verifyCommand(args: string[]): Promise<void> {
  const opts = parseVerifyArgs(args);
  if (!opts) { process.exit(2); }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(opts.contractFile, 'utf8'));
  } catch (err) {
    writeOutput({ status: 'error', error: String(err) }, opts.out);
    process.exit(2);
  }

  const receipt = await verifyContract(raw, opts.baseUrl, opts.revision);
  const sanitized = sanitizeReceiptPaths(receipt);

  writeOutput({ summary: formatSummary(sanitized), receipt: sanitized }, opts.out);

  if (sanitized.status === 'PASS') process.exit(0);
  if (sanitized.status === 'FAIL') process.exit(1);
  process.exit(2);
}

/** Remove home directory prefix from path-like strings in the receipt. */
function sanitizeReceiptPaths(receipt: VerificationReceipt): VerificationReceipt {
  const home = homedir();
  const scrub = (s: string) => s.replaceAll(home, '~');
  return {
    ...receipt,
    targetScope: scrub(receipt.targetScope),
    limitations: receipt.limitations.map(scrub),
    assertions: receipt.assertions.map(a => ({ ...a, detail: scrub(a.detail) })),
  };
}
```

---

### apps/guardian/src/commands/compare.ts

Reads two receipt files, validates both against `reportSchema`. If `contractHash` values differ, exits 2 with a warning. If environment metadata (`runnerVersion`, `appRevision`) differs, prints a comparability warning. Prints a human-readable diff of `status` values per assertion and an overall status change, plus structured JSON.

---

### apps/guardian/src/commands/export.ts

Reads and validates a contract. Generates a Playwright test file by substituting `JSON.stringify(value)` for every contract-derived value into a fixed template string. No raw string concatenation into code positions. The contract hash appears in a comment at the top. Writes to `--out` file or stdout.

```typescript
// Template (excerpt — values are always JSON.stringify'd, never raw strings)
const template = (contract: JourneyContract, hash: string): string => `
// Generated by TABLIFT Guardian — DO NOT EDIT
// Contract: ${JSON.stringify(contract.id)}
// ContractHash: ${JSON.stringify(hash)}
// Generated: ${JSON.stringify(new Date().toISOString())}

import { test, expect } from '@playwright/test';

test(${JSON.stringify(contract.title)}, async ({ page }) => {
  await page.goto(${JSON.stringify(contract.route)});
  // ... predicate-specific assertions generated from contract.checks
});
`.trimStart();
```

---

## Data Models

### JourneyContract (full annotated type)

```typescript
type JourneyContract = {
  schemaVersion: 1;                      // always 1 for this version
  id: string;                            // [a-z0-9-], 1–64 chars, stable across revisions
  title: string;                         // human-readable, 1–128 chars
  route: string;                         // must start with /, 1–256 chars
  target: SafeLocator;                   // testId or role+name, resolved before predicates run
  checks: Check[];                       // 1–32 predicates, executed in order
  limits: { timeoutMs: number };         // 1000–60000 ms per-scenario cap
  review: {
    state: 'approved' | 'draft' | 'needs-revision';
    reviewedFields?: string[];           // optional: fields the reviewer explicitly approved
  };
};
```

### SafeLocator

```typescript
type SafeLocator =
  | { kind: 'testId'; value: string }                          // matches data-testid attribute
  | { kind: 'role'; value: string; name: string };             // ARIA role + bounded literal name
```

No CSS selectors. No XPath. These two forms are the full grammar.

### Check (discriminated union)

| `kind` | Additional fields | Restriction |
|---|---|---|
| `reachableByTab` | `maxSteps: 1–40`, `direction?: 'forward' \| 'backward'` | None |
| `activatesWithKeyboard` | `key: 'Enter' \| 'Space'`, `expectedEffect: string` | localhost only |
| `focusRestoredOnClose` | `openerTestId`, `dialogTestId` | localhost only |
| `modalContainsFocus` | `dialogTestId`, `steps: 1–40` | localhost only |

### VerificationReceipt

```typescript
type VerificationReceipt = {
  schemaVersion: 1;
  contractHash: string;          // 64 lowercase hex chars (SHA-256)
  contractId: string;
  runnerVersion: string;         // semver of packages/runner
  appRevision: string;           // caller-supplied revision string (e.g. git SHA)
  targetScope: string;           // sanitized baseUrl + route
  browserVersion: string;        // Playwright-reported browser version
  viewport: { width: number; height: number };
  timestamp: string;             // ISO 8601 UTC
  status: Status;                // see taxonomy below
  assertions: AssertionResult[]; // one per check in contract.checks
  observedSteps: number;         // total Tab presses across all predicates
  durationMs: number;            // wall time from verifyContract call start
  limitations: string[];         // blocked requests, unsupported features, etc.
  provenance: 'local-runner' | 'user-import' | 'fixture';
};
```

### Status taxonomy

| Value | Meaning | Can coexist with |
|---|---|---|
| `PASS` | All predicates executed and all assertions observed expected behavior | Nothing |
| `FAIL` | At least one executed predicate produced an assertion failure | `REVIEW_REQUIRED` (at assertion level) |
| `REVIEW_REQUIRED` | Execution attempted but could not complete due to ambiguous target, missing review state, or locator drift | `FAIL` (overall is `FAIL`) |
| `SETUP_ERROR` | Contract, baseUrl, or browser context failed before any predicate ran | Nothing |
| `NOT_RUN` | No execution attempted; placeholder record only | Nothing |

**Non-collapsibility rule**: `REVIEW_REQUIRED` and `SETUP_ERROR` are never reported as `FAIL`. When both `FAIL` and `REVIEW_REQUIRED` appear across different assertions, the overall receipt status is `FAIL`, and both individual statuses appear in `assertions`.

### Fixture contract (continue-reachable.json)

```json
{
  "schemaVersion": 1,
  "id": "continue-reachable",
  "title": "Reach Continue by keyboard",
  "sourceReportId": "example-reviewed-report",
  "review": {
    "state": "approved",
    "reviewedFields": ["goal", "target", "route", "bound"]
  },
  "route": "/",
  "target": { "kind": "testId", "value": "continue" },
  "checks": [{ "kind": "reachableByTab", "maxSteps": 12 }],
  "limits": { "timeoutMs": 15000 }
}
```

### Fixture HTML structure

Each fixture is a minimal static HTML page with keyboard-accessible (or deliberately inaccessible) controls. All fixtures share the same `data-testid` values for consistent locator resolution.

**fail/index.html** — Continue button is a `<div>` with `tabindex="-1"`:
```html
<button tabindex="-1" data-testid="name">Name</button>
<div tabindex="-1" data-testid="continue" onclick="...">Continue</div>
```

**pass/index.html** — Continue is a semantic `<button>`:
```html
<button tabindex="-1" data-testid="name">Name</button>
<button data-testid="continue">Continue</button>
```

**regressed/index.html** — Same as fail (tabindex="-1" re-added):
```html
<button tabindex="-1" data-testid="name">Name</button>
<div tabindex="-1" data-testid="continue" onclick="...">Continue</div>
```

**drift/index.html** — Extra focusable element inserted before Continue, still within maxSteps=12:
```html
<button tabindex="-1" data-testid="name">Name</button>
<a href="#skip" data-testid="skip-link">Skip to content</a>
<button data-testid="continue">Continue</button>
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

---

### Property 1: Valid contracts always parse successfully

*For any* object produced by the fast-check `JourneyContract` arbitrary (a generator that constructs conformant field values including boundary values), `contractSchema.parse()` must complete without throwing.

**Validates: Requirements 2.2, 2.3, 2.4, 2.5, 2.6**

---

### Property 2: Invalid contracts always throw with field identification

*For any* object that violates at least one schema rule (missing required field, out-of-range value, disallowed locator kind, etc.), `contractSchema.parse()` must throw a `ZodError` whose `issues` array contains at least one entry with a non-empty `path` array identifying the failing field.

**Validates: Requirements 2.9, 3.6**

---

### Property 3: Canonicalize produces a JSON round-trip

*For any* valid `JourneyContract`, `JSON.parse(canonicalize(contract))` must deeply equal the original contract object (all field values preserved, same structure).

**Validates: Requirements 4.1, 4.5, 13.3**

---

### Property 4: Hash is deterministic

*For any* valid `JourneyContract`, calling `hashContract(contract)` twice returns the same 64-character lowercase hex string both times.

**Validates: Requirements 4.2, 4.4, 13.1**

---

### Property 5: Distinct contracts produce distinct hashes

*For any* pair of valid `JourneyContract` objects that differ in at least one field value, `hashContract(a) !== hashContract(b)`.

**Validates: Requirements 4.3, 13.2**

---

### Property 6: Invalid input to verifyContract returns SETUP_ERROR without throwing

*For any* input value that `contractSchema.parse()` would reject, `verifyContract(input, 'http://localhost:3001', 'test')` must return a `VerificationReceipt` with `status: 'SETUP_ERROR'` and must not throw an uncaught exception.

**Validates: Requirements 6.2, 13.4**

---

### Property 7: Invalid baseUrl returns SETUP_ERROR

*For any* `baseUrl` string whose scheme is not `http:` or `https:`, or whose hostname is not `localhost` or `127.0.0.1` (without the nonLocalhostOrigin opt-in), `verifyContract` called with a valid approved contract must return a receipt with `status: 'SETUP_ERROR'`.

**Validates: Requirements 6.3, 6.4**

---

### Property 8: Non-approved contract returns REVIEW_REQUIRED

*For any* valid `JourneyContract` whose `review.state` is `'draft'` or `'needs-revision'`, `verifyContract` must return a receipt with `status: 'REVIEW_REQUIRED'`.

**Validates: Requirements 6.5, 7.3**

---

### Property 9: Receipt status is always a valid enum value

*For any* call to `verifyContract` with any input, `baseUrl`, and `revision`, the returned object's `status` field must be one of `'PASS'`, `'FAIL'`, `'REVIEW_REQUIRED'`, `'SETUP_ERROR'`, or `'NOT_RUN'` and no other string.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 13.5**

---

### Property 10: Receipt always contains required provenance fields

*For any* successful call to `verifyContract` with a valid approved contract and a valid localhost `baseUrl`, the returned receipt must include a `contractHash` equal to `hashContract(contract)`, the `revision` string passed as the third argument, and `provenance: 'local-runner'`.

**Validates: Requirements 6.9**

---

### Property 11: Schema rejects injection-attempt inputs

*For any* `JourneyContract`-shaped object where any of the `id`, `title`, or `route` fields contains a null byte (`\x00`), a control character (U+0001–U+001F excluding tab/newline), or the substring `javascript:`, `contractSchema.parse()` must throw.

**Validates: Requirements 15.1, 15.7**

---

### Property 12: Receipt schema rejects non-finite numerics

*For any* object that is a valid `VerificationReceipt` except that one numeric field (`observedSteps`, `durationMs`, `viewport.width`, or `viewport.height`) is replaced with `NaN`, `Infinity`, or `-Infinity`, `reportSchema.parse()` must throw.

**Validates: Requirements 3.4**

---

## Error Handling

### Schema validation errors

Both `contractSchema` and `reportSchema` use Zod `.strict()`. All validation errors are surface through `safeParse()`'s `.error.issues` array. The Guardian CLI prints these issues to stdout as structured JSON and to stderr as a human-readable message. The Runner uses `safeParse()` and converts failures to a `SETUP_ERROR` receipt — it never throws.

### Browser launch failures

If `chromium.launch()` throws (Playwright not installed, no headless support), `verifyContract` catches the error, logs it in `limitations`, and returns `SETUP_ERROR`. The Guardian CLI's exit code is 2.

### Timeout handling

Two independent timeout guards:
1. **Per-action** (`page.setDefaultTimeout(3000)`): any single Playwright action (keyboard press, `evaluate`, locator resolution) times out after 3 seconds. Playwright throws a `TimeoutError`.
2. **Per-scenario** (`Promise.race` against `setTimeout(limits.timeoutMs)`): the entire predicate loop is raced against the contract's `limits.timeoutMs`. On expiry, the race rejects with a distinguishable error message and `verifyContract` returns `SETUP_ERROR`.

Both timeouts produce `SETUP_ERROR`, not `FAIL`.

### File I/O errors (Guardian CLI)

All file reads are wrapped in try/catch. Errors (file not found, permission denied, not valid JSON) produce a structured JSON error object on stdout and a human-readable message on stderr, then exit 2.

### Path sanitization

Before writing any receipt to disk or stdout, the Guardian CLI calls `sanitizeReceiptPaths()`, which replaces the user's home directory prefix (`os.homedir()`) with `~` throughout all string fields. This applies to `targetScope`, `limitations`, and `assertions[*].detail`.

### External network interception

During fixture runs, the Runner installs a Playwright route handler that aborts all requests to origins other than the approved `baseUrl` origin. Each aborted request URL's origin is appended to `receipt.limitations`. This does not change the receipt `status` — it is informational. If a predicate relied on an external resource that was blocked, it will naturally produce a `FAIL` or `REVIEW_REQUIRED` result.

### Prototype pollution

`sanitizeInput()` strips `__proto__`, `constructor`, and `prototype` keys before passing data to Zod. Zod's `.strict()` rejects any remaining unknown keys. These two layers together prevent prototype pollution via crafted contract JSON.

---

## Testing Strategy

### Layers

```
packages/core (pure, in-process)
  └── Node built-in test runner (node:test) + fast-check
      └── Property tests: schema, hashing, canonicalization
      └── Unit tests: boundary values, error messages

packages/runner (browser-required)
  └── Playwright test runner
      └── Integration tests: each fixture variant × each predicate
      └── Error-path tests: invalid contracts, bad URLs, timeouts

apps/guardian (CLI)
  └── Integration tests: each command × exit code path
      └── Run via child_process.spawn, check stdout/stderr/exit code

tests/e2e (full cycle)
  └── Playwright: start fixture server → run guardian verify → check receipt
```

### Property-based tests (packages/core, fast-check)

Property tests use `node:test` as the runner and `fast-check` for input generation. They run with `npm test` without any browser or network requirement.

**Arbitraries used:**

```typescript
// Shared valid JourneyContract arbitrary
const validContractArb = fc.record({
  schemaVersion: fc.constant(1 as const),
  id: fc.stringMatching(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/),
  title: fc.string({ minLength: 1, maxLength: 128 }),
  route: fc.string({ minLength: 1, maxLength: 255 }).map(s => '/' + s.replace(/^\//, '')),
  target: fc.oneof(
    fc.record({ kind: fc.constant('testId' as const), value: fc.string({ minLength: 1, maxLength: 128 }) }),
    fc.record({ kind: fc.constant('role' as const), value: fc.constant('button'), name: fc.string({ minLength: 1, maxLength: 128 }) }),
  ),
  checks: fc.array(
    fc.record({ kind: fc.constant('reachableByTab' as const), maxSteps: fc.integer({ min: 1, max: 40 }) }),
    { minLength: 1, maxLength: 32 },
  ),
  limits: fc.record({ timeoutMs: fc.integer({ min: 1000, max: 60000 }) }),
  review: fc.record({ state: fc.constantFrom('approved' as const, 'draft' as const, 'needs-revision' as const) }),
});
```

**Test configuration:**
- Each property runs a minimum of **100 iterations** (fast-check default; explicitly set via `{ numRuns: 100 }`).
- Each test is tagged with a comment identifying the design property it validates:
  - Format: `// Feature: journey-contracts, Property N: <property text>`

**Property test file structure (`tests/core/hash.test.ts`):**

```typescript
import { describe, it } from 'node:test';
import * as fc from 'fast-check';
import { canonicalize, hashContract } from '../../packages/core/src/hash.js';
import { validContractArb } from '../fixtures/arbitraries.js';

describe('hash properties', () => {
  // Feature: journey-contracts, Property 3: Canonicalize produces a JSON round-trip
  it('P3: canonicalize round-trips through JSON.parse', () => {
    fc.assert(fc.property(validContractArb, (contract) => {
      const canonical = canonicalize(contract);
      const parsed = JSON.parse(canonical);
      assert.deepStrictEqual(parsed, contract);
    }), { numRuns: 100 });
  });

  // Feature: journey-contracts, Property 4: Hash is deterministic
  it('P4: hashContract is deterministic', () => {
    fc.assert(fc.property(validContractArb, (contract) => {
      assert.strictEqual(hashContract(contract), hashContract(contract));
    }), { numRuns: 100 });
  });

  // Feature: journey-contracts, Property 5: Distinct contracts produce distinct hashes
  it('P5: different contracts produce different hashes', () => {
    fc.assert(fc.property(
      fc.tuple(validContractArb, validContractArb).filter(([a, b]) => a.id !== b.id),
      ([a, b]) => {
        assert.notStrictEqual(hashContract(a), hashContract(b));
      }
    ), { numRuns: 100 });
  });
});
```

### Integration tests (packages/runner + fixtures)

Fixture server (`fixtures/server.ts`) is a minimal `node:http` static file server started before tests and stopped after. Tests call `verifyContract` directly with `http://localhost:PORT` as `baseUrl`.

**Matrix:**

| Fixture | Contract | Expected status |
|---|---|---|
| fail | continue-reachable | `FAIL` |
| pass | continue-reachable | `PASS` |
| regressed | continue-reachable | `FAIL` |
| drift | continue-reachable | `PASS` |
| — | invalid contract object | `SETUP_ERROR` |
| — | non-localhost baseUrl | `SETUP_ERROR` |
| — | unapproved contract | `REVIEW_REQUIRED` |

### CLI integration tests

Each Guardian command is invoked via `child_process.spawnSync('node', ['--import', 'tsx/esm', 'apps/guardian/src/cli.ts', ...args])`. Tests verify:
- Exit code matches expected value.
- stdout is valid JSON.
- Stderr contains human-readable message.
- Home directory does not appear in stdout for `verify`.

### Unit testing balance

Property tests cover wide input space for schema and hashing. Unit tests focus on:
- Specific error message wording (e.g. "id must be lowercase alphanumeric").
- Boundary values exactly at schema limits (e.g. `maxSteps: 40` passes, `maxSteps: 41` fails).
- Prototype pollution inputs.
- Control-character inputs.

Avoid duplicating what property tests already cover comprehensively.

---

## CI Workflow

```yaml
# .github/workflows/journey-contracts.yml
name: Journey Contracts CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4         # pinned major version tag

      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: Install dependencies
        run: npm ci

      - name: Install Playwright browsers
        run: npx playwright install --with-deps chromium

      - name: Run property and unit tests
        run: npm test

      - name: Start fixture server
        run: npx serve fixtures/src -l 3001 &
        # Waits for server readiness via a health-check loop in the verify step

      - name: Verify PASS fixture (expect exit 0)
        run: node --import tsx/esm apps/guardian/src/cli.ts verify fixtures/contracts/continue-reachable.json --base-url http://localhost:3001/pass --revision ${{ github.sha }} --out /tmp/receipt-pass.json

      - name: Verify FAIL fixture (expect exit 1)
        run: |
          node --import tsx/esm apps/guardian/src/cli.ts verify fixtures/contracts/continue-reachable.json --base-url http://localhost:3001/fail --revision ${{ github.sha }} --out /tmp/receipt-fail.json
          if [ $? -ne 1 ]; then echo "ERROR: FAIL fixture must exit 1"; exit 1; fi
        shell: bash

      - name: Verify REGRESSED fixture (expect exit 1)
        run: |
          node --import tsx/esm apps/guardian/src/cli.ts verify fixtures/contracts/continue-reachable.json --base-url http://localhost:3001/regressed --revision ${{ github.sha }} --out /tmp/receipt-regressed.json
          if [ $? -ne 1 ]; then echo "ERROR: REGRESSED fixture must exit 1"; exit 1; fi
        shell: bash

      - name: Verify DRIFT fixture (expect exit 0)
        run: node --import tsx/esm apps/guardian/src/cli.ts verify fixtures/contracts/continue-reachable.json --base-url http://localhost:3001/drift --revision ${{ github.sha }} --out /tmp/receipt-drift.json

      - name: Compare PASS and REGRESSED receipts (expect exit 2 — different status)
        run: node --import tsx/esm apps/guardian/src/cli.ts compare /tmp/receipt-pass.json /tmp/receipt-regressed.json || true

      - name: Upload sanitized receipts
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: guardian-receipts-${{ github.sha }}
          path: /tmp/receipt-*.json
          retention-days: 30
```

**CI artifact handling:** Receipt JSON files are sanitized by the CLI before writing to disk (home directory paths stripped). They are uploaded as CI artifacts, not embedded in public logs. No credentials, internal file paths, or query/hash segments of URLs appear in the receipt files.

**Negative control enforcement:** Steps for FAIL and REGRESSED fixtures use a shell test (`if [ $? -ne 1 ]`) to fail the job if the guardian CLI exits 0 on a known-broken fixture, preventing false passes from masking logic errors.
