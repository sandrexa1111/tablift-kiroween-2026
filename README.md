# TABLIFT

**The agentic accessibility engineer. Discover. Repair. Protect.**

TABLIFT records real keyboard barriers, turns reviewed intent into a portable Journey Contract, and runs an independent browser test against the original and the repaired source. Guardian keeps the requirement in CI.

[Open the no-login workspace](https://sandrexa1111.github.io/tablift-kiroween-2026/) · [Download TABLIFT Capture](https://sandrexa1111.github.io/tablift-kiroween-2026/tablift-capture.zip)

## Try it

Choose **Experience a verified repair** to see two recorded Qwen edits for CodeOrbit and the independent Chromium outcomes. Download its dossier, then run `npm run guardian -- check-dossier tablift-codeorbit-repair-proof.json` to validate the recorded artifact bindings. Use a fresh browser rerun to reproduce the behavior.

1. Open **Browser Capture**, start recording, and press Tab through the workshop. The original skips Continue. The repaired variant accepts Tab and Enter.
2. Open **Focus Journey Map** for the independently reported CodeOrbit dialog. Compare the observed focus paths and review the exact source correction and browser assertions.
3. Open **Guardian** to see four regression outcomes. **Agent Observatory** contains a recorded, genuinely executed local model mission.

Chrome Capture can record your authorized browser page. Extract the ZIP, enable Developer mode at `chrome://extensions`, and choose **Load unpacked**. Open TABLIFT Capture from the toolbar and choose **Start**. Close the popup, use Tab or Shift+Tab on the page, then reopen Capture to stop and export. A page change or tab switch ends the recording. Import the report into **Capture Reports** for the focus map. Capture stores projected focus and Tab metadata locally.

## Verified engineering results

| Check | Observed outcome |
| --- | --- |
| CodeOrbit, original / opener-only / composed | **FAIL → FAIL → PASS** on a fresh checkout under the same frozen Chromium contract. The composed candidate reached at least ten distinct controls per direction across 12 key presses, restored the opener on Escape, and kept sample data keyboard reachable. |
| Exact source composition | Independent artifact replay reconstructed both recorded approved patch hashes and the exact combined bytes without another model call. |
| Rejection controls | Five deliberate negative controls were rejected, including a changed proof with a recomputed outer digest that disagreed with the approved patch identity. |
| Workshop and Guardian | A fresh Qwen Workshop repair passed all three assertions. Guardian independently reproduced **FAIL → PASS → FAIL → PASS** across the original, repaired, deliberately regressed and harmless-change fixture. |
| Testing and runtime scope | 49 automated tests passed, including 26 Kiro-authored source-anchor tests. The external V5 experiment recorded 120 model calls, 32 tool calls and 18 attempts across 15 missions. Many proposals were invalid or incomplete. |

Run the published CodeOrbit patches from fresh isolated copies with `npx --no-install tsx docs/cases/codeorbit/reproduce.ts --include-partial` after installing Chromium. The two Qwen edits came from separate recorded missions, and the final combination required exact operator approval. Behavioral coverage is one Chromium dialog on the pinned revision. Artifact hashes check local consistency. [Receipts and replay commands](docs/evaluation/v6) · [Kiro write-up](docs/kiro-usage.md)

## Run locally

Use Node.js 22.12 or newer, npm and Git.

```sh
npm ci
npx playwright install chromium
npm run dev
npm run typecheck
npm test
npm run test:extension
npm run guardian -- proof
npm run build
```

The built site is in `apps/web/dist`. The installation ZIP is also in `apps/extension/dist`. For browser QA, pass the Vite URL to `npm run test:workspace -- http://127.0.0.1:4173`.

## Keep the repair in CI

```sh
npm run guardian -- validate fixtures/workshop/contract.json
npm run guardian -- verify CONTRACT.json --origin http://127.0.0.1:3000 --revision REVISION --out receipt.json
npm run guardian -- compare before.json after.json
```

Guardian exits 0 on pass, 1 on an assertion failure, and 2 for invalid input, setup failure or review. Keyboard activation requires `--allow-local-activation` and an explicitly authorized harmless local effect. Use test IDs, DOM IDs or exact reviewed role/name pairs. The browser uses its native Tab, Shift+Tab, Enter and Escape behavior. Test limits and the browser build are in the receipts. The [GitHub Actions workflow](.github/workflows/guardian.yml) runs the repaired sample and the deliberate-regression exercise.

## Run a live mission in the browser

Install the Node dependencies and Chromium as above. Start an authorized loopback Ollama instance and make `qwen3.5:4b` available, then run:

```sh
npm run workspace
```

Open the private address from the terminal. The Workshop project includes a disposable pinned repository. Read and approve the exact scope. Launch investigation, review the intended behavior, run the original source, inspect the exact candidate and critic, and approve a local isolated test. Guardian exports the frozen contract and a CI step. The private URL grants control of that local session. Keep it private and use the same local tab during the work.

To offer your own pinned static checkout, write a scope JSON using the same structure as the one created by `node scripts/workshop-scope.mjs .tablift-runs/example`. Pass `npm run workspace -- --scope path/to/scope.json --state-root .tablift-runs/my-workspace`. Repeat `--scope` to offer several approved projects. A state root resumes matching scope hashes across server restarts. Cloud configuration and explicit consent apply in the workspace as well.

## Run a model mission from the CLI

Start an approved loopback Ollama instance and make the chosen model available locally. The recorded experiment used Ollama 0.40.19 and `qwen3.5:4b`. [Ollama setup](https://docs.ollama.com/) · [Model details](https://ollama.com/library/qwen3.5:4b)

From a clean checkout, prepare a disposable source repository and review the displayed scope.

```sh
mkdir -p .tablift-runs
node scripts/workshop-scope.mjs .tablift-runs/example
npm run mission -- scope --scope .tablift-runs/example/scope.json
npm run mission -- init --state .tablift-runs/example/mission --scope .tablift-runs/example/scope.json --approve SCOPE_HASH
npm run mission -- investigate --state .tablift-runs/example/mission
npm run mission -- show-contract --state .tablift-runs/example/mission
npm run mission -- approve-contract --state .tablift-runs/example/mission --approve DRAFT_HASH
npm run mission -- repair --state .tablift-runs/example/mission
npm run mission -- show-patch --state .tablift-runs/example/mission
npm run mission -- approve-patch --state .tablift-runs/example/mission --approve PATCH_HASH
npm run mission -- export --state .tablift-runs/example/mission --out mission-receipt.json
```

Review the contract’s intended behavior before approving it. You can revise its wording with `review-contract --approve DRAFT_HASH --expected "…"`. Inspect the exact change and critic’s concerns before approving a patch. An assertion failure can feed a second repair attempt. A later proposal requires its own approval. Use `status`, `cancel` or `recover` to inspect, stop or resolve an interrupted mission.

The CLI supports Ollama, compatible loopback inference, Gemini and Anthropic. Cloud activation requires `--confirm-cloud` and the separate server-side `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`. Local Ollama is the tested provider. [Provider decisions and current terms](docs/provider-research.md)

## Architecture and evidence

- Capture is Manifest V3 and records only the explicitly selected top-level document. It stores projected metadata locally and stops on a tab switch, document change, time limit or explicit stop.
- The local workspace and mission CLI share a controller that runs role-specific structured model requests and scoped browser and source tools. It pauses for exact-hash contract and patch review. It checks the Git revision and preimages before applying source in a detached worktree.
- Guardian performs the actual pass/fail decision. It starts a fresh browser, restricts network to the authorized local origin and never loads credentials from a browser profile.
- The public surface is a static local-in-browser workspace. Live inference runs in the restricted loopback workspace or developer CLI. Recorded public receipts show actual past runs.
- [V5 release evidence](docs/v5-release.md) · [Controlled fixture results](docs/cases/controlled/README.md) · [CodeOrbit repair dossier](docs/cases/codeorbit/README.md) · [Evaluation](docs/evaluation/v5/README.md) · [Kiro usage](docs/kiro-usage.md)

## Supported scope

The source agent operates on vetted, clean static Git projects. Browser workflows with saved authentication, cross-origin frames, complex setup and closed shadow roots require review. The automated Chrome recording test uses a disposable loopback grant. An independent native toolbar session verified unpacked Capture end to end using its actual activeTab permissions. See the release evidence for the versions and methods tested. The browser verification covers the reviewed interactions. TABLIFT does not certify accessibility or substitute for assistive-technology and user testing. A Git worktree isolates edits from the source checkout but is not an operating-system sandbox.

[MIT license](LICENSE) · [Third-party notices](THIRD_PARTY.md) · [Privacy and boundaries](docs/security.md)
