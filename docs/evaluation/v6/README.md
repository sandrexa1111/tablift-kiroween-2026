# Verified engineering results

## CodeOrbit

A fresh shallow fetch retrieved upstream revision `b1357bf77b60bbadde00f6c21ee68f98bdc55ea9`. TABLIFT applied the published Qwen repair in a detached worktree. Original and repaired source bytes matched the dossier and both Chromium runs used frozen contract `3ed94b139b33a3e63c3739a2a62ee7a37621a34da977896a1bd1ffd2e3ca5847`.

| Browser assertion | Pinned original | Earlier opener edit | Approved composed repair |
| --- | --- | --- | --- |
| Contain dialog focus and reach at least ten distinct controls per direction | FAIL | FAIL | PASS |
| Restore focus to the actual opener on Escape | FAIL | PASS | PASS |
| Keep the unrelated sample-data control reachable by Tab | PASS | PASS | PASS |

[Two-source browser receipts](runtime-reproduction.json) · [Three-source browser receipts using the same final contract](runtime-reproduction-with-partial.json) · [Frozen contract](../../cases/codeorbit/runtime-generated.contract.json) · [CodeOrbit case and context](../../cases/codeorbit/README.md)

The operator reviewed and approved the composed patch. An artifact replay removed the archived Qwen keyboard function from the published combined source using the original function as its exact preimage. This recovered the earlier candidate approval hash and its recorded browser failure. Applying the same archived keyboard function recreated the published bytes and combined approval hash. The model identity and decisions are recorded in the local journal. The result verifies a bounded interaction on one browser and one revision. [Composition replay](composition.json) · [Original repair proof](../../cases/codeorbit/runtime-generated.proof.json)

## Failed proposals and deliberate controls

The mission ledger records a model proposal with invalid JavaScript and another with overlapping source regions. An incomplete operator-approved candidate reached Chromium. It restored the opener but let keyboard focus leave the dialog. The later approved combination passed the reviewed requirements. [Adversary receipt](adversary.json) · [Full V5 mission ledger](../../cases/codeorbit/runtime-v5.json)

The deliberate controls rejected broken JavaScript, an ambiguous preimage, overlapping regions, and a modified proof. Regenerating the modified copy’s outer digest still left its approved patch and browser identities inconsistent. The archived proof file was unchanged. Hashes bind these artifacts to each other. Independent authorship and a complete adversarial re-signing model are outside this check. [Control diagnostics](adversary.json)

## Reproduce from the TABLIFT root

Install the pinned dependencies and Playwright Chromium, then run:

```sh
npx --no-install tsx docs/cases/codeorbit/reproduce.ts --include-partial
npx --no-install tsx docs/evaluation/v6/composition.ts
npx --no-install tsx docs/evaluation/v6/adversary.ts
```

The browser reproduction requires Git and access to the public upstream repository. It activates only the reviewed harmless local dialog opener. Omit `--include-partial` to run only the original and the approved composed repair. The two artifact checks run offline with the published evidence files. Each command prints its own JSON result.

## Controlled Workshop results

Guardian observed **FAIL → PASS → FAIL → PASS** on the original, repaired, deliberately regressed and harmless-change fixture variants. The separate Workshop model mission also passed the unchanged requirement after one repair attempt. The earlier V5 release passed 49 automated tests including 26 Kiro-authored source-anchor tests. The external V5 trial ledger totals 15 missions, 120 model calls, 32 tool calls and 18 repair attempts. [Guardian controlled receipt](../../cases/controlled/guardian.json) · [Workshop model rerun](../v5/workshop-rerun.proof.json) · [V5 release CI](https://github.com/sandrexa1111/tablift-kiroween-2026/actions/runs/47412076022)
