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

TABLIFT Capture records the native Tab and focus events for an explicitly selected Chrome document. A maintainer can turn the report into a reviewed Journey Contract. TABLIFT’s local agent requests bounded browser and source tools, drafts the requirement, and proposes a reviewable source patch. Guardian independently runs the frozen contract on the original and the repaired source. It also checks the requirement in CI.

## How we built it

We used Manifest V3, TypeScript, Vite, Playwright, Git worktrees and a local Ollama model. Scope, contract, and patch approval are separate. The model cannot issue a pass. The verifier runs clean browsers, checks exact approved targets, and records the actual outcomes.

Kiro’s native requirements-first workflow specified Journey Contracts. Its native bugfix workflow produced the CodeOrbit modal repair design and task breakdown. Parallel Kiro sessions authored the capture extension and workspace components. A separate Kiro reviewer identified the MV3 worker lifecycle as an evidence-loss risk. The released recorder persists active state and accepts events only from the original document. A native Kiro hook checked both TypeScript surfaces before the final scope review. A small Kiro Power exposes Guardian receipts through read-only MCP for release reviews. Codex helped integrate the final implementation and verification.

## Results

In the controlled workshop, a live local model mission produced a minimal native-button repair. Guardian observed a failure before repair, passed the identical approved contract after repair, and detected a deliberately reintroduced defect in the controlled suite. A benign added focus stop still passed and the independent Schedule help check held.

In separate MIT-licensed CodeOrbit source, we reproduced focus leaving the open Add a skill dialog and failing to return after Escape. The live model repair proposals were rejected before application. The Kiro-designed local correction passed the unchanged browser test. The upstream issue remains separate from our local result.

## Try it

1. Open the no-login application. Start the workshop recorder and use Tab.
2. Review the captured focus path. Switch to the repaired scenario and activate Continue with Enter.
3. Inspect the recorded browser receipts and model mission. Download the Chrome extension ZIP or follow the README to reproduce the local run.

## Links

- [Public application](https://sandrexa1111.github.io/tablift-kiroween-2026/)
- [Public GitHub repository](https://github.com/sandrexa1111/tablift-kiroween-2026)
- [Chrome extension ZIP](https://sandrexa1111.github.io/tablift-kiroween-2026/tablift-capture.zip)
- Public YouTube demo URL to insert after approved upload.

## Built with

Kiro, TypeScript, Manifest V3, Vite, Playwright, Zod, fast-check, Ollama, Git, GitHub Actions and GitHub Pages.

## Release notes

The public site offers local capture, contract review and recorded mission evidence. Live inference runs through the local developer CLI. Browser verification covers the reviewed keyboard interactions. Screen-reader and participant evaluations remain unmeasured.
