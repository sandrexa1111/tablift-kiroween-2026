# Release evidence

## Verified public deliverables

- [Public demo](https://sandrexa1111.github.io/tablift-kiroween-2026/) loads without credentials. A fresh Playwright browser exercised both keyboard scenarios, loaded a recorded report and downloaded the ZIP. A 390 px viewport had no horizontal overflow. The exercised workspace outside its intentionally broken fixture returned zero violations in an axe-core WCAG-tagged scan.
- [Chrome MV3 extension](https://sandrexa1111.github.io/tablift-kiroween-2026/tablift-capture.zip) unpacked cleanly and matched the local build’s SHA-256 `dac7c9a6e21ded0b98cf7040f273f8f50be1831b9e98ebd4a7fb04670af47464`. Browser tests covered native forward and reverse actions, a private-value canary, untrusted key denial, stop, same-origin reload and tab switch. Actual recording in automation used a temporary loopback permission. The unmodified package loaded in a separate clean Chromium profile with no host grant.
- [Guardian Actions](https://github.com/sandrexa1111/tablift-kiroween-2026/actions/workflows/guardian.yml) runs the executable browser contract, deliberate regression and guard checks. [Static deployment](https://github.com/sandrexa1111/tablift-kiroween-2026/actions/workflows/pages.yml)
- [Live local model evidence](cases/controlled/mission-public.json) records eight genuine Ollama calls, a rejected first proposal, one exact-hash patch application and the independent successful result.
- [Independent case](cases/codeorbit/README.md) shows a local reproduction and passing source correction. It records the two rejected model proposals alongside the independently authored successful patch.

## Judging review

| Criterion | Evidence judges can inspect | Limits |
| --- | --- | --- |
| Potential impact | A real CodeOrbit modal loses focus. The same browser test detects the defect and verifies a local correction. | Two cases and no participant study or upstream adoption. |
| Technological implementation | Tracked Kiro native specs, authored capture surfaces and read-only review. Local model-driven tools and shared deterministic Guardian runner. | Kiro’s plan rate-limited parallel work. The core release was integrated with Codex. |
| Design | Keyboard-first live exercise, local report inspection and structured receipts in a no-login workspace. | One mobile layout, desktop Chromium and a scoped automated scan. |
| Innovation | A keyboard barrier becomes reviewed intent, an independently verified source change and a CI gate. | Existing tools already support accessibility audits and keyboard testing. |
| Presentation | The demo uses actual browser footage, actual recorded model events and independent results. | Live inference requires a local provider, so judges see a recorded run online. |

The independent Kiro reviewer read real receipts through MCP and challenged whether a stable contract hash can verify different source versions. A Journey Contract covers behavior across revisions by design. Each receipt also carries a source digest, and the patch approval binds the patch, contract and base revision. The added harmless Tab stop is an explicit positive control. The reviewer also asked for closer source provenance. The controller checks that edits fall inside the exact scoped source read and rechecks the full preimage before application. The largest remaining competitive risks are a narrow supported application shape and the absence of a public live inference run. [Kiro usage](kiro-usage.md)
