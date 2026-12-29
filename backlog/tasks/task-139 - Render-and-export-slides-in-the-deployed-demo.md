---
id: TASK-139
title: Render and export slides in the deployed demo
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T03:41:21Z'
updated_date: '2026-12-29T05:57:36Z'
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
- [x] #1 A slide renders to PNG in the deployed demo
- [x] #2 The browser is obtained without root or apt
- [x] #3 When no browser is available, chat explains it in plain words
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Verify the supported serverless browser package on Linux, configure it for the managed demo, then check a live PNG and the unavailable-render message.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Dino Workbench (same Ubuntu 22.04.5 x86_64 Apps image, no NSS or expat) reproduced the failure and the fix with @sparticuz/chromium 147.0.2 and playwright-core 1.62.1: it fails without AWS_LAMBDA_JS_RUNTIME, still fails with it if /tmp/chromium was unpacked earlier, and renders a PNG with WebGL from a clean temp directory. The package unpacks its bundled al2023 libraries only when it unpacks Chromium, so the demo needed a full stop and start after the variable was added. After that, slides_deck_render on samsung-brand-overview returned one record and one image in the deployed demo. Before the fix, chat explained in plain words that the preview could not be made because the server browser could not start, and that nothing was edited. HTML and PowerPoint export were not tested.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The deployed demo renders slides to PNG with the serverless Chromium package, without root or apt.
<!-- SECTION:FINAL_SUMMARY:END -->
