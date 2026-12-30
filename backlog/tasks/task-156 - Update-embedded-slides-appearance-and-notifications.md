---
id: TASK-156
title: Update embedded slides appearance and notifications
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-30T12:27:35Z'
updated_date: '2026-12-30T12:46:46Z'
labels: []
dependencies: []
type: enhancement
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Upgrade the managed slides runtime for demo testing with host fonts and branding, reuse AppKit notifications if available, and deploy without releasing dbx-tools.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The catalog and lockfile use the latest published slides release verified from the configured registry.
- [ ] #2 Embedded slides receive host font names and supported branding tokens without changing deck branding.
- [ ] #3 Native AppKit notifications are connected if a public notification API exists; otherwise slides retains its notifications.
- [ ] #4 Focused validation passes, all checkout changes are committed and pushed, and the deployed demo is verified without a package release.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Pin the configured-registry latest slides release in the Projen catalog and add direct dependencies for native embed schemas and AppKit Sonner notifications.
2. Reuse slides/embed schemas, send host fonts and resolved semantic appearance tokens, and adapt trusted iframe notifications to AppKit Toaster with action/dismiss responses.
3. Add boundary and component regression tests, synthesize once, install and verify the frozen lockfile, and run focused validation.
4. Commit and push the full checkout; deploy demo with its explicit configured profile and verify live desktop/mobile embedding. Do not release packages.

5. Fix native slides foreground/muted token mapping and redundant viewer download links for both PowerPoint and PDF; release slides only, upgrade the demo to that release, and redeploy.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified configured registry latest and installed @dbx-tools/slides 0.1.13. Reused native slides/embed types and schemas; kept presentation-only control in shared-slides because upstream does not export it. Avoided composing different installed Zod versions (native 4.6.1, workspace 4.6.7) by deriving a TypeScript union instead. AppKit 0.106.0 documents Toaster with sonner 2.0.7. Added direct dependencies through Projen and ran synthesis once, install, and frozen install. Focused suites: 65 tests passed; affected source and test typechecks passed; scoped lint, format:check, docs:link-check (313 pages), version:check, binding freshness, and lockfile URL checks passed. Native notices validate active origin/source, preserve id-based updates/actions/dismissals, and clear on frame replacement; font stacks and resolved semantic tokens resync after theme changes or iframe reload.

Follow-up reports show enabled controls are colored by mutedForeground. Native slides owns the mapping fix. User also requested that the viewer Save the file link disappear when automatic PowerPoint or PDF download starts; retain a fallback for detectable trigger failures.
<!-- SECTION:NOTES:END -->
