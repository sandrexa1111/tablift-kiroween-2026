# Design Document — CodeOrbit Modal Keyboard Fix

## Overview

This design covers the minimal patch to `assets/js/components.js` that fixes the two keyboard accessibility defects in CodeOrbit's modal system (upstream issue #14). The change adds focus-trap logic and trigger-focus-return to `openModal` and `closeModal`. No other files are modified; no new dependencies are introduced.

The patch is applied in an isolated worktree at `.tablift-local/codeorbit-fix-modal-keyboard/`. The original clone at `.tablift-local/CodeOrbit/` is not touched. A Playwright Chromium browser test at `tests/modal-keyboard.test.mjs` verifies the five correctness contracts (P1–P5) against both the unfixed and fixed builds.

---

## Bug Details

**Source:** MIT-licensed CodeOrbit repository, pinned at SHA `b1357bf77b60bbadde00f6c21ee68f98bdc55ea9`.
**File:** `assets/js/components.js`
**Upstream issue:** https://github.com/LetsCook-Organization/CodeOrbit/issues/14

**Defect 1 — No focus trap.** `openModal()` focuses the first interactive element once, but installs no `keydown` listener to wrap Tab or Shift+Tab at the modal boundary. A keyboard user pressing Tab past the last focusable element inside the modal moves focus into the page behind the backdrop. The same applies in reverse for Shift+Tab.

**Defect 2 — No focus return on close.** `closeModal()` removes the `active` class and restores `body.overflow`, but never records the element that held focus before the modal opened, so after any close action (Escape, close button, backdrop click, confirm button) focus falls to `document.body` or is lost entirely.

**Additional gap — incomplete focusable selector.** The existing selector in `openModal` omits `a[href]`, `[tabindex]:not([tabindex="-1"])`, and `button.modal-close-btn`. This means those elements are unreachable by any wrap logic, and the close button itself is excluded.

---

## Expected Behavior

- While a modal is open, Tab from the last focusable element inside the modal wraps to the first.
- While a modal is open, Shift+Tab from the first focusable element wraps to the last.
- When a modal closes by any means, focus returns to the element that was focused immediately before `openModal()` was called, provided it is still in the DOM and not disabled. Otherwise focus falls to `document.body` as a safe fallback.
- The focusable element list includes `a[href]`, all `button` elements (including `.modal-close-btn`), `input:not([type="hidden"])`, `select`, `textarea`, and `[tabindex]:not([tabindex="-1"])`, with disabled elements filtered out.
- All existing behavior not related to focus trap and focus return is unchanged.

---

## Hypothesized Root Cause

The `openModal` function was written to focus the first element as a convenience, but without the broader WCAG 2.1 requirement (Success Criterion 2.1.2 — No Keyboard Trap, applied inversely here: the user must be trapped *inside* the dialog by design). No architectural hook existed to store the trigger or install a cleanup listener, so both features were simply absent rather than incorrectly implemented. The incomplete focusable selector reflects the same incomplete scope: only form elements were considered, not links or custom-tabindex elements.

---

## Fix Implementation

### State storage

A `WeakMap` keyed on modal `Element` stores the trigger reference per open call:

```javascript
const _triggerMap = new WeakMap(); // modal element → trigger element
```

A second `WeakMap` stores the active trap handler per modal so it can be removed precisely on close:

```javascript
const _trapMap = new WeakMap(); // modal element → keydown trap handler
```

`WeakMap` avoids memory leaks when modal elements are removed from the DOM, and keeps state local to the module without polluting the global scope or adding DOM attributes.

### Module-level constant

```javascript
const FOCUSABLE_SELECTOR =
  'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';
```

### `openModal(modalId)` — changes

1. Record trigger: `_triggerMap.set(modal, document.activeElement)` **before** any class mutations.
2. Existing class/attribute/overflow mutations remain unchanged.
3. Replace the focusable query selector with `FOCUSABLE_SELECTOR`; filter with `el => !el.disabled && !el.getAttribute('disabled')`.
4. Create the focus-trap handler, store in `_trapMap`, and register on `document`.
5. Auto-focus the first focusable element in the existing 50 ms `setTimeout` (unchanged timing).

**Focus-trap handler pseudocode:**

```
onTrapKeydown(e):
  IF e.key ≠ 'Tab' THEN return

  focusable ← live query of FOCUSABLE_SELECTOR inside modal, excluding disabled
  IF focusable.length = 0 THEN return

  first ← focusable[0]
  last  ← focusable[focusable.length - 1]

  IF e.shiftKey AND document.activeElement = first THEN
    e.preventDefault()
    last.focus()
  ELSE IF NOT e.shiftKey AND document.activeElement = last THEN
    e.preventDefault()
    first.focus()
  END IF
```

The focusable list is re-queried on every keypress (live query) so dynamically added or removed elements inside the modal are always current.

### `closeModal(modalId)` — changes

1. Remove the trap handler: `document.removeEventListener('keydown', _trapMap.get(modal))` and `_trapMap.delete(modal)`.
2. Retrieve the trigger: `const trigger = _triggerMap.get(modal); _triggerMap.delete(modal)`.
3. Existing `aria-hidden`, `body.overflow`, and animation logic remain unchanged.
4. Inside the animation `finish` callback, after `closing`+`active` are removed, restore focus:
   ```
   IF trigger AND trigger.isConnected AND NOT trigger.disabled THEN
     trigger.focus()
   END IF
   ```
   Placing focus-return inside `finish` ensures the modal is fully gone from the accessibility tree before focus moves.

### No changes to `setupModalDismissHandlers`

The existing Escape and click handlers already call `closeModal`, which now handles focus-return. The unconditional `closeCommandPalette()` call on every Escape (noted in the brief as a minor unrelated behavior) is preserved exactly as-is.

---

## Testing Strategy

### Playwright browser test (`tests/modal-keyboard.test.mjs`)

The test file is independent of the existing Node test runner. It uses Playwright's `chromium` channel directly.

**Setup:**
- Start a Python `http.server` on a free local port pointing at the worktree root.
- Launch Chromium with `serviceWorkers: 'block'` and no network access beyond `localhost`.
- Navigate to `index.html`.

**Test cases per contract:**

| Contract | Playwright action | Assertion |
|----------|-------------------|-----------|
| P1 | Open a modal; `page.keyboard.press('Tab')` N times from last focusable | `page.evaluate(() => document.activeElement)` is inside modal |
| P2 | Open a modal; `page.keyboard.press('Shift+Tab')` N times from first focusable | `document.activeElement` is inside modal |
| P3 | Open a modal; `page.keyboard.press('Escape')` | Modal element lacks `.active` within 300 ms |
| P4 | Record trigger; open modal; close by Escape / close button / backdrop / confirm | `document.activeElement === trigger` |
| P5 | Focus a page element; open and close a modal; check focus | Focus returned to recorded trigger |

**Baseline run (unfixed):** P1, P2, P4 must fail. P3, P5 must pass. This confirms the contracts are meaningful.

**Fixed run:** All five must pass.

### Worktree setup

```bash
# From .tablift-local/
git worktree add codeorbit-fix-modal-keyboard \
  --no-checkout --detach
cd codeorbit-fix-modal-keyboard
git checkout b1357bf77b60bbadde00f6c21ee68f98bdc55ea9 -- .
```

The patch (`assets/js/components.js` only) is applied here. The original `CodeOrbit/` directory is never modified.

---

## Correctness Properties

### Property 1: Tab forward wraps inside modal

**Validates: Requirements 2.1**

```pascal
// P1 — Containment
FOR ALL X WHERE X.kind = TAB_FORWARD
              AND modal is open
              AND X.sourceElement = last focusable element in modal DO
  result ← focusAfterTab(openModal'(X))
  ASSERT result ∈ focusableElements(modal)
END FOR
```

### Property 2: Shift+Tab wraps inside modal

**Validates: Requirements 2.2**

```pascal
// P2 — Reverse containment
FOR ALL X WHERE X.kind = TAB_BACKWARD
              AND modal is open
              AND X.sourceElement = first focusable element in modal DO
  result ← focusAfterShiftTab(openModal'(X))
  ASSERT result ∈ focusableElements(modal)
END FOR
```

### Property 3: Escape closes modal

**Validates: Requirements 3.3**

```pascal
// P3 — Preservation: Escape still closes
FOR ALL X WHERE X.kind = CLOSE_ESCAPE AND modal is open DO
  ASSERT modal.classList.contains('active') = false
         WITHIN 300ms OF keydown(Escape)
END FOR
```

### Property 4: Focus returns to trigger on close

**Validates: Requirements 2.3**

```pascal
// P4 — Fix Checking: trigger focus restored
FOR ALL X WHERE X.kind ∈ { CLOSE_ESCAPE, CLOSE_BUTTON, CLOSE_BACKDROP, CLOSE_CONFIRM }
              AND trigger.isConnected AND NOT trigger.disabled DO
  result ← document.activeElement AFTER closeModal'(X)
  ASSERT result = trigger
END FOR
```

### Property 5: No focus side-effects outside modal lifecycle

**Validates: Requirements 3.1**

```pascal
// P5 — Preservation: unrelated focus unaffected
FOR ALL X WHERE modal is NOT open DO
  focusBefore ← document.activeElement
  // any page interaction not involving openModal/closeModal
  focusAfter ← document.activeElement
  ASSERT focusBefore = focusAfter
         OR focusAfter changed ONLY due to explicit user navigation
END FOR
```

---

## Glossary

| Term | Definition |
|------|------------|
| Focus trap | A `keydown` listener that intercepts Tab and Shift+Tab at the modal boundary and wraps focus back inside the modal |
| Trigger element | The DOM element that held `document.activeElement` immediately before `openModal()` was called |
| `_triggerMap` | Module-level `WeakMap<Element, Element>` mapping each open modal to its trigger element |
| `_trapMap` | Module-level `WeakMap<Element, Function>` mapping each open modal to its active trap handler |
| `FOCUSABLE_SELECTOR` | CSS selector string matching all natively focusable, non-hidden element types |
| Worktree | An isolated Git working tree at `.tablift-local/codeorbit-fix-modal-keyboard/` where the patch is applied without touching the original `CodeOrbit/` clone |
| Baseline run | Playwright test execution on the unfixed source, expected to fail P1, P2, P4 |
| Fixed run | Playwright test execution on the patched source, expected to pass P1–P5 |
