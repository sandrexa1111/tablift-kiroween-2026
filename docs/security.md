# Privacy and runtime boundaries

TABLIFT Capture requests activeTab, scripting and storage. It collects coarse tag, role, relative time and Tab direction during explicit recording. It skips untrusted keyboard events. It excludes typed text, field values, names, URL paths and cookies. Completed reports are limited to the last 20 of up to 200 events each. Delete reports from the extension. A user-entered barrier goal can contain sensitive text. Review it before export.

The public workspace reads report files in the browser. The controlled exercise runs locally in the page. Imported report fields are projected onto the contract’s supported shapes, capped, and displayed as text. User-exported JSON and Markdown remain local downloads.

A developer mission has a separately approved scope digest describing the Git revision, source allowlist, one route, permitted local effects, evidence, provider and budgets. The model may request bounded focus observation, native Tab and a scoped source read. Provider payloads are deliberately bounded and omit browser credentials and arbitrary page text. Secret detection is heuristic. Approve only evidence and source appropriate for that provider.

The controller validates response schemas, evidence references, source paths, read ranges and edits. It binds a patch review to the patch and frozen contract digests and pinned source revision. It uses a fresh detached Git worktree and a separate browser verifier. The static server serves bounded files with network and form restrictions. Guardian additionally blocks alternate origins, cross-origin redirects, WebSockets and service workers. Run with a clean vetted repository. Isolation covers the tested browser and file paths; worktrees do not provide OS sandboxing.

Mission artifacts use a local atomic journal and an exclusive operation lock. Cancellation aborts active browser and provider requests and blocks later writes at controller checkpoints. Recovery preserves any partial local worktree and stops for review. Keep worktree evidence until you no longer need it. Preserve the source repository and remove worktrees using Git when finished. Local artifact hashes bind identity. They are not signatures.

The verification tests cover path rejection, malformed contracts, a cross-origin request canary, stale approvals and cancellation. The MV3 test checks that a synthetic Tab and a typed password canary do not appear in reports. This does not establish comprehensive containment or defences against all malicious content.

The private workspace is served from one ephemeral `127.0.0.1` origin. The server checks its actual Host on all requests, the exact Origin on writes, and a random 256-bit capability for API access. The startup address puts the capability in a URL fragment and replaces it with the mission route after reading it. The browser stores it for that tab session. The server sends no CORS grants. The public website uses its own static origin and does not probe loopback. A restrictive response CSP prevents framing, external connections and inline scripts. Keep the startup URL private.

The proven boundary concerns browser and model inputs. The operating-system account that owns the project and receipt files is trusted. Workspace operations share the CLI’s exclusive lock and use the same controller, verification and isolated patch approval paths.
