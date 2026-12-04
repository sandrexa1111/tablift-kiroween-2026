# TABLIFT 6.0 release and judge review

TABLIFT exposes an independently reproduced runtime repair for CodeOrbit’s Add a skill dialog. A prior Qwen edit restored the opener but failed containment, and a later recorded Qwen edit handled the keyboard boundary. TABLIFT composed the two exact edits and an operator approved their combined hash. A fresh upstream reproduction under one frozen contract observed **FAIL → FAIL → PASS** on the original, opener-only, and approved copies. The verified V5 and emergency V4 releases remain pinned at `43966e1` and `4535d6d`. [Public walkthrough](https://sandrexa1111.github.io/tablift-kiroween-2026/#walkthrough) · [Reproduction and evidence](evaluation/v6/README.md)

## Adversarial judge review

| Reviewer | Strongest remaining objection | Evidence and response |
| --- | --- | --- |
| Frontier AI systems engineer | The operator selected partial work and approved the combination. Local journals do not independently attest model authorship. | The composition view discloses two missions, ties their exact source to the final approval, and exposes the incomplete result. A standalone replay recovered both patch hashes and the published bytes. |
| Accessibility specialist | One bounded Chromium dialog test does not show general modal correctness. The patch stores one last-focused element and targets known form controls. | The published contract defines 12 key presses and at least ten distinct stops per direction, Escape restoration, and sample-control access. The interaction requires no synthetic focus in the runner. Other dialogs, browsers, and assistive technology remain outside this result. |
| Competition judge and investor | The proof can be hard to find before a judge leaves, and broad adoption is unverified. | The main action opens CodeOrbit’s real failure, focus trace and download in the first two screens. The downloadable contract, local runtime, Workshop keyboard exercise, and Guardian CI show how an engineering team could use the workflow. |

## Checked behavior

- TypeScript, 49 automated tests, six extension checks, static build, portable proof validation, independent composition replay and five intentional negative controls passed. Guardian reproduced **FAIL → PASS → FAIL → PASS** in the controlled Workshop.
- Browser checks cover native keyboard navigation from the skip link to the judge walkthrough, the composition and adversary disclosures, mobile view selection, the live Workshop example, both dossier downloads, and identical CodeOrbit proof content. Automated axe checks returned no violations on the tested map, case library or walkthrough states.
- The in-app browser surface was unavailable during the audit. Screenshots and repeated interactions used isolated Playwright Chromium, including a 390px mobile viewport. They cover the rendered layouts and keyboard behavior. Screen-reader and cross-browser behavior remain unverified.
- Kiro’s existing exact-preimage implementation and 26 authored tests are in the release. A focused V6 review was requested from Kiro CLI 3.8.1. The account returned its monthly usage-limit error. [Kiro write-up](kiro-usage.md)

## Submission

The form copy and official deadlines appear in the [Devpost entry](devpost.md) and [compliance checklist](evaluation/v6/competition.md). The entrant controls registration, eligibility declarations, the public YouTube URL and final submission.
