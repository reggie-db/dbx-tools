---
id: TASK-125
title: Prevent OpenCode Frontier history replay failures on Unified Responses
status: Done
assignee:
  - '@codex'
created_date: '2026-12-22T15:13:04Z'
updated_date: '2026-12-22T15:38:20Z'
labels:
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-model-provider/src/transport.ts
priority: high
type: bug
ordinal: 74000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Frontier users hit HTTP 400 after a tool call or on resuming history: the upstream rejects invalid function names or a conversation-bound thinking block.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reproduce the failing request shapes and handle both without modifying stored history or exposing reasoning.
- [x] #2 Keep valid tool calls, results, explicit model choices, authentication and new reasoning settings intact.
- [x] #3 Cover transport and native replay with deterministic tests and verify live against the installed plugin.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inspect recent failure metadata and provider wire behavior, reproduce with isolated tools, normalize only incompatible history, and verify before and after rollout.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Live isolated Opus 5.6 (FEVM, 99-character tool) and Fable 5.2 (E2, changed history) each returned 400 on the unmodified replay and 200 completed on the same replay through the provider fix. Native OpenCode Frontier ran a 93-character fixture once and completed with the result. No original tasks were rerun. Added transport and native request-hook coverage. 236 focused tests, source/test typechecks, ESLint and formatting passed. Installed release verification pending.

Configured the installed OpenCode 2.4.5 host with the workspace plugins using the supported launcher. Verified two isolated, archived native sessions: Frontier chose Opus 5.6 and the E2 Fable 5.2 high route also completed. Each executed a 93-character fixture once and returned its marker after replaying a 62-character history name and one linked result. A second direct changed-history Fable control returned 400 raw vs 200 adapted. The running OpenCode lists both routes and Paseo lists Frontier. No original sessions were resumed.

During verification E2 returned 160 model services after 23.5s, beyond the default 15s inventory cutoff. OpenCode now budgets 45s for background gateway discovery only. The 2.5s initial fallback and 15s default for other callers are unchanged. 237 focused tests passed, plus model and provider source/test typechecks, lint, formatting and generated Python binding checks. The global CLI remains at 0.11.92; publishing a new lockstep patch and verifying its packaged plugins require renewed release authorization. A global dbx opencode launch can overwrite the temporary local plugin paths.

User approved the lockstep patch and global upgrade. Released v0.11.93 at 6c14ac59d after local validation and production compilation. GitHub Actions run 51096805505 succeeded in all eight jobs, including npm, both PyPI distributions and GitHub Pages. Verified version and lockfile checks. Upgraded the global CLI and switched both plugins to the managed 0.11.93 capsule. Live published-provider repros returned 400 without the fix and 200 completed with it for both E2 Fable and FEVM Opus. Native archived Frontier and pinned Fable high sessions each ran the 93-character tool once, replayed a 62-character name with one result and stopped normally. The isolated model list grew from 206 to 221 after 19.7 seconds; the running OpenCode host lists both profile routes and Paseo lists Frontier.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Released and installed dbx-tools 0.11.93. Both reported HTTP 400 failures are fixed in the packaged provider, and late gateway-only models can load after the old 15-second cutoff. Verified in isolated live sessions without rerunning user tasks. The temporary workspace plugin paths have been replaced.
<!-- SECTION:FINAL_SUMMARY:END -->
