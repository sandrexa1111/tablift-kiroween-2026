# Evaluation

## Automated scan baseline

On December 2, 2026, Chrome 158.0.8127.89 loaded a fresh local copy of CodeOrbit at commit `b1357bf77b60bbadde00f6c21ee68f98bdc55ea9`. The test blocked external requests and service workers, reached **Add your first skill** by Tab, and opened the dialog with Enter. axe-core 4.14.1 reported one heading-order violation and flagged contrast and label/name alignment as incomplete. [Recorded scan](./codeorbit-scan-baseline.json)

An independent keyboard trace on the same revision found that Shift+Tab moved focus to the sample-data button behind the dialog, and that Escape left focus on the document body. The browser test checks this specific keyboard behavior. The scan covers its own rule set, and this one comparison supports no broader performance claim. [CodeOrbit issue #14](https://github.com/LetsCook-Organization/CodeOrbit/issues/14)

## Single-pass model

One direct Ollama call returned a CodeOrbit candidate in 31.38 seconds using 722 input and 885 output tokens. It proposed a nonstandard focus selector and guessed the opener. Both independent keyboard assertions still failed on that candidate. [Single-pass result](codeorbit-single-pass.json)

## TABLIFT mission

On CodeOrbit the recorded mission made 7 model calls and 3 allowed tool calls. The model drafted a contract that reproduced both failures. The controller rejected both repair proposals before application. The separate Kiro-designed local correction passed the frozen contract. [CodeOrbit mission](../cases/codeorbit/mission-public.json) · [Browser receipts](../cases/codeorbit/browser-receipts.json)

On the controlled workshop, 8 calls to `qwen3.5:4b` and 3 tool calls produced one rejected proposal and one applied candidate. The verified model-driven repair used 3,705 input and 799 output tokens as reported by Ollama. The frozen contract failed on the original and passed all three assertions on the repair. No cloud API was used for these experiments. [Workshop mission](../cases/controlled/mission-public.json)

These two cases evaluate different application types. There is no controlled comparison across all three methods on both cases, and the sample does not support a superiority claim.


## TABLIFT 4.0 repeat

The live Workshop workspace verified a genuine Qwen repair after operator contract and patch review. It used six model calls, two requested tools and one source attempt. The additional CodeOrbit experiments used 4B and 9B local models, scoped source regions, and parser feedback. None produced an approved source repair on CodeOrbit. The separately authored correction passed the pinned three-assertion test on a fresh rerun. [Live Workshop dossier](../cases/controlled/live-workspace.json) · [CodeOrbit runtime results](../cases/codeorbit/runtime-v4.json) · [Fresh external-case verification](v4/codeorbit-maintainer-rerun.json)
