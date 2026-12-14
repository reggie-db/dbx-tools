---
id: TASK-108
title: Trust authenticated forwarded authority for slides
status: Verified
assignee:
  - '@codex'
created_date: '2026-12-14T19:52:16Z'
updated_date: '2026-12-14T20:51:59Z'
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
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a shared AppKit request-authority resolver and changed managed slides origin validation to use it. Databricks `x-forwarded-host` is accepted only with the complete forwarded OBO token and user identity; direct and tunnel traffic continue to use the trusted `Host` value, and incomplete or hostile forwarding is rejected. Added direct, forwarded, malformed, and hostile-origin regressions and documented the boundary. Affected suites and repository policy checks pass. Commit 06d25e796 is pushed. The shared demo was not redeployed because the current request did not explicitly authorize deployment or service-principal grant changes.
<!-- SECTION:FINAL_SUMMARY:END -->
