---
id: TASK-80
title: AppKit startup times out against an idle Lakebase endpoint
status: In Progress
assignee: []
created_date: '2026-12-11T22:47:00Z'
updated_date: '2026-12-14T22:04:11Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/docs/work/bugs/doc-63 -
    AppKit-startup-times-out-against-an-idle-Lakebase-endpoint.md
type: bug
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Diagnosis: AppKit resolver (lakebase-resolver.ts) treats IDLE as connectable (CONNECTABLE_ENDPOINT_STATES includes IDLE). When an autoscaling Lakebase endpoint is IDLE, platform cold-start wake-up takes up to 40-60s on initial connection. AppKit's native pg-pool default connectionTimeoutMillis (approx 20s) terminates before the endpoint wake-up completes. Recommendation: AppKit lakebase setup or connection options should ensure connectionTimeoutMillis accommodates the autoscaling idle wake-up budget (e.g. 60_000ms), and document the idle transition behavior.
<!-- SECTION:NOTES:END -->
