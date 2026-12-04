# TABLIFT — The Agentic Accessibility Engineer

## Tagline

From a broken keyboard journey to a verified repair that survives every release.

## Category

Frankenstein

## Project story

A keyboard user can see **Continue** on a registration form. Tab skips it. A screenshot shows the button but misses the behavior that made it unreachable.

TABLIFT turns that behavior into an engineering artifact. Capture records real Tab, Shift+Tab and focus transitions with the user’s permission. The Focus Journey Map shows what the browser observed. A developer reviews a Journey Contract that describes what the user should be able to do. TABLIFT’s private runtime investigates the approved source and proposes an exact patch. An independent Chromium runner tests the same frozen contract against the original and the isolated candidate. Guardian reruns the contract in CI.

## What we verified

- A real local Qwen 3.5 4B mission proposed the Workshop source correction. It took six model calls, two tool operations and one repair attempt. Independent Chromium checks went from **FAIL to PASS** under the same contract. The unrelated Schedule help action still worked.
- Guardian reproduced **FAIL → PASS → FAIL → PASS** across the original, repaired, deliberately regressed and harmless-change fixtures.
- Capture 0.2.0 recorded through Chrome’s real toolbar using its declared permissions. The exported report preserved forward and reverse keyboard navigation while omitting both test input values.
- CodeOrbit’s independently reported dialog defect reproduced at a pinned upstream revision. The separately authored Kiro-guided correction passed containment in both directions, Escape focus restoration, and unrelated sample-data reachability. The public dossier records the exact source provenance and earlier runtime outcomes.

## Why Frankenstein

TABLIFT joins human interaction evidence, native browser automation, model reasoning, exact source editing, cryptographic artifact identity and deterministic regression testing. The agent proposes the repair. The browser earns the result. A team can inspect and rerun the evidence after the next release. A university maintaining a registration flow, a public agency maintaining a service portal, or a software company maintaining a shared component can keep the same reviewed requirement in its repository and see when a release breaks it.

## How Kiro helped

Kiro authored native feature and bugfix specifications, built parts of Capture and the private workspace, and created a real fast-check suite that tested 420 generated requests against the running local API. A Kiro reviewer identified extension lifecycle and approval focus risks. A native review hook ran TypeScript checks. The tracked Kiro Power exposes Guardian receipts through read-only MCP. Codex integrated and tested the release. Runtime inference runs separately in Ollama.

## How to try it

Open the public app and select **Experience a verified repair**. Inspect the focus journey, exact AI-produced change and independent browser outcomes. Download the proof dossier or the Guardian contract. To run live, install the pinned Node dependencies with `npm ci`, install Chromium with `npx playwright install chromium`, start Ollama with `qwen3.5:4b`, then run `npm run workspace` and open its private URL.

Live source repair covers explicitly scoped, clean local static Git projects. The published results cover specific keyboard interactions in Chromium. They do not establish full accessibility coverage or independent user adoption.

## Links

- [Public application](https://sandrexa1111.github.io/tablift-kiroween-2026/)
- [Public MIT source](https://github.com/sandrexa1111/tablift-kiroween-2026)
- [Chrome Capture ZIP](https://sandrexa1111.github.io/tablift-kiroween-2026/tablift-capture.zip)
- [Kiro write-up](https://github.com/sandrexa1111/tablift-kiroween-2026/blob/main/docs/kiro-usage.md)
- [CodeOrbit dossier](https://github.com/sandrexa1111/tablift-kiroween-2026/tree/main/docs/cases/codeorbit)
- [Actual Guardian CI results](https://github.com/sandrexa1111/tablift-kiroween-2026/actions/runs/46932723472)

## Required video field

Insert the **Public YouTube URL** of the verified 2:12 fallback demo or its eventual replacement.

## Built with

TypeScript, Manifest V3, Kiro, Ollama, Playwright, Zod, Vite, fast-check, Git, GitHub Actions and GitHub Pages.
