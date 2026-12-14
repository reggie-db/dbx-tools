---
id: TASK-108
title: Trust authenticated forwarded authority for slides
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-14T19:52:16Z'
updated_date: '2026-12-14T20:46:05Z'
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
- [ ] #1 Authenticated Databricks or tunnel requests use their trusted forwarded authority for same-origin validation
- [ ] #2 Unauthenticated or spoofed forwarded authority does not bypass the same-origin guard
- [ ] #3 No deployment hostname is hard-coded in the plugin, demo, or tests
- [ ] #4 Focused AppKit and slides tests cover direct, forwarded, and hostile origins
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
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
<!-- SECTION:NOTES:END -->
