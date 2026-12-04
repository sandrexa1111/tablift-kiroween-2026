# TABLIFT — The Agentic Accessibility Engineer

## Tagline

From a broken keyboard journey to a verified repair that survives every release.

## Category

Frankenstein

## Project description

On the original CodeOrbit study tracker, a keyboard user can open **Add a skill**, press Shift+Tab, and land on a control behind the dialog. After Escape, focus lands on the page body. We reproduced the reported defect on the pinned upstream revision and produced a locally verified source correction from two separate Qwen missions.

### From a human barrier to a regression test

TABLIFT Capture records the keyboard and focus sequence with the user’s permission. The report keeps raw typed text and field values out of the evidence. A developer reviews a Journey Contract that expresses what the person should be able to do. TABLIFT freezes the approved requirement before testing the original. Its local runtime inspects explicitly approved source and proposes changes. An operator approves the exact patch hash. Independent Chromium runs the same contract against an isolated candidate, and Guardian turns it into a regression check for future releases.

### Two partial edits became one verified repair

The first Qwen 3.5 9B edit restored the actual opener but still let keyboard focus escape. A later mission generated a keyboard-boundary edit. TABLIFT validated both original source preimages and composed the nonoverlapping edits. A separate model critique and exact operator approval preceded the browser run. A fresh upstream reproduction gave the same result under one frozen contract.

| Source | Dialog containment | Escape restoration | Sample data reachable |
| --- | --- | --- | --- |
| Pinned original | FAIL | FAIL | PASS |
| Earlier Qwen edit | FAIL | PASS | PASS |
| Approved composition | PASS | PASS | PASS |

The approved copy reached at least ten distinct controls per direction across 12 native key presses. The downloadable proof carries the actual model, patch, contract, approvals, and browser receipts. An independent artifact replay reconstructed both approval hashes and the exact composed bytes. [CodeOrbit case and reproduction](https://github.com/sandrexa1111/tablift-kiroween-2026/tree/main/docs/cases/codeorbit)

### See what the system rejects

The walkthrough includes recorded syntax and overlapping-anchor rejections and the opener-only candidate’s genuine browser failure. Intentional controls also rejected an ambiguous source match and an inconsistent proof even after its outer digest was recomputed. The digests bind artifacts to their recorded identities. The browser test establishes the reviewed behavior. Guardian independently reproduced **FAIL → PASS → FAIL → PASS** on two Workshop changes and a deliberately reintroduced regression. [Replays and negative controls](https://github.com/sandrexa1111/tablift-kiroween-2026/tree/main/docs/evaluation/v6)

### How Kiro helped

Kiro authored native feature and bugfix specifications, built parts of Capture and the private workspace, and produced a fast-check suite that sent 420 generated requests to the running local API. A Kiro reviewer identified Capture lifecycle and focus-provenance risks. The tracked Guardian Evidence Power exposed actual receipts through read-only MCP. Kiro CLI 3.8.1 authored the source-preimage editor and 26 tests. Those tests cover ambiguity, overlap, bounds, and offsets. Codex integrated and verified the release. Separate local Ollama sessions ran Qwen for the repairs. [Kiro write-up](https://github.com/sandrexa1111/tablift-kiroween-2026/blob/main/docs/kiro-usage.md)

### Why Frankenstein

TABLIFT connects human interaction evidence, browser automation, model reasoning, exact source composition, independent verification, and CI. An engineer can take an observed barrier through the whole workflow and leave a runnable safeguard in their repository. The same workflow can support a university registration portal, a public service, or a team’s shared UI components.

### Try it

Choose **Experience a verified repair** in the no-login workspace. Compare the recorded CodeOrbit keyboard journeys, inspect the two edits, and download the proof. Then try the live Workshop keyboard exercise. For private local inference, clone the repository, run `npm ci` and `npx playwright install chromium`, start Ollama with `qwen3.5:4b` available, and run `npm run workspace`. Open the private address from the terminal.

### Scope

The CodeOrbit correction was verified locally on one dialog in Chromium. Upstream acceptance, deployment, and user adoption remain unverified. The V5 external experiment recorded 120 model calls, 32 tool operations and 18 attempts across 15 missions. Many proposals needed rejection or further work. Live patching is scoped to explicitly approved local static Git projects. The CodeOrbit application is the independently maintained MIT-licensed test target. TABLIFT includes reviewed evidence and a proposed patch. See the repository’s third-party notices for dependencies and case attribution.

## Links and media fields

- [Public application](https://sandrexa1111.github.io/tablift-kiroween-2026/)
- [Verified walkthrough](https://sandrexa1111.github.io/tablift-kiroween-2026/#walkthrough)
- [MIT source and tracked .kiro](https://github.com/sandrexa1111/tablift-kiroween-2026)
- [Chrome Capture ZIP](https://sandrexa1111.github.io/tablift-kiroween-2026/tablift-capture.zip)
- [CodeOrbit proof dossier](https://github.com/sandrexa1111/tablift-kiroween-2026/blob/main/docs/cases/codeorbit/runtime-generated.proof.json)
- [Guardian Actions](https://github.com/sandrexa1111/tablift-kiroween-2026/actions/workflows/guardian.yml)
- **Video URL** — paste the actual Public YouTube URL after checking signed-out playback.
- **Cover image** — use `TABLIFT_DEVPOST_COVER.png`.

## Built with

TypeScript, Manifest V3, Kiro, Ollama, Playwright, Zod, Vite, fast-check, Git, GitHub Actions, GitHub Pages.
