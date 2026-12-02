# Devpost entry

## Project name

TABLIFT — The Agentic Accessibility Engineer

## Tagline

Turn a real keyboard barrier into a verified repair that survives every release.

## Category

Frankenstein

## Inspiration

A keyboard user can see a control they cannot reach. A developer can receive a screenshot and still have no way to reproduce the problem. We built TABLIFT to connect that moment to an executable engineering requirement and a browser test.

## What it does

TABLIFT Capture records native Tab and focus events on an explicitly selected Chrome page. The Focus Journey Map shows where focus moved and where it escaped. A maintainer turns the observed barrier into a reviewed Journey Contract. In the private local workspace, TABLIFT requests bounded browser and source tools, drafts the requirement, and proposes an exact patch for approval. Guardian independently runs the frozen contract against the original and candidate source, then carries it into CI.

## How we built it

We used Manifest V3, TypeScript, Vite, Playwright, Git worktrees and a local Ollama model. Scope, contract, and patch approval are separate. The model cannot issue a pass. The verifier runs clean browsers, checks exact approved targets, and records the actual outcomes.

Kiro’s native requirements-first workflow specified Journey Contracts. Its native bugfix workflow produced the CodeOrbit modal repair design and task breakdown. Parallel Kiro sessions authored the capture extension and workspace components. A separate Kiro reviewer identified the MV3 worker lifecycle as an evidence-loss risk. The released recorder persists active state and accepts events only from the original document. A native Kiro hook checked both TypeScript surfaces before the final scope review. A small Kiro Power exposes Guardian receipts through read-only MCP for release reviews. For V4, Kiro drafted the native local-workspace specification and initial loopback API, documented a real screen-label bug, and independently reviewed the approvals and evidence. Codex completed integration and verified the runtime workflow in Chromium.

## Results

In a controlled Workshop project, an operator used the actual local UI to run Qwen 3.5 4B, review its Journey Contract and exact runtime proposal, and approve a native-button repair. The recorded run used six model calls, two requested tools and one repair attempt. Guardian observed a failure before repair, passed the identical approved contract after repair, and detected a deliberately reintroduced defect in the controlled suite. A benign added focus stop still passed and the independent Schedule help check held.

In separate MIT-licensed CodeOrbit source, we reproduced focus leaving the open Add a skill dialog and failing to return after Escape. We ran five V4 local missions with Qwen 3.5 4B and 9B against the pinned source. No runtime proposal cleared validation and review. A separately authored Kiro-guided local correction passed the unchanged browser test. The upstream issue remains separate from our local result.

## Try it

1. Open the no-login workspace. Choose **Browser Capture**, start the workshop recorder, and press Tab.
2. Open **Focus Journey Map** for CodeOrbit’s observed dialog path. Use **Verification Lab** and **Guardian** to follow the exact checks.
3. Download Chrome Capture or run `npm run workspace` to launch a private mission with your approved provider.

## Links

- [Public application](https://sandrexa1111.github.io/tablift-kiroween-2026/)
- [Public GitHub repository](https://github.com/sandrexa1111/tablift-kiroween-2026)
- [Chrome extension ZIP](https://sandrexa1111.github.io/tablift-kiroween-2026/tablift-capture.zip)
- Demo video file prepared for YouTube. Insert the public YouTube URL after upload.

## Built with

Kiro, TypeScript, Manifest V3, Vite, Playwright, Zod, fast-check, Ollama, Git, GitHub Actions and GitHub Pages.

## Release notes

The public site offers capture, the keyboard map, contract export and actual recorded evidence without sign-in. Live inference runs through a same-origin loopback workspace or the local CLI. This release reports the specific Chromium interactions tested. Screen-reader and participant evaluations remain unmeasured.
