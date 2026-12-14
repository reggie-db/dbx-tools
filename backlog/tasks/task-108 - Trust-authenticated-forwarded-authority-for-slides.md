---
id: TASK-108
title: Trust authenticated forwarded authority for slides
status: Verified
assignee:
  - '@codex'
created_date: '2026-12-14T19:52:16Z'
updated_date: '2026-12-14T21:20:00Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The managed slides proxy rejects valid Databricks Apps browser requests because it compares the public browser Origin with the backend Host after ingress. The boundary must derive the effective request authority from authenticated platform or tunnel forwarding metadata without embedding deployment hostnames or weakening rejection of spoofed cross-origin traffic.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Authenticated Databricks or tunnel requests use their trusted forwarded authority for same-origin validation
- [x] #2 Unauthenticated or spoofed forwarded authority does not bypass the same-origin guard
- [x] #3 No deployment hostname is hard-coded in the plugin, demo, or tests
- [x] #4 Focused AppKit and slides tests cover direct, forwarded, and hostile origins
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add an @dbx-tools/appkit HTTP helper that resolves the effective request authority from x-forwarded-host only when the request carries the complete AppKit OBO identity headers; otherwise use the direct Host header.
2. Use that owner helper in the managed slides same-origin guard before credentials and forwarding metadata are stripped.
3. Add focused AppKit and managed-slides coverage for direct same-origin, authenticated forwarded authority, incomplete/spoofed forwarding, and hostile origins.
4. Update the appkit-slides security documentation, run focused validation, synthesize generated exports, and verify the deployed demo through the browser.

5. Fetch and merge current origin/main without rewriting the published feature history, resolve any conflicts while preserving the authenticated authority boundary, rerun focused validation, and push the synchronized branch.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented requestAuthority in @dbx-tools/appkit and generated its root export. Managed slides now trusts x-forwarded-host only when the complete AppKit OBO token and user headers are present; tunnel and direct traffic use Host. Added direct, authenticated-forwarded, incomplete-forwarded, malformed-authority, and hostile-origin coverage. Focused tests pass (4 AppKit HTTP tests, 7 managed slides tests), both affected packages compile, and repository formatting passes.

Validation completed:
- `bun run test:unit` in @dbx-tools/appkit: 99 Bun tests plus 20 Vitest tests passed.
- `bun run test:smoke` in @dbx-tools/appkit-slides: 6 Bun tests plus 7 managed Vitest tests passed.
- Both affected packages compile. Root format, README policy, source documentation, lockfile policy, frozen install, and `bun run slop:review` pass.
- The default full repository check was started, but its Python lane could not write the sandboxed uv cache; it was stopped after the unrelated Bun lane had already passed 2,553 tests. This is not recorded as a full-check pass.
- Deployment was not performed because mutating the shared Databricks demo and its service-principal grants requires explicit deployment authorization. The source fix is committed and pushed; live demo verification remains the separate deployment gate.

Branch synchronization completed against origin/main at 826dfc6c5 through merge commit 92612ee55; no conflicts occurred, and the diff against main remains limited to the authority fix, focused tests, documentation, and this task record. Post-merge validation passed: frozen Bun install with no changes; @dbx-tools/appkit unit suites (99 Bun and 20 Vitest tests); @dbx-tools/appkit-slides smoke suites (6 Bun and 7 Vitest tests); both package compiles; bun run test:changed (1,643 passed, 1 skipped); format, lockfile, README, source-doc, generated-readme/link, and version checks; git diff checks; and the hard slop gate. The slop command returned pass for 1,285 JS/TS files; its unrelated Python analyzer reported a sandboxed read-only database cache, and this change has no Python files.

A new origin/main commit appeared after the first synchronization push; reopening briefly to integrate and revalidate the final remote head.

Final synchronization incorporated origin/main 0039bd05f through merge commit 1ab400f79 after that documentation-only commit landed during validation. Origin/main is now an ancestor of the feature branch with zero commits missing. Because the added main commit only changes Backlog research records, the previously completed code/test validation remains applicable; post-merge diff, formatting, lockfile, README policy, and source-documentation checks also pass.

December 14, 2026 release integration: merged diagnose-slides-not-loading-demo through 5750ae17c, including its main synchronization and requested 0039bd05f research commit. The integrated source passes the AppKit HTTP regressions, both affected package compiles, and a fresh complete appkit-slides smoke run (6 Bun plus 7 managed Vitest tests). Shared demo deployment and service-principal grants remain untouched; release authorization is not treated as demo deployment authorization.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a shared AppKit request-authority resolver and changed managed slides origin validation to use it. Databricks `x-forwarded-host` is accepted only with the complete forwarded OBO token and user identity; direct and tunnel traffic continue to use the trusted `Host` value, and incomplete or hostile forwarding is rejected. Added direct, forwarded, malformed, and hostile-origin regressions and documented the boundary. Affected suites and repository policy checks pass. Commit 06d25e796 is pushed. The shared demo was not redeployed because the current request did not explicitly authorize deployment or service-principal grant changes.

The feature branch was merged with origin/main at 826dfc6c5 without rewriting its published commits. The post-merge diff remains scoped to the slides authority fix and its validation, all changed tests and focused package gates pass, and the synchronized branch is ready for merge review.

A second documentation-only main update landed during verification and was merged as 1ab400f79. The feature branch now contains current origin/main with no missing commits and remains scoped to the slides authority fix.
<!-- SECTION:FINAL_SUMMARY:END -->
