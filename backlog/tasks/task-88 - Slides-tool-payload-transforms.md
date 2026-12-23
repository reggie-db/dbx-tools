---
id: TASK-88
title: Slides tool payload transforms
status: Blocked
assignee: []
created_date: '2026-12-11T22:47:02Z'
updated_date: '2026-12-23T18:06:12Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/work/enhancements/doc-73 - Slides-tool-payload-transforms.md
type: enhancement
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: reopened from Done. The projections shipped, but Mastra 1.86.0 still keeps raw arguments in pendingToolApprovals and raw results in providerMetadata.mastra.modelOutput. The matching assertions in packages/js/node/appkit-slides/test/payload-transform-e2e.smoke.test.ts are commented out as PENDING Q1 and Q2. Next step: at each Mastra upgrade, enable those assertions. Mark Done when they pass, or if the user accepts the limit.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented in v0.11.54 via commit 455c7622d / merge abe24756b. MastraMcpProvider attaches native Mastra ToolPayloadTransforms to hydrated MCP tools, and @dbx-tools/appkit-slides projects bounded slide/deck summaries for display and transcript targets while preserving full payloads for execution.
<!-- SECTION:FINAL_SUMMARY:END -->
