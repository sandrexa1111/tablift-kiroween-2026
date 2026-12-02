# Bugfix Requirements Document

## Introduction

The Focus Journey Map in `apps/web/src/sections/journey-map.ts` renders a series of `.journey-point` buttons, each representing one observed keyboard step. Each button carries an explicit `aria-label` whose token order does not match the order of the button's visible child text nodes. The visible children are `<span>` (sequence number), `<strong>` (tag name), `<small>` (key name), producing the ACCNAME-computed label `"N tag key"`. The `aria-label` is constructed as `"Step N tag key. stepDetails"` — the word "Step" is prepended, which axe-core's `label-content-name-mismatch` rule treats as a mismatch because the accessible name override does not begin with the same tokens as the visible text content. This violates WCAG 2.5.3 Label in Name (Level A) and is reported by Chromium axe-core when the Journey Map panel is loaded, as confirmed in `.tablift-local/workspace-tests.log`.

The defect is confined to the `aria-label` attribute assignment on lines 97–99 of `apps/web/src/sections/journey-map.ts`. No other files, visual rendering, or behavioral logic are affected by this fix.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a `.journey-point` button is created and its visible child nodes are `<span>N</span><strong>tag</strong><small>key</small>` THEN the system assigns an `aria-label` value of `"Step N tag key. stepDetails"`, whose first token (`"Step"`) is absent from the visible child text, causing the accessible name override to diverge from the ACCNAME-computed label

1.2 WHEN axe-core evaluates a `.journey-point` button against WCAG 2.5.3 Label in Name THEN the system fails the `label-content-name-mismatch` rule because the `aria-label` does not start with or substantially match the visible text content derived from the button's child nodes

### Expected Behavior (Correct)

2.1 WHEN a `.journey-point` button is created THEN the system SHALL assign an `aria-label` whose leading tokens match the visible child text sequence (sequence number, tag name, key name), so that the accessible name begins with the same content that the ACCNAME algorithm computes from the visible children

2.2 WHEN axe-core evaluates a `.journey-point` button against WCAG 2.5.3 Label in Name THEN the system SHALL pass the `label-content-name-mismatch` rule with no violation reported

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a `.journey-point` button is rendered THEN the system SHALL CONTINUE TO display the same three visible child nodes: `<span>` with the sequence number, `<strong>` with the tag name, and `<small>` with the key name, in that order

3.2 WHEN a `.journey-point` button is clicked THEN the system SHALL CONTINUE TO set `aria-current="step"` on the clicked button, remove it from the previously active button, and update the live status region with the text `"Step N · key → tag · stepDetails"`

3.3 WHEN the live status region (`role="status"`) is updated after a step button click THEN the system SHALL CONTINUE TO use the key-before-tag ordering (`"Step N · key → tag · stepDetails"`) unmodified

3.4 WHEN a failed `reachableByTab` check is rendered THEN the system SHALL CONTINUE TO append a `.journey-unreached` list item containing the target element name and the label `"Unreached in this run"` after the step buttons

3.5 WHEN the `journey-path` ordered list is rendered THEN the system SHALL CONTINUE TO carry the attribute `aria-label="Selected observed steps"` unchanged

3.6 WHEN any file outside `apps/web/src/sections/journey-map.ts` is considered THEN the system SHALL CONTINUE TO remain unmodified by this fix
