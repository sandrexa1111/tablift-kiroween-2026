# Implementation Plan: Live Mission Workspace

## Overview

Implement the TABLIFT V4 Live Mission Workspace: a same-origin loopback Session API (`apps/runner-server`), a three-pane browser UI (`apps/runner-ui`), an Approval Modal covered by a reviewed Journey Contract, and a full fast-check property-test suite for correctness properties CP-1 through CP-9. Each task group builds on the previous one, culminating in wired-together server routes, a rendered UI, and committed Guardian CLI receipts.

## Tasks

- [ ] 1. Set up project structure and shared types
  - Create directory layout: `apps/runner-server/src/`, `apps/runner-ui/src/`, `packages/core/`, `contracts/`, `fixtures/`, `receipts/`
  - Write `packages/core/src/types.ts` defining `SessionPhase`, `BudgetResource`, `Budget`, `Allowlist`, `PatchApproval`, `EventKind`, `EventEntry`, and `Session` interfaces/types exactly as specified in the design data models section
  - Write `packages/core/src/contracts.ts` exporting `contractSchema` (Zod) and the `JourneyContract` type
  - Write `packages/core/src/hash.ts` exporting `hexSha256(input: string): string`
  - Write `packages/core/src/report.ts` exporting the `VerifyReceipt` type and `formatReport()` helper
  - Set up `tsconfig.json` files for each package/app and add `npm test` scripts pointing to `node:test`
  - _Requirements: 1.1, 2.1, 3.1, 7.2_

- [ ] 2. Session API foundation
  - [ ] 2.1 Implement `apps/runner-server/src/token.ts`
    - Export `generateToken(secret: string): { raw: string; hmac: string }` using `crypto.randomBytes(32).toString('hex')` and `createHmac('sha256', secret)`
    - Export `verifyTokenHmac(secret, presented, storedHmac): boolean` with constant-time comparison via `crypto.timingSafeEqual`
    - Enforce that `raw` is exactly 64 lowercase hex chars; never retain `raw` after returning it
    - _Requirements: 1.5, 1.6, 13.2_

  - [ ]* 2.2 Write property test for token generation (CP-1)
    - **Property 1: Token entropy and format**
    - Assert every token from `generateToken()` is exactly 64 lowercase hex chars and that `n` tokens are all distinct
    - **Validates: Requirements 1.5, 13.2**

  - [ ] 2.3 Implement `apps/runner-server/src/sessionStore.ts`
    - Export `createSession`, `getSession`, `updateSession`, `listSessions` backed by an in-memory `Map<string, Session>`
    - `updateSession` throws if the session ID does not exist
    - _Requirements: 1.4, 6.5_

  - [ ] 2.4 Implement `apps/runner-server/src/middleware.ts`
    - Export `validateHostOrigin(req, res, config): boolean` using exact string comparison (no wildcard, no `includes()`) on `Host` and `Origin` headers
    - Return HTTP 400 for `HOST_MISMATCH`, HTTP 403 for `ORIGIN_MISMATCH`; write response and return `false` before any body is read
    - _Requirements: 1.2, 1.3, 6.1_

  - [ ] 2.5 Implement `apps/runner-server/src/eventLog.ts`
    - Export `appendEvent(session, kind, actor, payload): void` with a module-level monotonically increasing `globalSeq`
    - Function must not accept the capability token as a parameter; add a runtime assertion that `JSON.stringify(payload)` does not match `/[0-9a-f]{64}/`
    - _Requirements: 6.5, 6.6, 13.2_

  - [ ] 2.6 Implement `apps/runner-server/src/routes/session.ts` — session creation handler
    - Export `handleCreateSession(body, secret)` validating with `sessionCreationSchema` (Zod, as in design), rejecting path traversal in `sourcePaths`, generating token, calling `createSession`, calling `appendEvent(SESSION_CREATED)`, returning `{ status: 201, body: { id, fragmentToken: raw } }`
    - Bind HTTP listener exclusively to `127.0.0.1`; on `listen` callback verify `server.address().address === '127.0.0.1'` and call `process.exit(1)` if not
    - Reject non-POST methods with HTTP 405; reject missing/malformed body with HTTP 400
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.7, 1.8, 13.1_

- [ ] 3. Session state machine
  - [ ] 3.1 Implement `apps/runner-server/src/stateMachine.ts`
    - Define `FORWARD` transition map matching the design state machine (all 17 phases, CANCELLED and BLOCKED reachable from most phases)
    - Export `transition(current, next): SessionPhase` throwing `Error` for illegal transitions
    - Export `isTerminal(phase): boolean` for the set `{ VERIFIED, BLOCKED, CANCELLED }`
    - _Requirements: 7.1, 6.3_

  - [ ]* 3.2 Write property test for session phase taxonomy (CP-8)
    - **Property 8: Session phase taxonomy completeness**
    - Assert that after any sequence of valid and invalid `transition()` calls, the resulting phase is always a member of the known `PHASES` set; assert that illegal transitions always throw
    - **Validates: Requirements 6.2, 7.1, 14.5**

- [ ] 4. Budget controller
  - [ ] 4.1 Implement `apps/runner-server/src/budgetController.ts`
    - Export `BudgetExhaustedError extends Error` with `resource` and `sessionId` fields
    - Export `decrementBudget(session, resource, amount): Session['budget']` throwing `BudgetExhaustedError` when post-decrement value would go below zero; never mutate the session in place — return a new budget object
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [ ]* 4.2 Write property test for budget monotonicity (CP-3)
    - **Property 3: Budget monotonicity**
    - Assert that after any sequence of `decrementBudget` calls (including those that throw), all counters remain `≥ 0` and `≤` their initial values
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

- [ ] 5. Conflict response helper and 409 shape
  - [ ] 5.1 Implement `apps/runner-server/src/responses.ts`
    - Export `conflictResponse(sessionId, code, message): ResponseEnvelope` returning `{ status: 409, body: { error: { code, message: message.substring(0,512), sessionId, timestamp } } }`
    - Add a sanitizer that replaces any 64-hex-char substring in `message` with `[redacted]` to prevent token leakage
    - Export `ResponseEnvelope` and `ConflictBody` types
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 13.2_

  - [ ]* 5.2 Write property test for 409 exclusivity (CP-7)
    - **Property 7: 409 exclusivity for constraint violations**
    - Assert that every generated constraint-violating request (wrong toolKind, wrong path, exhausted budget, duplicate contract, hash mismatch) produces status 409 and never 200; assert no 200 response body contains a top-level `error` key
    - **Validates: Requirements 7.1, 7.4, 7.5**

- [ ] 6. Allowlist enforcement
  - [ ] 6.1 Implement allowlist validation in tool dispatch route (`apps/runner-server/src/routes/tool.ts`)
    - Check `toolKind ∈ session.allowlist.toolKinds`; if not, call `appendEvent(TOOL_REJECTED)` and return `conflictResponse('TOOL_NOT_ALLOWED')`
    - Check `path ∈ session.allowlist.sourcePaths` when a path is supplied; if not, call `appendEvent(PATH_REJECTED)` and return `conflictResponse('PATH_NOT_ALLOWED')`
    - Reject `toolKinds` or `sourcePaths` entries containing null bytes, control characters (U+0000–U+001F, U+007F), or `../`/`..\` sequences at session creation time
    - Reject either array when it exceeds 64 elements
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 13.8_

  - [ ]* 6.2 Write property test for allowlist monotonicity (CP-2)
    - **Property 2: Allowlist monotonicity**
    - Assert that after any sequence of tool dispatch requests (including rejected ones), `session.allowlist.toolKinds` and `session.allowlist.sourcePaths` are identical to the sets recorded at creation
    - **Validates: Requirements 2.1, 2.5**

- [ ] 7. Immutable contract hash
  - [ ] 7.1 Implement `handleContractApproval` in `apps/runner-server/src/routes/session.ts`
    - Accept `{ contractHash: /^[0-9a-f]{64}$/ }`, reject with HTTP 400 if format invalid
    - If `session.approvedContractHash !== null`, return `conflictResponse('CONTRACT_ALREADY_APPROVED')` without modifying the stored hash
    - Otherwise `updateSession` with the hash, call `transition(phase, 'CONTRACT_APPROVED')`, call `appendEvent(CONTRACT_APPROVED)`
    - Return `{ status: 200, body: { approvedContractHash } }`
    - _Requirements: 4.1, 4.2, 4.3, 4.5_

  - [ ]* 7.2 Write property test for immutable contract hash (CP-4)
    - **Property 4: Immutable contract hash**
    - Assert that once `approvedContractHash` is set, every subsequent `handleContractApproval` call returns status 409 with `CONTRACT_ALREADY_APPROVED` and that the stored hash is unchanged
    - **Validates: Requirements 4.3, 4.5**

- [ ] 8. Patch hash approvals
  - [ ] 8.1 Implement `apps/runner-server/src/hash.ts`
    - Export `hashPatch(diffText: string): string` returning `createHash('sha256').update(diffText, 'utf8').digest('hex')`
    - Export `hexSha256(input: string): string` for general contract hash comparison
    - _Requirements: 5.1, 5.2, 4.5_

  - [ ] 8.2 Implement `handlePatchApply` in `apps/runner-server/src/routes/session.ts`
    - Validate body with `patchApplySchema` (Zod); fields: `diffText`, `baseRevision`, `affectedPaths`
    - Decrement `maxPatchAttempts` by 1 regardless of hash check outcome; on `BudgetExhaustedError`, transition to `BLOCKED`, append `BUDGET_EXHAUSTED`, return 409
    - Recompute `hashPatch(diffText)`; look up approval by `baseRevision`; return 409 `PATCH_NOT_APPROVED` if no record found, `PATCH_HASH_MISMATCH` if hash differs, `PATCH_BASE_MISMATCH` if revision mismatches
    - Reject any `affectedPaths` entry outside `session.allowlist.sourcePaths`; on success, `updateSession`, `appendEvent(PATCH_APPLIED)`, transition to `PATCH_APPLIED`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [ ]* 8.3 Write property test for patch hash binding (CP-5)
    - **Property 5: Patch approval hash binding**
    - Assert `hashPatch(d) === hashPatch(d)` (determinism) and `hashPatch(d1) !== hashPatch(d2)` for `d1 !== d2`; assert that applying a tampered diff returns 409 `PATCH_HASH_MISMATCH`
    - **Validates: Requirements 5.2, 5.3, 14.4**

- [ ] 9. Session cancellation and event log read endpoint
  - [ ] 9.1 Implement `handleCancelSession` and `handleGetSession` routes
    - `POST /api/session/:id/cancel`: verify host/origin, check session exists (404 if not), transition to `CANCELLED` via `transition()`, append `SESSION_CANCELLED` event with reason from body, return 200
    - For already-terminal sessions, return `conflictResponse('SESSION_CANCELLED')` or `'SESSION_BLOCKED'` as appropriate
    - `GET /api/session/:id/status`: verify host/origin, return `SessionStatus` (id, phase, budget, approvedContractHash, patchApprovalCount, eventCount, elapsedMs); do not expose the token or raw event log entries in this response
    - Reject all tool dispatch and model call requests on a CANCELLED session with `conflictResponse('SESSION_CANCELLED')`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.7_

  - [ ]* 9.2 Write property test for event log monotonicity and token exclusion (CP-6)
    - **Property 6: Event log append-only monotonicity**
    - Assert strictly increasing `seq` numbers across all events in the log; assert no event's `JSON.stringify` representation contains the `fragmentToken` string
    - **Validates: Requirements 6.5, 6.6, 13.2, 14.6**

- [ ] 10. Checkpoint — wire server routes, run unit tests
  - Ensure all tests pass, ask the user if questions arise.
  - Confirm `npm test` runs without a browser or external network; all CP-1 through CP-6 and CP-7/8 property tests pass with `numRuns: 100`

- [ ] 11. UI: Three-pane workspace scaffold
  - [ ] 11.1 Create `apps/runner-ui/index.html` and landmark structure
    - Add a `<main>` element containing three `<section>` elements with `role="region"` and unique `aria-label` values: "Approved Scope and Journey", "Mission Graph", "Contract and Patch Evidence"
    - Use correct heading hierarchy (`h1` for page title, `h2` per pane); no positive `tabindex`; no `role="button"` on non-button elements
    - _Requirements: 8.1, 8.2, 8.5_

  - [ ] 11.2 Implement `apps/runner-ui/src/ScopePane.ts`
    - Render approved `toolKinds` and `sourcePaths` from `SessionStatus` as read-only lists
    - Render the observed keyboard journey events from the Event_Log using `element.textContent`; no `innerHTML`
    - _Requirements: 8.1, 8.3, 13.6_

  - [ ] 11.3 Implement `apps/runner-ui/src/MissionGraphPane.ts`
    - Render session phase as a list of step nodes; mark current phase with `aria-current="step"`
    - On Conflict_Response events, display `errorCode` and `message` within 2 seconds using `textContent`; never render raw chain-of-thought
    - Wrap live update area in `<div aria-live="polite" aria-atomic="false">` with updates no longer than 120 characters
    - _Requirements: 8.3, 8.6, 10.3, 10.6_

  - [ ] 11.4 Implement `apps/runner-ui/src/ReviewPane.ts`
    - Render `approvedContractHash`, patch approval records, and test evidence receipts from `SessionStatus`
    - Display `provenance`, `timestamp`, and `appRevision` for each receipt
    - _Requirements: 8.1, 9.1, 9.2_

  - [ ] 11.5 Implement `apps/runner-ui/src/poller.ts` — `StatusPoller` class
    - Poll `GET /api/session/:id/status` at most every 5 000 ms using `setInterval`
    - `onUpdate` callback updates all three panes; `onError` sets `textContent` on the status area; raw error message strings from the server must not be inserted as HTML
    - _Requirements: 8.6, 8.7, 10.4, 13.6_

- [ ] 12. UI: receipt labeling and mission transparency
  - [ ] 12.1 Add `Recorded_Receipt_Label` rendering to `ReviewPane.ts`
    - When receipt `provenance === 'fixture'` or `'user-import'`, render a `<p role="status">` element with the exact text "Recorded run — not live inference" followed by the receipt timestamp and `appRevision`
    - Label must be visible without scrolling when the receipt panel is in focus; must not be hidden behind a tooltip or disclosure widget
    - When `provenance === 'local-runner'`, render browser version and runner version instead; do not show the label
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

  - [ ] 12.2 Add budget counter display and model ID display to `MissionGraphPane.ts`
    - Render a keyboard-accessible table or list showing remaining counts for all six budget fields; update after each poller tick
    - Display elapsed wall time in a `<span aria-live="polite">`, updated every ≤ 5 seconds
    - Display model identifier string and retry count for every model call event in the Event_Log
    - _Requirements: 8.7, 10.1, 10.2, 10.4, 10.5_

- [ ] 13. UI: ApprovalModal
  - [ ] 13.1 Implement `apps/runner-ui/src/ApprovalModal.ts`
    - Wrap a native `<dialog>` element with `aria-labelledby` pointing to an `<h2>` inside it
    - `open(opts)`: set `inert` on all dialog siblings to confine focus, call `dialog.showModal()`, then in `requestAnimationFrame` focus the first `<button>` inside the dialog
    - `close(result)`: clear `inert` on siblings, call `dialog.close()`, return focus to `openerElement`
    - Handle the native `cancel` event (Escape key) by calling `close('CANCEL')`; no synthetic focus dispatch; no `element.click()`
    - Display `opts.hash` (the full 64-character string, untruncated) and `opts.targetLocator` using `element.textContent`; font-size ≥ 1rem for the hash slot
    - Contain exactly two `<button>` elements: `data-action="approve"` and `data-action="cancel"`, both reachable by Tab within the dialog
    - On "Approve" click: POST approval to Session_API; keep modal open and display error in an ARIA live region if POST fails; close only on 2xx
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 13.7, 13.10_

- [ ] 14. Playwright fixtures and Journey Contract
  - [ ] 14.1 Create `fixtures/approval-modal-fail.html`
    - Approve action is a `<div onclick="approve()" data-testid="approve-btn">` — not reachable by Tab
    - Include a `<button data-testid="open-modal">Review Contract</button>` and a `<dialog data-testid="approval-dialog" aria-labelledby="modal-title">` as specified in the design
    - _Requirements: 12.2_

  - [ ] 14.2 Create `fixtures/approval-modal-pass.html`
    - Approve action is a semantic `<button data-action="approve" data-testid="approve-btn">Approve</button>` — reachable by Tab
    - Structure identical to fail fixture except for the corrected element
    - _Requirements: 12.3_

  - [ ] 14.3 Create `contracts/approval-modal-keyboard.json`
    - Set `schemaVersion: 1`, `id: "approval-modal-keyboard"`, `title: "Reach Approve button in Approval Modal by keyboard"`, `route: "/"`, `target: { kind: "testId", value: "approve-btn" }`, `checks: [{ kind: "reachableByTab", maxSteps: 15 }]`, `limits: { timeoutMs: 15000 }`, `review: { state: "approved", reviewedFields: ["goal", "target", "route", "bound"] }`
    - Must contain no raw CSS selectors, XPath expressions, `javascript:` URIs, or inline script strings
    - _Requirements: 12.1, 12.7_

- [ ] 15. Guardian CLI receipt generation
  - Run `guardian verify contracts/approval-modal-keyboard.json --base-url <FAIL_FIXTURE_URL> --revision $(git rev-parse HEAD) --out receipts/approval-modal-fail.json` against `fixtures/approval-modal-fail.html`; verify receipt has `status: 'FAIL'` and `provenance: 'local-runner'`; commit the file
  - Run `guardian verify contracts/approval-modal-keyboard.json --base-url <PASS_FIXTURE_URL> --revision $(git rev-parse HEAD) --out receipts/approval-modal-pass.json` against `fixtures/approval-modal-pass.html`; verify receipt has `status: 'PASS'` and `provenance: 'local-runner'`; commit the file
  - Both receipts must be real Playwright receipts produced by actual browser execution; mocked receipts do not satisfy this task
  - _Requirements: 12.4, 12.5, 12.6_

- [ ] 16. Property-based test suite (CP-1 through CP-9)
  - [ ] 16.1 Write CP-1 property test — token entropy and format
    - Assert all generated tokens match `/^[0-9a-f]{64}$/` and that a batch of `n` tokens contains no duplicates; `numRuns: 100`
    - _Requirements: 1.5, 13.2, 14.1_

  - [ ] 16.2 Write CP-2 property test — allowlist monotonicity
    - Assert `toolKinds` and `sourcePaths` sets are identical before and after any sequence of dispatch actions; `numRuns: 100`
    - _Requirements: 2.1, 2.5, 14.2_

  - [ ] 16.3 Write CP-3 property test — budget monotonicity
    - Assert all budget counters remain `≥ 0` and `≤ initial` after any sequence of `decrementBudget` calls; `numRuns: 100`
    - _Requirements: 3.1–3.5, 14.3_

  - [ ] 16.4 Write CP-4 property test — immutable contract hash
    - Assert second `contractApproval` always returns 409 `CONTRACT_ALREADY_APPROVED`; assert stored hash unchanged; `numRuns: 100`
    - _Requirements: 4.3, 4.5, 14.5_

  - [ ] 16.5 Write CP-5 property test — patch hash binding (two parts)
    - CP-5a: assert `hashPatch` is deterministic and collision-free for distinct strings
    - CP-5b: assert tampered diff returns 409 `PATCH_HASH_MISMATCH`
    - `numRuns: 100` each
    - _Requirements: 5.2, 5.3, 14.4_

  - [ ] 16.6 Write CP-6 property test — event log monotonicity and token exclusion
    - Assert strictly increasing `seq` values; assert no log entry's JSON representation contains `fragmentToken`; `numRuns: 100`
    - _Requirements: 6.5, 6.6, 13.2, 14.6_

  - [ ] 16.7 Write CP-7 property test — 409 exclusivity
    - Assert every constraint-violating request yields 409; assert no 200 body has a top-level `error` key; `numRuns: 100`
    - _Requirements: 7.1, 7.4, 7.5_

  - [ ] 16.8 Write CP-8 property test — session phase taxonomy completeness
    - Assert session phase is always a member of `PHASES` after any sequence of actions; assert illegal transitions always throw; `numRuns: 100`
    - _Requirements: 6.2, 7.1, 14.5_

  - [ ] 16.9 Write CP-9 property test — token excluded from all non-201 responses
    - Assert `fragmentToken` does not appear in the JSON body of any response with status ≠ 201 or in any event log entry; `numRuns: 100`
    - _Requirements: 1.6, 13.2, 13.7, 14.1_

- [ ] 17. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass (`npm test` with no browser, no external network, no live model provider), ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests (tasks 2.2, 3.2, 4.2, 5.2, 6.2, 7.2, 8.3, 9.2, and all of task 16) validate universal correctness properties CP-1 through CP-9 using `fast-check` with `numRuns: 100`
- Unit tests focus on exact error code strings, boundary values, path normalization edge cases, and state machine transitions
- The Guardian CLI receipt generation task (task 15) requires a local Playwright-capable browser; run it after tasks 13 and 14 are complete
- The `fragmentToken` raw value must never appear in any log file, event log entry, or response body outside the HTTP 201 creation response

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.3", "2.4", "2.5"] },
    { "id": 2, "tasks": ["2.2", "2.6", "3.1"] },
    { "id": 3, "tasks": ["3.2", "4.1"] },
    { "id": 4, "tasks": ["4.2", "5.1"] },
    { "id": 5, "tasks": ["5.2", "6.1"] },
    { "id": 6, "tasks": ["6.2", "7.1"] },
    { "id": 7, "tasks": ["7.2", "8.1"] },
    { "id": 8, "tasks": ["8.2"] },
    { "id": 9, "tasks": ["8.3", "9.1"] },
    { "id": 10, "tasks": ["9.2"] },
    { "id": 11, "tasks": ["10"] },
    { "id": 12, "tasks": ["11.1"] },
    { "id": 13, "tasks": ["11.2", "11.3", "11.4", "11.5"] },
    { "id": 14, "tasks": ["12.1", "12.2"] },
    { "id": 15, "tasks": ["13.1"] },
    { "id": 16, "tasks": ["14.1", "14.2", "14.3"] },
    { "id": 17, "tasks": ["15"] },
    { "id": 18, "tasks": ["16.1", "16.2", "16.3", "16.4", "16.5", "16.6", "16.7", "16.8", "16.9"] },
    { "id": 19, "tasks": ["17"] }
  ]
}
```
