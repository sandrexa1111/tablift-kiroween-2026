# CodeOrbit modal focus

An independent MIT-licensed study tracker let Shift+Tab move from the open **Add a skill** dialog to background controls. Escape left focus on the document body. We reproduced both behaviors on the pinned upstream commit `b1357bf77b60bbadde00f6c21ee68f98bdc55ea9`. The issue was open when checked on December 4, 2026. [Upstream issue](https://github.com/LetsCook-Organization/CodeOrbit/issues/14) · [Original license](UPSTREAM-LICENSE)

## Verified runtime repair

TABLIFT composed two Qwen 3.5 9B source edits from separate missions. The earlier edit passed opener restoration and sample-data reachability but failed containment in Chromium. A later model generated a native Tab boundary edit. TABLIFT checked the earlier patch identity, verified the inputs shared the exact original preimage, and composed the nonoverlapping edits without hand-editing the source. A runtime critic reviewed the combined proposal. The operator approved its exact hash before the controller applied it to an isolated Git worktree. The original failed two of three assertions. The approved candidate passed all three, including ten distinct controls in each direction and Escape restoration. A fresh browser rerun also passed.

[Runtime proof and mission journal](runtime-generated.proof.json) · [Exact runtime patch](runtime-generated.patch) · [Frozen contract](runtime-generated.contract.json) · [Fresh upstream reproduction](../../evaluation/v6/runtime-reproduction.json) · [Rejected proposals and independent checks](../../evaluation/v6/README.md)

Chromium pressed Tab and Shift+Tab 12 times each and reached at least ten distinct controls per direction in the Add a skill dialog. The threshold covers movement and containment in the pinned interaction. The patch keeps the last focused element in module state and uses the dialog’s current form controls. Other dialogs, concurrent modal transitions, additional focusable element types, assistive technology and browsers may require a wider maintainer review. The validated candidate remains a local patch.

## Reproduce the runtime repair

From the TABLIFT root with dependencies and Chromium installed:

```sh
npx --no-install tsx docs/cases/codeorbit/reproduce.ts
```

This command fetches only the pinned commit, applies the published diff to a temporary detached copy, verifies both source files against the dossier, and runs the same frozen Journey Contract. It prints both Chromium outcomes as JSON and removes the temporary checkout when finished. It requires Git and access to the public upstream repository. To keep both source copies for inspection, use the manual commands below.

Pass `--include-partial` to verify the exact earlier Qwen opener edit in another detached copy. Under the final frozen contract, opener restoration and sample-data reachability passed while focus containment still failed. [Three-source browser reproduction](../../evaluation/v6/runtime-reproduction-with-partial.json)

```sh
git clone https://github.com/LetsCook-Organization/CodeOrbit.git codeorbit-base
git -C codeorbit-base checkout --detach b1357bf77b60bbadde00f6c21ee68f98bdc55ea9
git -C codeorbit-base worktree add --detach ../codeorbit-runtime b1357bf77b60bbadde00f6c21ee68f98bdc55ea9
git -C codeorbit-runtime -c apply.whitespace=nowarn apply "$PWD/docs/cases/codeorbit/runtime-generated.patch"
npm run guardian -- check-dossier docs/cases/codeorbit/runtime-generated.proof.json
npx --no-install tsx docs/cases/codeorbit/verify.ts codeorbit-base codeorbit-runtime docs/cases/codeorbit/runtime-generated.contract.json
```

## Earlier correction and capture

TABLIFT Capture collected 40 browser events in a local Chromium run with a test-only loopback permission. The report describes the journey without typed text. A genuine local model mission proposed the executable contract. Both of its source proposals were rejected by validation before any write. The independently reviewed local source correction follows the Kiro bugfix design. It restores the actual opener and wraps keyboard focus within the dialog. The original failed both assertions. The local repair passed both and retained keyboard access to the sample-data control.

[Capture](../../evaluation/codeorbit-capture.json) · [Runtime experiment](mission-public.json) · [Frozen contract](journey.json) · [Minimal patch](focus-repair.patch) · [Browser receipts](browser-receipts.json)

## Reproduce

From the TABLIFT repository root with dependencies installed:

```sh
git clone https://github.com/LetsCook-Organization/CodeOrbit.git codeorbit-base
git -C codeorbit-base checkout --detach b1357bf77b60bbadde00f6c21ee68f98bdc55ea9
git -C codeorbit-base worktree add --detach ../codeorbit-fixed b1357bf77b60bbadde00f6c21ee68f98bdc55ea9
git -C codeorbit-fixed apply "$PWD/docs/cases/codeorbit/focus-repair.patch"
npx --no-install tsx docs/cases/codeorbit/verify.ts codeorbit-base codeorbit-fixed
```

The local verifier serves the app without its external chart or icon scripts, uses a clean Chromium context, opens the dialog with Enter, and exercises Tab, Shift+Tab and Escape. This case does not cover every CodeOrbit dialog, browser or assistive technology. The patch has been verified locally. Upstream submission and deployment have not occurred.

## TABLIFT 4.0 runtime experiment

Five local Qwen missions returned to the original pinned revision. The runtime received scoped source, reviewed keyboard evidence and, in later runs, exact inspection or parser feedback. The separately authored correction was withheld. Each independently run original contract failed containment and opener restoration while leaving the sample-data check passing.

The Qwen 3.5 4B reports show a syntactically broken Escape candidate, a later parser rejection and a provider failure during staged synthesis. Qwen 3.5 9B reached review with a parseable patch that depended on an undefined event variable and omitted Tab wrapping. The independent critic called out the event defect and the operator declined the exact patch. The follow-up variants hit JavaScript parser errors or failed to return a usable structured response. The five missions recorded 40 model calls, 14 tool calls and 9 bounded repair attempts. No V4 runtime candidate was approved for application on CodeOrbit, so there is no runtime-generated passing receipt for this case. [V4 runtime receipts](runtime-v4.json)

The separately authored Kiro-guided correction passed the frozen contract again in the V4 reproduction, including access to the sample-data control. The local verification and source patch are available for maintainers. [Fresh Chromium receipts](../../evaluation/v4/codeorbit-maintainer-rerun.json)

## Full-cycle V5 verification

Chromium observed ten visible enabled controls in the open dialog. The additional reviewed contract presses Tab and Shift+Tab 12 times each and requires at least ten distinct controls per direction. It also checks Escape restoration and the unrelated sample-data control. The original failed containment and restoration. The separately authored Kiro-guided correction and the runtime-generated combination each passed three assertions. Across the sprint, 15 scoped missions recorded 18 repair attempts, 120 model calls and 32 tool calls. [Full-cycle contract](../../evaluation/v5/codeorbit-full-cycle-contract.json) · [Original and paired repair outcomes](../../evaluation/v5/codeorbit-full-cycle-control.json) · [Runtime trial ledger](runtime-v5.json)

## Reproduce the live runtime experiment

Use the untouched `codeorbit-base` checkout from the reproduction above. Make the model available to an approved loopback Ollama instance. This scope uses the documented route, target, and independent assertions from the pinned contract. The scope authorizes only the modal implementation for source inspection.

```sh
mkdir -p .tablift-runs
jq --arg source "$(cd codeorbit-base && pwd)" '
  {objective: .expected, repo: $source,
   revision: "b1357bf77b60bbadde00f6c21ee68f98bdc55ea9", publicRoot: ".",
   route, target, checks, localActivation: true, source: ["assets/js/components.js"],
   evidence: [
     {id: "focus-escape", observation: "Shift+Tab reached a background button. Escape left focus on the document body."},
     {id: "focus-opener", observation: "The opener was reached by native Tab and opened with Enter."}
   ],
   provider: {kind: "ollama", model: "qwen3.5:9b", ollamaReasoning: true},
   budgets: {modelCalls: 12, toolCalls: 18, attempts: 2, activeMs: 420000,
     inputTokens: 24000, outputTokens: 7000}}
' docs/cases/codeorbit/journey.json > .tablift-runs/codeorbit-scope.json
npm run workspace -- --scope .tablift-runs/codeorbit-scope.json --state-root .tablift-runs/codeorbit-live
```

Open the private address from the terminal. Review scope, intended behavior and the exact proposed changes. Record the original failure before authorizing a candidate. The same browser contract runs against any approved detached candidate. The local model and source-controller decisions can vary, so report the observed outcomes with the exact receipt.
