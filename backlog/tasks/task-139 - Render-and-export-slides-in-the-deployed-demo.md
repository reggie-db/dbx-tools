---
id: TASK-139
title: Render and export slides in the deployed demo
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T03:41:21Z'
updated_date: '2026-12-29T05:35:16Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Slide rendering in the deployed demo fails with "No installed Chromium or Google Chrome found. Set TURBOSLIDE_CHROME ... or TURBOSLIDE_INSTALL_BROWSER=true". Databricks Apps runs Ubuntu 22.04 and the slides runtime release does not include `@sparticuz/chromium`. Not yet known: whether the Playwright Chromium download is reachable from Apps, and whether the image has the shared libraries it needs (a bare Ubuntu 22.04 image has neither libnss3 nor libatk). Deferred by the user on December 28, 2026.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A slide renders to PNG in the deployed demo
- [ ] #2 The browser is obtained without root or apt
- [ ] #3 When no browser is available, chat explains it in plain words
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Verify the supported serverless browser package on Linux, configure it for the managed demo, then check a live PNG and the unavailable-render message.
<!-- SECTION:PLAN:END -->
