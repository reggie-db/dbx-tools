---
id: TASK-159
title: Correct PostGraph episode order, search filters and centered search
status: Verified
assignee:
  - '@codex'
created_date: '2026-12-31T11:09:01Z'
updated_date: '2026-12-31T11:09:21Z'
labels:
  - backend
dependencies: []
references:
  - b07140ead
modified_files:
  - packages/py/graphiti/src/dbx_tools/graphiti/main.py
  - >-
    packages/py/graphiti/src/dbx_tools/graphiti/postgraph/operations/episode_node_ops.py
  - >-
    packages/py/graphiti/src/dbx_tools/graphiti/postgraph/operations/search_ops.py
  - packages/py/graphiti/src/dbx_tools/graphiti/postgraph/search_interface.py
  - packages/py/graphiti/tests/test_postgraph_search.py
  - packages/py/graphiti/README.md
priority: high
type: bug
ordinal: 34000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Graphiti on PostgreSQL returned episodes in UUID order, so readers asking for recent episodes received arbitrary ones and dbx-lakebrain had to read the whole graph. Date and endpoint filters were ignored or applied after the vector limit, traversal searches failed on the group argument that graphiti-core passes, centered searches did not rank by distance, and the MCP get_status tool probed PostgreSQL with Cypher. Correct the PostGraph driver so these operations match the graphiti-core contract.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 get_episodes returns newest episodes first and pages without gaps or repeats, and an unknown cursor raises NodeNotFoundError
- [x] #2 Date and endpoint filters give the same results in text, vector and traversal searches, and vector rows are filtered before the limit
- [x] #3 Traversal searches accept the group argument and stay in the requested groups
- [x] #4 Node distance and episode mention rerankers order results by graph distance and mention count
- [x] #5 The MCP get_status tool reports PostgreSQL health
- [x] #6 Regression tests for these behaviors fail on the original source and pass with the fix
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Order and page episodes by creation time, with the UUID as the tie-breaker.
2. Share one filter builder across the text, vector and traversal searches, and apply it before the vector limit.
3. Accept the group argument in traversal searches and implement the node distance and episode mention rerankers.
4. Register the runtime status check as the MCP get_status tool.
5. Cover each behavior against embedded PostgreSQL, update the package README, and leave the push, merge and release to the maintainer.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Source commit: b07140ead.

Validation: all 154 Graphiti tests, Ruff check and Ruff format passed. The 14 tests in packages/py/graphiti/tests/test_postgraph_search.py all fail on the original source. The README policy tests and the generated documentation link check passed in a scratch copy of this branch. The full repository test and build tasks were not run.

Performance: on 20,000 synthetic 1,024-dimension facts, the median filtered vector search took 6 ms with a node filter and 32 ms with a date filter that matched every fact.

Behavior to know before release: ingestion now honors the source and target node filters that graphiti-core sends, so new facts may be compared with different candidates than before. An unknown episode cursor raises NodeNotFoundError instead of being used as a UUID bound.

Remaining gates: push and merge of fix/graphiti-search-and-status, the release decision, and a check against a live graph after the runtime is upgraded.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Graphiti on PostgreSQL returns the newest episodes first, applies date and endpoint filters the same way in every search path, ranks centered and mention searches, keeps traversal inside the requested groups, and reports database health through the MCP get_status tool. Validated against embedded PostgreSQL. Not pushed, merged or released.
<!-- SECTION:FINAL_SUMMARY:END -->
