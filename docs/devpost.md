# TABLIFT — The Agentic Accessibility Engineer

## Tagline

From a broken keyboard journey to a verified repair that survives every release.

## Category

Frankenstein

## Project story

A keyboard user can see **Continue** on a registration form. Tab skips it. A screenshot shows the button but misses the behavior that made it unreachable.

TABLIFT turns that behavior into an engineering artifact. Capture records real Tab, Shift+Tab and focus transitions with the user’s permission. The Focus Journey Map shows what the browser observed. A developer reviews a Journey Contract that describes what the user should be able to do. TABLIFT’s private runtime investigates the approved source and proposes an exact patch. An independent Chromium runner tests the same frozen contract against the original and the isolated candidate. Guardian reruns the contract in CI.

## What we verified

- **An independently maintained app.** TABLIFT composed two local Qwen 3.5 9B edits for CodeOrbit’s reported Add a skill dialog defect. The earlier candidate restored the opener but let Tab escape. The controller combined its approved source with a subsequent model-generated keyboard edit. The original failed containment and restoration. The approved candidate reached ten distinct controls in each direction, restored the actual opener on Escape, and kept the sample-data control keyboard reachable. Both results were reproduced on the pinned revision in Chromium.
- A real local Qwen 3.5 4B mission proposed the Workshop source correction. It took six model calls, two tool operations and one repair attempt. Independent Chromium checks went from **FAIL to PASS** under the same contract. The unrelated Schedule help action still worked. A fresh V5 mission produced a distinct native-button patch and passed the same three keyboard requirements.
- Guardian reproduced **FAIL → PASS → FAIL → PASS** across the original, repaired, deliberately regressed and harmless-change fixtures.
- Capture 0.2.0 recorded through Chrome’s real toolbar using its declared permissions. The exported report preserved forward and reverse keyboard navigation while omitting both test input values.
- The public CodeOrbit dossier includes the exact runtime-generated source, actual approvals and independent receipts. It also credits the separately authored Kiro-guided patch, which passed as a separate control.

## Why Frankenstein

TABLIFT joins human interaction evidence, native browser automation, model reasoning, exact source editing, cryptographic artifact identity and deterministic regression testing. The agent proposes the repair. The browser earns the result. A team can inspect and rerun the evidence after the next release. A university maintaining a registration flow, a public agency maintaining a service portal, or a software company maintaining a shared component can keep the same reviewed requirement in its repository and see when a release breaks it.

## How Kiro helped

Kiro authored native feature and bugfix specifications, built parts of Capture and the private workspace, and created a fast-check suite that tested 420 generated requests against the running local API. A Kiro reviewer identified extension lifecycle and approval focus risks. In this sprint Kiro implemented exact-preimage source editing and authored 26 tests for ambiguity, overlap and request bounds. The tracked Kiro Power exposes Guardian receipts through read-only MCP. Codex integrated and tested the release. Runtime inference runs separately in Ollama.

## How to try it

Open the public app and select **Experience a verified repair**. Inspect CodeOrbit’s focus journey, exact AI-produced change and browser outcomes. Download the proof dossier or the Guardian contract. Then try the interactive Workshop barrier. To run live, install the pinned Node dependencies with `npm ci`, install Chromium with `npx playwright install chromium`, start Ollama with `qwen3.5:4b`, then run `npm run workspace` and open its private URL.

Live source repair covers explicitly scoped, clean local static Git projects. The published results cover specific keyboard interactions in Chromium. They do not establish full accessibility coverage or independent user adoption.

## Links

- [Public application](https://sandrexa1111.github.io/tablift-kiroween-2026/)
- [Public MIT source](https://github.com/sandrexa1111/tablift-kiroween-2026)
- [Chrome Capture ZIP](https://sandrexa1111.github.io/tablift-kiroween-2026/tablift-capture.zip)
- [Kiro write-up](https://github.com/sandrexa1111/tablift-kiroween-2026/blob/main/docs/kiro-usage.md)
- [CodeOrbit dossier](https://github.com/sandrexa1111/tablift-kiroween-2026/tree/main/docs/cases/codeorbit)
- [CodeOrbit runtime proof](https://github.com/sandrexa1111/tablift-kiroween-2026/blob/main/docs/cases/codeorbit/runtime-generated.proof.json)
- [Fresh Workshop mission proof](https://github.com/sandrexa1111/tablift-kiroween-2026/blob/main/docs/evaluation/v5/workshop-rerun.proof.json)
- [Actual Guardian CI results](https://github.com/sandrexa1111/tablift-kiroween-2026/actions/runs/46932723472)

## Required video field

Insert the **Public YouTube URL** of the 2:32 CodeOrbit demo. The verified 2:12 Workshop demo remains a fallback.

## Built with

TypeScript, Manifest V3, Kiro, Ollama, Playwright, Zod, Vite, fast-check, Git, GitHub Actions and GitHub Pages.
