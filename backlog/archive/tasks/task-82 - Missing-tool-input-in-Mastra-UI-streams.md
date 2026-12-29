---
id: TASK-82
title: Missing tool input in Mastra UI streams
status: Done
assignee: []
created_date: '2026-12-11T22:47:01Z'
updated_date: '2026-12-29T01:39:30Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/work/bugs/doc-65 - Missing-tool-input-in-Mastra-UI-streams.md
type: bug
ordinal: 10000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source fix awaited verification or user acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Status check: Implemented in packages/js/node/appkit-mastra/src/_tool-input.ts with deterministic test coverage in tool-input.test.ts. Remains In Review awaiting live user replay confirmation.

December 23, 2026 backlog review: reopened from Done. The fix is on main and released, and its 20 tests pass, but doc-65 requires a live replay by the user and none is recorded. Next step: in a current deployed chat, repeat the tool call that failed and confirm the stream finishes without an invalid tool input error. Then mark Done and archive.

2026-12-28: local demo chat/support run 49f8d9cf-f684-4ede-993a-458d33770d3a returned HTTP 200, 36 stream events and finish. Durable replay had 29 events and complete=true. Both contained defined inputs for load_tool, mcp_list_skills, mcp_read_skill and slides_deck_list, zero error events. Second run reached slides_deck_create approval with seven defined tool inputs. Combined tool-input/chat/feedback tests: 51 passed. This does not substitute for user confirmation of the original presentation__deck_copy failure on the affected deployment. dbx-tools-demo reports CRASHED.

User accepted the reported local verification in chat: “all of that including Task 83 verification 20261228 looks good”. Acceptance is based on the live local stream and complete replay, alongside deterministic reproduction of the missing input. The original deployed deck_copy call was not rerun.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verified the existing SSE tool-input fix with native regression tests and a complete local model turn and durable replay. All four terminal inputs were present on both paths with zero errors. User accepted this evidence; the affected deployment was unavailable.
<!-- SECTION:FINAL_SUMMARY:END -->
