# TABLIFT 5.0 checks

- [Public Chromium results](public-browser.json) cover the judge walkthrough, native keyboard exercise, proof download, mobile navigation, import, and axe scans of the focus map and walkthrough.
- [Separate CodeOrbit control](codeorbit-separate-control.json) holds a fresh original failure and a fresh pass for the separately authored Kiro-guided correction. The frozen contract additionally requires keyboard movement among actual controls in each direction.
- [V5 runtime trials](../../cases/codeorbit/runtime-v5.json) preserve the different repair architectures, actual operator decisions and independent receipts. Each uses the pinned original source.
- [Workshop repair proof](../../cases/controlled/repair-proof.json) binds the approved code, contract, model receipts and browser outcomes. Verify its consistency with `npm run guardian -- check-dossier docs/cases/controlled/repair-proof.json`.

A reproducible source proof carries the actual before and after text. For the single-file Workshop project, extract `.patch.changes[0].before` and `.patch.changes[0].after` without appending a newline (`jq -jr`) as `index.html` in two separate directories. Extract `.contract` as JSON. Serve the reviewed directories separately on loopback and run Guardian with the same contract against both. The archived Git revision describes the original local mission.
