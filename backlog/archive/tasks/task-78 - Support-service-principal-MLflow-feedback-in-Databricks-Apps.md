---
id: TASK-78
title: Support service-principal MLflow feedback in Databricks Apps
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-11T22:47:00Z'
updated_date: '2026-12-29T01:31:54Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/docs/work/backlog/enhancements/doc-60 -
    Support-service-principal-MLflow-feedback-in-Databricks-Apps.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was deferred.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Check the application identity path against doc-60, test the HTTP route with distinct app and user clients, and document the deployed behavior separately from proposed optional modes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Existing Apps write path verified by 9f7d67017. With separate AppKit service and user clients the registered HTTP route sent only the app authorization to the assessment endpoint, preserved the forwarded human email in source_id, and returned the created assessment ID. Vitest HTTP smoke passed on integrated main; feedback-mode, stream and chat tests passed (51 total). docs/appkit-mastra.md describes configuration vs write permissions; link check passed for 302 pages. Doc-60 proposed additional per-request modes and write preflight; the shipped feedbackMode is a destination selector. It does not probe write grants, select optional OBO credentials or retry writes under a different principal. No live assessment posted.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Apps service-principal MLflow feedback is already implemented. Documented the supported path and added an HTTP route regression for credential selection and human attribution. Optional credential modes and write preflight from the proposal are not part of the existing API.
<!-- SECTION:FINAL_SUMMARY:END -->
