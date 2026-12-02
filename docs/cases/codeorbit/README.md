# CodeOrbit modal focus

An independent MIT-licensed study tracker let Shift+Tab move from the open **Add a skill** dialog to background controls. Escape left focus on the document body. We reproduced both behaviors on the pinned upstream commit `b1357bf77b60bbadde00f6c21ee68f98bdc55ea9`. The issue was open when checked on December 2, 2026. [Upstream issue](https://github.com/LetsCook-Organization/CodeOrbit/issues/14) · [Original license](UPSTREAM-LICENSE)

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
