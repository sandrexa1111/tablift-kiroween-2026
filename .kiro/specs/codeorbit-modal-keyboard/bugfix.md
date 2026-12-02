# Bugfix Requirements Document

## Introduction

CodeOrbit's modal system (`assets/js/components.js`) has two keyboard accessibility defects reported in upstream issue #14. First, there is no focus trap: once a modal opens, repeated Tab or Shift+Tab lets focus escape the modal backdrop and reach page content behind it. Second, `closeModal()` never records the element that was focused before the modal opened, so focus falls to `document.body` (or is lost entirely) when the modal closes. Together these defects leave keyboard-only users stranded — either behind a visually obscured backdrop or at an arbitrary position on the page after dismissing a dialog.

The fix is confined to `openModal`, `closeModal`, and `setupModalDismissHandlers` in `components.js`. It applies equally to the standard modals, the confirmation dialog (`showConfirmDialog`), and the command palette (`openCommandPalette` / `closeCommandPalette`), all of which route through the same open/close path.

Source: MIT-licensed CodeOrbit repository, pinned at SHA `b1357bf77b60bbadde00f6c21ee68f98bdc55ea9`.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a modal is open and the keyboard user presses Tab from the last focusable element inside the modal THEN the system moves focus to the first focusable element in the page behind the backdrop

1.2 WHEN a modal is open and the keyboard user presses Shift+Tab from the first focusable element inside the modal THEN the system moves focus to the last focusable element in the page behind the backdrop

1.3 WHEN a modal closes via Escape, the close button, backdrop click, or the confirm button THEN the system leaves focus on `document.body` or loses focus entirely instead of returning it to the trigger element

1.4 WHEN `openModal()` builds its focusable element list THEN the system excludes `a[href]`, `[tabindex]:not([tabindex="-1"])`, and `button.modal-close-btn`, so those elements are not reachable by Tab-wrapping logic

### Expected Behavior (Correct)

2.1 WHEN a modal is open and the keyboard user presses Tab from the last focusable element inside the modal THEN the system SHALL wrap focus to the first focusable element inside the same modal

2.2 WHEN a modal is open and the keyboard user presses Shift+Tab from the first focusable element inside the modal THEN the system SHALL wrap focus to the last focusable element inside the same modal

2.3 WHEN a modal closes via any means (Escape, close button, backdrop click, confirm button) THEN the system SHALL return focus to the element that held focus immediately before `openModal()` was called, provided that element is still in the DOM and not disabled

2.4 WHEN `openModal()` builds its focusable element list THEN the system SHALL use a selector that includes `a[href]`, `button` (including `.modal-close-btn`), `input:not([type="hidden"])`, `select`, `textarea`, and `[tabindex]:not([tabindex="-1"])`

### Unchanged Behavior (Regression Prevention)

3.1 WHEN no modal is open and the keyboard user navigates the page with Tab THEN the system SHALL CONTINUE TO move focus through page elements in document order without interference

3.2 WHEN a modal closes and the trigger element is no longer in the DOM or is disabled THEN the system SHALL CONTINUE TO leave focus on `document.body` as the safe fallback (no error thrown)

3.3 WHEN `setupModalDismissHandlers` handles an Escape keypress with no modal open THEN the system SHALL CONTINUE TO call `closeCommandPalette()` without throwing an error (existing behavior preserved, not changed in this patch)

3.4 WHEN `closeModal()` is called on a modal that is not currently active THEN the system SHALL CONTINUE TO exit early without side effects

3.5 WHEN a modal opens and the auto-focus timeout fires THEN the system SHALL CONTINUE TO focus the first interactive element inside the modal within 50 ms, as before

3.6 WHEN the closing animation completes (`animationend` or the 250 ms fallback) THEN the system SHALL CONTINUE TO remove the `active` and `closing` classes as before, with focus-return occurring before or at animation end
