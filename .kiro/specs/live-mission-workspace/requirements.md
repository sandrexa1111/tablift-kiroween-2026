# Requirements Document

## Introduction

The Live Mission Workspace feature is TABLIFT V4's same-origin loopback session API and browser-based mission control UI for the runtime agent repair cycle. It provides a transactional, budget-enforced HTTP session layer that brokers approved tool dispatch, patch approvals, and contract pinning between the developer and the local agent runner. A three-pane review panel exposes every step of the barrier-to-release cycle — scope, mission graph, and test evidence — with full keyboard accessibility and honest status labeling.

The system has three main parts:

1. **Session_API** — A POST-only loopback HTTP endpoint at `/api/session` on `127.0.0.1` or `localhost` that creates and manages runtime agent sessions. Each session carries an explicit tool/path allowlist, execution budgets, an immutable approved contract hash slot, and exact SHA-256 patch hash approvals. The endpoint enforces same-origin via exact Host and Origin header validation and communicates the session capability token only through the URL fragment.
2. **Mission_Workspace_UI** — A three-pane browser panel (scope/journey | mission graph | contract/patch evidence) consumed by the developer during an active mission. The UI renders only actual execution results, displays honest provenance labels, and meets WCAG 2.1 AA keyboard navigation requirements using native controls throughout.
3. **Approval_Modal** — A keyboard-navigable overlay presented to the developer whenever a contract draft or patch diff requires human sign-off. The modal displays the exact target and hash being approved and is covered by a reviewed Journey Contract and real Playwright verification receipts.

---

## Glossary

- **Session_API**: The same-origin loopback HTTP service exported by `apps/runner-server` (or equivalent), exposing `/api/session` (POST to create) and `/api/session/:id/cancel` (POST to cancel) on `127.0.0.1` or `localhost` only.
- **Session**: A durable, versioned runtime object created by a POST to `/api/session`. Carries an ID, Capability_Token, Allowlist, Budget, approved contract hash slot, phase, and an append-only Event_Log.
- **Capability_Token**: A 256-bit (32-byte) random value generated per session via `crypto.getRandomValues` or Node.js `crypto.randomBytes`. Transmitted exclusively in the URL fragment; never in the request body, query string, path segment, or response/request headers.
- **Allowlist**: The human-reviewed, explicit enumeration of permitted tool kinds and source file paths recorded at session creation. No tool or path outside the Allowlist may be dispatched for the lifetime of that session.
- **Budget**: The numeric limits attached to a session at creation: `maxModelCalls`, `maxToolCalls`, `maxWallMs`, `maxPatchAttempts`, `maxInputTokens`, `maxOutputTokens`. Each relevant action decrements the corresponding counter; exhausting any counter transitions the session to `BLOCKED`.
- **Approved_Contract_Hash**: The SHA-256 hex digest of the canonical serialization of the reviewed Journey Contract recorded in the session at approval time. Immutable once set; cannot be overwritten without creating a new session.
- **Patch_Approval**: A binding record of a developer-reviewed patch, identified by the SHA-256 hash of the unified diff and the exact base source revision string. A patch apply action is rejected if either hash does not match the stored approval.
- **Event_Log**: The append-only, durably stored sequence of timestamped events for a session (tool dispatch, model calls, approvals, budget decrements, state transitions, cancellation). Readable after the session is cancelled or completes.
- **Session_Phase**: One of the lifecycle states a session may occupy: `DRAFT`, `SCOPE_APPROVED`, `INVESTIGATING`, `CONTRACT_DRAFT`, `CONTRACT_APPROVED`, `BASELINE_RUNNING`, `BASELINE_FAILED`, `REPAIR_PROPOSED`, `PATCH_REVIEW`, `PATCH_APPROVED`, `PATCH_APPLIED`, `VERIFYING`, `VERIFIED`, `REPAIR_FAILED`, `REVIEW_REQUIRED`, `BLOCKED`, `CANCELLED`.
- **Mission_Workspace_UI**: The browser-rendered three-pane panel at the loopback runner's origin. Left pane: approved scope and observed journey. Centre pane: mission graph with task state. Right pane: contract/patch review and test evidence.
- **Approval_Modal**: The keyboard-navigable overlay triggered when the developer must approve a contract draft or patch diff. Must display the exact target locator and hash being approved and confine focus during the approval interaction.
- **Recorded_Receipt_Label**: A prominently displayed UI element reading "Recorded run — not live inference" with the recorded timestamp and source revision, shown whenever a receipt with `provenance: 'fixture'` or `provenance: 'user-import'` is displayed in the UI.
- **Guardian_CLI**: The command-line interface at `apps/guardian` exposing `validate`, `verify`, `compare`, and `export` commands, as defined in the journey-contracts spec.
- **Journey_Contract**: A versioned, human-reviewed data document conforming to `contractSchema` from `packages/core/contracts.ts`, as defined in the journey-contracts spec.
- **FAIL_Fixture**: A static HTML page representing the approval modal in a state where the primary Approve action is unreachable by Tab keyboard navigation within the reviewed `maxSteps` bound.
- **PASS_Fixture**: A static HTML page representing the same approval modal after the keyboard barrier has been corrected; the primary Approve action is reachable by Tab within the reviewed `maxSteps` bound.
- **Conflict_Response**: An HTTP 409 Conflict response with a structured JSON body returned by the Session_API whenever a request would violate scope, budget, hash integrity, or the immutable contract constraint.
- **Host_Validation**: Exact string comparison of the HTTP `Host` header against the configured loopback hostname and port (e.g. `localhost:7700`). Any deviation causes immediate rejection with HTTP 400.
- **Origin_Validation**: Exact string comparison of the HTTP `Origin` header against the single allowlisted same-origin value. No wildcard, no prefix match, no permissive CORS headers.

---

## Requirements

### Requirement 1: Session Creation Endpoint

**User Story:** As a developer running the local agent runner, I want a POST-only session creation endpoint at `/api/session` on the loopback interface, so that I can start a bounded, audited agent mission that the server cannot be tricked into serving cross-origin.

#### Acceptance Criteria

1. THE Session_API SHALL expose a POST-only HTTP endpoint at the path `/api/session` bound exclusively to `127.0.0.1` and `localhost`; requests arriving on any non-loopback interface SHALL be rejected with HTTP 403.
2. WHEN the Session_API receives a request to `/api/session` whose `Host` header does not exactly match the configured loopback hostname and port, THE Session_API SHALL reject the request with HTTP 400 and a structured JSON error body identifying the failing header.
3. WHEN the Session_API receives a request to `/api/session` whose `Origin` header does not exactly match the single allowlisted same-origin value, THE Session_API SHALL reject the request with HTTP 403 and a structured JSON error body; no wildcard or prefix match SHALL be accepted.
4. WHEN the Session_API receives a valid POST to `/api/session` with a well-formed request body, THE Session_API SHALL create a new Session record, generate a Capability_Token, persist the session to the Event_Log, and return HTTP 201 with a JSON body containing the session `id` and the `fragmentToken` field set to the Capability_Token value.
5. THE Session_API SHALL generate the Capability_Token using `crypto.getRandomValues` (browser context) or `crypto.randomBytes` (Node.js context) producing exactly 32 bytes of cryptographic randomness, hex-encoded to a 64-character string.
6. THE Session_API response body SHALL include the Capability_Token only in the `fragmentToken` field; THE Session_API SHALL NOT include the token in any response header, the response URL, the Event_Log entry, or any server log line.
7. WHEN the Session_API receives a request to `/api/session` using any HTTP method other than POST, THE Session_API SHALL respond with HTTP 405.
8. IF the Session_API request body is not valid JSON or is missing required fields (`allowlist`, `budget`, `objective`), THEN THE Session_API SHALL respond with HTTP 400 and a structured JSON error body identifying the missing or malformed field.

---

### Requirement 2: Session Allowlist Enforcement

**User Story:** As a developer, I want each session to carry an explicit, human-reviewed allowlist of permitted tool kinds and source paths, so that no agent action can dispatch a tool or touch a file outside what I approved at session creation time.

#### Acceptance Criteria

1. THE Session_API SHALL record an `allowlist` object at session creation containing two non-empty arrays: `toolKinds` (permitted tool kind strings) and `sourcePaths` (permitted relative source file path strings); both arrays SHALL be immutable for the lifetime of the session.
2. WHEN the Session_API receives a tool dispatch request for a session whose `toolKinds` array does not contain the requested tool kind, THE Session_API SHALL return a Conflict_Response with an error code of `TOOL_NOT_ALLOWED` and SHALL record the rejection in the Event_Log.
3. WHEN the Session_API receives a tool dispatch request for a session whose `sourcePaths` array does not contain the requested file path, THE Session_API SHALL return a Conflict_Response with an error code of `PATH_NOT_ALLOWED` and SHALL record the rejection in the Event_Log.
4. THE Session_API SHALL normalize all source path values in the allowlist to canonical form (resolved, no `..` segments, no symlink traversal) at session creation time; WHEN a tool dispatch request arrives with a path that resolves outside the allowlisted canonical paths, THE Session_API SHALL return a Conflict_Response.
5. IF the `toolKinds` or `sourcePaths` array in the creation request contains more than 64 elements, THEN THE Session_API SHALL reject the request with HTTP 400.

---

### Requirement 3: Execution Budgets

**User Story:** As a developer, I want each session to carry explicit numeric limits for model calls, tool actions, wall time, patch attempts, and token counts, so that no runaway agent can exhaust resources or loop indefinitely without my knowledge.

#### Acceptance Criteria

1. THE Session_API SHALL record a `budget` object at session creation containing six positive finite integers: `maxModelCalls`, `maxToolCalls`, `maxWallMs`, `maxPatchAttempts`, `maxInputTokens`, and `maxOutputTokens`; each field SHALL have a maximum permitted value of 500, 500, 600000, 5, 100000, and 50000 respectively.
2. WHEN the Session_API dispatches a model call, THE Session_API SHALL decrement `maxModelCalls` by 1 and `maxInputTokens` and `maxOutputTokens` by the actual token counts reported by the provider adapter; IF the actual token count is unavailable, THE Session_API SHALL decrement by the estimated token count recorded at dispatch time.
3. WHEN the Session_API dispatches a tool action, THE Session_API SHALL decrement `maxToolCalls` by 1.
4. WHEN any single budget counter reaches zero, THE Session_API SHALL transition the session to `BLOCKED`, record the exhausted counter name and timestamp in the Event_Log, and refuse all subsequent tool dispatch and model call requests for that session with a Conflict_Response carrying error code `BUDGET_EXHAUSTED`.
5. WHEN the elapsed wall time since session creation exceeds `maxWallMs`, THE Session_API SHALL transition the session to `BLOCKED`, record the timeout in the Event_Log, and refuse further dispatch.
6. THE Session_API SHALL return the current budget state (remaining counts for all six fields) in the structured response body of every tool dispatch acknowledgement.
7. IF any budget field in the session creation request is not a positive finite integer, THEN THE Session_API SHALL reject the request with HTTP 400.

---

### Requirement 4: Immutable Contract Hash

**User Story:** As a developer, I want the session to pin the approved Journey Contract hash exactly once and reject any attempt to overwrite it, so that the contract governing a repair run cannot be silently changed mid-mission.

#### Acceptance Criteria

1. THE Session_API SHALL store an `approvedContractHash` slot on each session, initialized to `null` at creation.
2. WHEN the Session_API receives a contract approval action for a session whose `approvedContractHash` is `null`, THE Session_API SHALL set `approvedContractHash` to the SHA-256 hex digest supplied in the request, record the approval event in the Event_Log, and transition the session phase to `CONTRACT_APPROVED`.
3. WHEN the Session_API receives a contract approval action for a session whose `approvedContractHash` is already set to a non-null value, THE Session_API SHALL return a Conflict_Response with error code `CONTRACT_ALREADY_APPROVED` and SHALL NOT modify the stored hash.
4. THE Session_API SHALL supply the stored `approvedContractHash` value in the response body of every tool dispatch acknowledgement so the caller can verify contract continuity.
5. IF the contract approval request supplies a hash that does not match the format of a 64-character lowercase hex string, THEN THE Session_API SHALL reject the request with HTTP 400.

---

### Requirement 5: Patch Hash Approvals

**User Story:** As a developer, I want each patch apply action to be gated on an exact SHA-256 hash of the diff and the base source revision, so that a stale or tampered patch can never be silently applied.

#### Acceptance Criteria

1. THE Session_API SHALL store an append-only list of Patch_Approval records for each session; each record contains `diffHash` (SHA-256 hex of the unified diff text), `baseRevision` (the exact source revision string), and `approvedAt` (ISO 8601 timestamp).
2. WHEN the Session_API receives a patch apply action, THE Session_API SHALL recompute the SHA-256 hash of the supplied diff text and compare it to the stored `diffHash`; IF the hashes do not match, THE Session_API SHALL return a Conflict_Response with error code `PATCH_HASH_MISMATCH`.
3. WHEN the Session_API receives a patch apply action whose `baseRevision` does not match the `baseRevision` recorded in the corresponding Patch_Approval, THE Session_API SHALL return a Conflict_Response with error code `PATCH_BASE_MISMATCH`.
4. THE Session_API SHALL decrement `maxPatchAttempts` by 1 for each patch apply action regardless of whether the hash check passes or fails; WHEN `maxPatchAttempts` reaches zero, THE Session_API SHALL transition the session to `BLOCKED`.
5. THE Session_API SHALL NOT apply any patch to source files outside the session's `sourcePaths` allowlist, even if a valid Patch_Approval record exists.
6. WHEN a patch apply action succeeds, THE Session_API SHALL record the applied `diffHash`, `baseRevision`, and timestamp in the Event_Log and transition the session phase to `PATCH_APPLIED`.

---

### Requirement 6: Session Cancellation and Event Log

**User Story:** As a developer, I want to cancel a session at any time and retain a complete, readable audit trail of every event, so that I can understand exactly what the agent attempted even after a failed or aborted run.

#### Acceptance Criteria

1. THE Session_API SHALL expose a POST-only endpoint at `/api/session/:id/cancel` subject to the same Host_Validation and Origin_Validation rules as the session creation endpoint.
2. WHEN the Session_API receives a valid POST to `/api/session/:id/cancel`, THE Session_API SHALL abort all pending tool actions for that session, transition the session phase to `CANCELLED`, and record a cancellation event in the Event_Log containing the cancellation reason (from the request body) and an ISO 8601 timestamp.
3. WHEN a session is in the `CANCELLED` phase, THE Session_API SHALL refuse all tool dispatch and model call requests for that session with a Conflict_Response carrying error code `SESSION_CANCELLED`.
4. THE Session_API SHALL allow read-only access to a cancelled session's Event_Log and current state via a GET to `/api/session/:id`; this read endpoint SHALL require the same Host_Validation and Origin_Validation.
5. THE Event_Log SHALL be an append-only sequence; each entry SHALL contain a monotonically increasing sequence number, an ISO 8601 timestamp, an event kind, and a data payload; no entry SHALL ever be deleted or modified.
6. THE Event_Log SHALL NOT record the Capability_Token value in any entry.
7. IF a POST to `/api/session/:id/cancel` references a session ID that does not exist, THEN THE Session_API SHALL respond with HTTP 404.

---

### Requirement 7: Conflict Response Shape

**User Story:** As a developer integrating the session API into the mission runner, I want all constraint violations to return HTTP 409 Conflict with a structured JSON error body, so that callers can distinguish enforcement rejections from server errors and act on the specific reason.

#### Acceptance Criteria

1. WHEN the Session_API enforces any scope, budget, hash integrity, or immutable-contract constraint, THE Session_API SHALL respond with HTTP 409 Conflict; a 200 response with an error field SHALL never be used to report a constraint violation.
2. THE Conflict_Response body SHALL be a JSON object containing at minimum: `errorCode` (a machine-readable string from the defined error code vocabulary), `message` (a human-readable description, max 512 characters), `sessionId` (the affected session ID), and `timestamp` (an ISO 8601 string).
3. THE Session_API error code vocabulary SHALL include at least: `TOOL_NOT_ALLOWED`, `PATH_NOT_ALLOWED`, `BUDGET_EXHAUSTED`, `CONTRACT_ALREADY_APPROVED`, `PATCH_HASH_MISMATCH`, `PATCH_BASE_MISMATCH`, `SESSION_CANCELLED`, `SESSION_BLOCKED`.
4. THE Conflict_Response SHALL NOT include the Capability_Token, server file paths outside the allowlist, host environment variables, or internal stack traces in the response body.
5. WHEN the Session_API encounters an internal server error unrelated to a constraint violation, THE Session_API SHALL respond with HTTP 500 and a JSON error body that does not include the Capability_Token or internal file paths.

---

### Requirement 8: Mission Workspace UI — Three-Pane Layout

**User Story:** As a developer conducting a live agent mission, I want a three-pane review panel showing approved scope, mission graph, and test evidence, so that I can follow every step of the barrier-to-release cycle in a single keyboard-accessible interface.

#### Acceptance Criteria

1. THE Mission_Workspace_UI SHALL render a three-pane layout: a left pane displaying the approved session scope and the observed keyboard journey, a centre pane displaying the mission graph with task state, and a right pane displaying contract and patch review plus test evidence.
2. THE Mission_Workspace_UI SHALL use correct heading hierarchy and landmark roles (`main`, `nav`, `region` or `aside`) for all three panes; each pane SHALL have a unique accessible name.
3. THE Mission_Workspace_UI SHALL maintain a logical, sequential tab order across the three panes with no keyboard trap; focus SHALL never move to a hidden or zero-opacity element.
4. THE Mission_Workspace_UI SHALL use visible focus indicators meeting WCAG 2.1 AA contrast requirements on all interactive elements; the focus ring SHALL be visible in both light and high-contrast browser modes.
5. THE Mission_Workspace_UI SHALL use only native HTML controls (button, input, select, details/summary); positive `tabindex` values, `role="button"` on non-button elements, and synthetic focus dispatch SHALL NOT appear in the UI markup.
6. WHEN the Mission_Workspace_UI receives a live execution event from the Session_API, THE Mission_Workspace_UI SHALL update the relevant pane using a polite ARIA live region announcement not exceeding 120 characters; raw model chain-of-thought SHALL NOT be rendered.
7. THE Mission_Workspace_UI SHALL display the current budget state (remaining counts for all six budget fields) in a visible, keyboard-accessible status area that updates after each tool dispatch acknowledgement.
8. THE Mission_Workspace_UI SHALL be operable at 200% and 400% browser zoom without horizontal overflow that hides interactive controls.

---

### Requirement 9: Recorded Receipt Labeling

**User Story:** As a developer reviewing mission results, I want any non-live receipt displayed in the UI to carry a prominent, unambiguous label distinguishing it from a fresh browser run, so that I never mistake a recorded result for independently verified live evidence.

#### Acceptance Criteria

1. WHEN the Mission_Workspace_UI renders a receipt whose `provenance` field is `fixture` or `user-import`, THE Mission_Workspace_UI SHALL display a Recorded_Receipt_Label reading exactly "Recorded run — not live inference" adjacent to the receipt status indicator.
2. THE Recorded_Receipt_Label SHALL include the receipt's `timestamp` value and the `appRevision` string formatted as human-readable text.
3. THE Recorded_Receipt_Label SHALL be visible without scrolling when the receipt panel is in focus; it SHALL not be hidden behind a tooltip or disclosure widget.
4. THE Recorded_Receipt_Label element SHALL have an ARIA role of `status` or be contained in an ARIA live region so screen readers announce the label when the receipt panel is first displayed.
5. WHEN the Mission_Workspace_UI renders a receipt with `provenance: 'local-runner'`, THE Mission_Workspace_UI SHALL NOT display the Recorded_Receipt_Label; instead it SHALL display the browser version and runner version from the receipt.

---

### Requirement 10: Mission Execution Transparency

**User Story:** As a developer, I want the workspace to display actual model IDs, token and call limits, usage, denial reasons, elapsed time, and retry counts for every step, so that I can audit the agent's behavior and trust that no step is hidden.

#### Acceptance Criteria

1. THE Mission_Workspace_UI SHALL display the model identifier string (as returned by the provider adapter) for every model call event in the Event_Log.
2. THE Mission_Workspace_UI SHALL display the per-session budget limits and the current remaining counts for `maxModelCalls`, `maxToolCalls`, `maxWallMs`, `maxPatchAttempts`, `maxInputTokens`, and `maxOutputTokens` in a keyboard-accessible table or list.
3. WHEN a tool dispatch is rejected by the Session_API with a Conflict_Response, THE Mission_Workspace_UI SHALL display the `errorCode` and `message` from the Conflict_Response in the mission graph pane within 2 seconds of receiving the response.
4. THE Mission_Workspace_UI SHALL display elapsed wall time since session creation, updated at intervals no greater than 5 seconds, in a live region with `aria-live="polite"`.
5. THE Mission_Workspace_UI SHALL display the retry count for each model call event alongside the model ID and token usage.
6. THE Mission_Workspace_UI SHALL NOT render model chain-of-thought or hidden intermediate reasoning; only structured proposals, summarized rationale fields, tool dispatch records, and verified outputs from the Event_Log SHALL be rendered.

---

### Requirement 11: Approval Modal — Keyboard Navigation and Content

**User Story:** As a developer reviewing a contract draft or patch diff in the workspace, I want the approval modal to be fully keyboard navigable and to display the exact target locator and hash being approved, so that I can make an informed, verifiable decision without relying on a pointer device.

#### Acceptance Criteria

1. THE Approval_Modal SHALL be implemented as a native `<dialog>` element or an element with `role="dialog"` and `aria-modal="true"`; it SHALL be associated with an accessible name via `aria-labelledby`.
2. WHEN the Approval_Modal opens, THE Approval_Modal SHALL receive keyboard focus on its first interactive element within one animation frame; focus SHALL be confined within the modal while it is open.
3. THE Approval_Modal SHALL display the exact hash value (64-character hex string) of the contract or patch being approved in a visually prominent element with font-size no smaller than 1rem and sufficient contrast to meet WCAG 2.1 AA.
4. THE Approval_Modal SHALL display the exact `target` locator string (testId value or role+name) of the contract being approved when the approval is for a contract.
5. WHEN the Approval_Modal is open, pressing `Escape` SHALL dismiss the modal without approving, returning keyboard focus to the element that triggered the modal.
6. THE Approval_Modal SHALL contain exactly two action buttons: "Approve" (primary) and "Cancel" (secondary); both SHALL be native `<button>` elements reachable by Tab from within the modal.
7. WHEN the developer activates the "Approve" button via `Enter` or `Space`, THE Approval_Modal SHALL POST the approval to the Session_API and close only after receiving a 2xx response; WHEN the POST fails, THE Approval_Modal SHALL remain open and display an error message in an ARIA live region.
8. THE Approval_Modal SHALL NOT use positive `tabindex`, synthetic focus dispatch, or `element.click()` for any internal navigation.

---

### Requirement 12: Approval Modal Journey Contract and Playwright Verification

**User Story:** As a maintainer, I want a reviewed Journey Contract covering the approval modal keyboard flow and real Playwright receipts produced by the Guardian CLI, so that the modal's keyboard accessibility is verifiably protected against regression.

#### Acceptance Criteria

1. THE test suite SHALL include a Journey_Contract JSON file at `contracts/approval-modal-keyboard.json` that covers the `reachableByTab` predicate for the primary Approve button in the Approval_Modal, with `maxSteps` set to a positive integer no greater than 20 and `review.state` set to `approved`.
2. THE test suite SHALL include a FAIL_Fixture static HTML page at `fixtures/approval-modal-fail.html` in which the primary Approve button of the Approval_Modal is not reachable by Tab within the reviewed `maxSteps` bound.
3. THE test suite SHALL include a PASS_Fixture static HTML page at `fixtures/approval-modal-pass.html` in which the primary Approve button of the Approval_Modal is reachable by Tab within the reviewed `maxSteps` bound using a semantic `<button>` element.
4. WHEN the Guardian_CLI `verify` command is run against `approval-modal-keyboard.json` with `--base-url` pointing to the FAIL_Fixture, THE Guardian_CLI SHALL produce a receipt with `status: 'FAIL'` and `provenance: 'local-runner'`.
5. WHEN the Guardian_CLI `verify` command is run against `approval-modal-keyboard.json` with `--base-url` pointing to the PASS_Fixture, THE Guardian_CLI SHALL produce a receipt with `status: 'PASS'` and `provenance: 'local-runner'`.
6. THE receipts produced by the Guardian_CLI `verify` runs described in criteria 4 and 5 SHALL be real Playwright receipts generated by actual browser execution; mocked receipts SHALL NOT satisfy this requirement.
7. THE Journey_Contract SHALL not contain any raw CSS selectors, XPath expressions, `javascript:` URIs, or inline script strings in any field.

---

### Requirement 13: Security and Data Boundaries

**User Story:** As a user of the TABLIFT live mission workspace, I want strict enforcement of data boundaries between the loopback session API, the agent tools, and the browser UI, so that no session action can leak credentials, evaluate arbitrary code, reach unauthorized external services, or expose the Capability_Token beyond the URL fragment.

#### Acceptance Criteria

1. THE Session_API SHALL bind exclusively to loopback addresses (`127.0.0.1` and `::1`); a startup check SHALL verify the bound interface and refuse to start if a non-loopback address is detected.
2. THE Session_API SHALL NOT log the Capability_Token in any log file, Event_Log entry, error message, response header, or response body field other than the designated `fragmentToken` creation response field.
3. THE Session_API SHALL NOT expose host environment variables to tool executors or model adapter calls; tool executor processes SHALL be spawned with an explicitly constructed minimal environment.
4. THE Session_API SHALL NOT follow HTTP redirects from `localhost` or `127.0.0.1` to any non-loopback origin during tool execution.
5. WHEN the Session_API's tool executor makes an outbound network request, THE Session_API SHALL restrict connections to `localhost` and `127.0.0.1` by default; requests to any other origin SHALL require an explicit per-session allowlist entry and SHALL be recorded in the Event_Log.
6. THE Mission_Workspace_UI SHALL sanitize all event data received from the Session_API before rendering it in the DOM; event payloads SHALL be rendered as text content, not inserted as raw HTML.
7. THE Mission_Workspace_UI SHALL NOT expose the Capability_Token in any element's visible text, attribute value, or ARIA label; the token SHALL remain exclusively in the URL fragment of the developer's browser session.
8. THE Session_API SHALL reject any `toolKinds` or `sourcePaths` allowlist value that contains null bytes, control characters (codepoints U+0000–U+001F and U+007F), or path traversal sequences (`../`, `..\`).
9. THE Session_API SHALL reject any `objective` field value exceeding 2048 characters; it SHALL reject any `message` or `rationale` field in a tool dispatch payload exceeding 4096 characters.
10. THE Approval_Modal SHALL display the full 64-character hash as plain text; it SHALL NOT truncate, shorten, or ellipsize the hash string in any display state.

---

### Requirement 14: Property-Based Tests

**User Story:** As a developer, I want fast-check property tests for the session API's budget enforcement, allowlist validation, conflict response shape, and patch hash logic, so that edge cases discovered by random input are caught before they affect the live mission runner.

#### Acceptance Criteria

1. THE test suite SHALL include a property test asserting that for all valid session creation payloads, the returned `fragmentToken` is a 64-character lowercase hex string and does not appear in any server log entry generated during the same test run.
2. THE test suite SHALL include a property test asserting that for all tool dispatch requests whose `toolKind` is not in the session's `toolKinds` allowlist, the Session_API returns HTTP 409 with an `errorCode` of `TOOL_NOT_ALLOWED`.
3. THE test suite SHALL include a property test asserting that for all sequences of tool dispatch actions that exhaust any single budget counter, the session transitions to `BLOCKED` and all subsequent dispatch requests return HTTP 409 with `errorCode: 'BUDGET_EXHAUSTED'`.
4. THE test suite SHALL include a property test asserting that for all pairs of distinct unified diff strings, `hashPatch(diffA) !== hashPatch(diffB)`; the hash function SHALL be deterministic across multiple calls with the same input.
5. THE test suite SHALL include a property test asserting that once `approvedContractHash` is set on a session, every subsequent contract approval request for that session returns HTTP 409 with `errorCode: 'CONTRACT_ALREADY_APPROVED'` regardless of the hash value supplied.
6. THE test suite SHALL include a property test asserting that for all valid session creation and cancellation sequences, the Event_Log contains a monotonically increasing sequence number for every entry, and no entry contains the Capability_Token string.
7. THE property tests SHALL use `fast-check` as the property-based testing library.
8. THE property tests SHALL run within the `npm test` script without requiring a running browser, an external network connection, or a live model provider.
