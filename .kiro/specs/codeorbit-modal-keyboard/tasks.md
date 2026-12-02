# Tasks — CodeOrbit Modal Keyboard Fix

## Overview

Five phases: environment setup, baseline verification (unfixed), source patch, fixed verification, and evidence dossier. Each phase is a prerequisite for the next.

## Tasks

# Implementation Plan: CodeOrbit Modal Keyboard Fix

The plan proceeds in five phases: environment setup, baseline verification (unfixed), source patch, fixed verification, and dossier. Each phase is a prerequisite for the next.

- [ ] 1. Set up the isolated worktree
  - [ ] 1.1 Create the Git worktree at `.tablift-local/codeorbit-fix-modal-keyboard/` from the pinned SHA `b1357bf77b60bbadde00f6c21ee68f98bdc55ea9` without touching the original `CodeOrbit/` clone
  - [ ] 1.2 Confirm the worktree `components.js` SHA matches the pinned commit (read first line of `git log -1` inside the worktree)
  - [ ] 1.3 Install Playwright and Chromium in the workspace (`npm init -y && npm install --save-dev playwright` in a `tests/` subdirectory or at workspace root, then `npx playwright install chromium`)
  - **Files**: `.tablift-local/codeorbit-fix-modal-keyboard/` (worktree), `package.json` and `node_modules/` for Playwright

- [ ] 2. Write and run the baseline (pre-fix) Playwright test
  - [ ] 2.1 Create `tests/modal-keyboard.test.mjs` with helpers to start Python `http.server`, launch Chromium with `serviceWorkers: 'block'`, and navigate to `index.html` in the worktree
  - [ ] 2.2 Implement test for P1 (Tab forward past last focusable element escapes modal — expected to fail on baseline)
  - [ ] 2.3 Implement test for P2 (Shift+Tab past first focusable element escapes modal — expected to fail on baseline)
  - [ ] 2.4 Implement test for P3 (Escape closes modal — expected to pass on baseline)
  - [ ] 2.5 Implement test for P4 (focus returns to trigger on close — expected to fail on baseline)
  - [ ] 2.6 Implement test for P5 (no focus side-effects outside modal lifecycle — expected to pass on baseline)
  - [ ] 2.7 Run the baseline suite; confirm P1, P2, P4 fail with meaningful assertion errors (not timeouts or missing-element errors); record exact output
  - **Files**: `tests/modal-keyboard.test.mjs`
  - **Relates to**: Requirements 1.1, 1.2, 1.3

- [ ] 3. Apply the patch to `components.js` in the worktree
  - [ ] 3.1 Add `FOCUSABLE_SELECTOR` constant and `_triggerMap`/`_trapMap` WeakMaps at module scope (before `openModal`)
  - [ ] 3.2 Modify `openModal`: record `document.activeElement` in `_triggerMap` before class mutations; replace the incomplete focusable selector with `FOCUSABLE_SELECTOR` (filtering disabled elements); create and register the focus-trap `keydown` handler in `_trapMap` on `document`
  - [ ] 3.3 Modify `closeModal`: remove the trap handler from `_trapMap` and `document`; retrieve and delete the trigger from `_triggerMap`; inside the existing `finish` callback (after `closing`+`active` are removed), call `trigger.focus()` when trigger `isConnected` and not disabled
  - [ ] 3.4 Leave `setupModalDismissHandlers`, `showConfirmDialog`, `openCommandPalette`, and `closeCommandPalette` unchanged
  - [ ] 3.5 Verify the diff is minimal: only `components.js` changed, no unrelated whitespace or style changes (run `git diff --stat` in the worktree)
  - **Files**: `.tablift-local/codeorbit-fix-modal-keyboard/assets/js/components.js`
  - **Relates to**: Requirements 2.1, 2.2, 2.3, 2.4

- [ ] 4. Run the fixed Playwright test suite
  - [ ] 4.1 Point the test server at the patched worktree and run all five contracts
  - [ ] 4.2 Confirm P1 passes: Tab from last focusable element wraps to first inside modal
  - [ ] 4.3 Confirm P2 passes: Shift+Tab from first focusable element wraps to last inside modal
  - [ ] 4.4 Confirm P3 passes: Escape still closes the modal within 300 ms
  - [ ] 4.5 Confirm P4 passes: focus returns to the trigger element after close by Escape, close button, backdrop click, and confirm button
  - [ ] 4.6 Confirm P5 passes: no focus side-effects outside modal lifecycle
  - [ ] 4.7 Verify that `button.modal-close-btn` is reachable by Tab inside an open modal (regression for the selector fix)
  - **Relates to**: Requirements 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6

- [ ] 5. Record the evidence dossier
  - [ ] 5.1 Create `docs/cases/codeorbit/README.md` with the case dossier template: upstream URL and issue number, MIT license confirmation, pinned SHA, environment (OS, Node version, Playwright version, Chromium revision from `npx playwright --version` and browser launch logs)
  - [ ] 5.2 Record exact commands to reproduce the baseline run and the fixed run
  - [ ] 5.3 Paste the baseline test output (showing P1/P2/P4 failures with assertion messages)
  - [ ] 5.4 Paste the fixed test output (all five contracts passing)
  - [ ] 5.5 Include the minimal `git diff` of `components.js`
  - [ ] 5.6 Note the unrelated `closeCommandPalette()` behavior on every Escape (not fixed, not regressed) and any remaining manual or screen-reader checks
  - [ ] 5.7 Record worktree path, that the original `CodeOrbit/` clone is untouched, and publication state (private local result, no upstream PR submitted)
  - **Files**: `docs/cases/codeorbit/README.md`

## Notes

- The original `.tablift-local/CodeOrbit/` clone must remain unmodified at all times. All changes go in the worktree at `.tablift-local/codeorbit-fix-modal-keyboard/`.
- The Playwright test must assert meaningful failures on the baseline (not timeouts or infrastructure errors) before the patch is applied.
- The unconditional `closeCommandPalette()` call on every Escape in `setupModalDismissHandlers` is a known pre-existing behavior. It is out of scope for this patch and must not regress.
- No upstream PR, issue comment, or screenshot publication without explicit user authorization.
