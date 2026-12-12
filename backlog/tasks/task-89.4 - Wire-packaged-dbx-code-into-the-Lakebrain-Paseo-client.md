---
id: TASK-89.4
title: Wire packaged dbx code into the Lakebrain Paseo client
status: Done
assignee: []
created_date: '2026-12-11T22:58:23Z'
updated_date: '2026-12-12T08:06:32Z'
labels:
  - backend
  - infrastructure
dependencies:
  - TASK-89.2
references:
  - packages/js/node/model/src/selection.ts
  - packages/js/node/model/src/metadata.ts
  - packages/js/node/appkit-model-gateway/src/ai-decide.ts
  - packages/js/cli/dbx-tools/src/cli.ts
  - packages/js/cli/dbx-tools/src/genie-code/install.ts
  - packages/js/node/core/src/bin.ts
  - /Users/reggie.pierce/Projects/dbx-lakebrain/packages/client/src/cli.ts
  - /Users/reggie.pierce/Projects/dbx-lakebrain/packages/client/src/config.ts
documentation:
  - >-
    backlog/docs/research/opencode-ai-decide/doc-385 -
    DBX-Code-and-shared-AI-Decide-current-handoff.md
  - >-
    backlog/decisions/decision-1 -
    Share-AI-Decide-routing-and-ship-a-lazy-native-OpenCode-capability.md
  - >-
    backlog/docs/research/opencode-ai-decide/doc-386 -
    OpenCode-AI-Decide-selector-modes-and-task-examples.md
parent_task_id: TASK-89
priority: high
type: feature
ordinal: 21000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Lakebrain should consume the independent dbx-tools code capability through Paseo's native OpenCode integration. The user wants it selectable under OpenCode or as DBX Lakebrain, without disturbing running work or modifying native Codex/Claude. Current Paseo 0.19.2 derived-provider settings support a label but not a custom provider icon field; use native presentation unless a supported monochrome icon extension is straightforward. This is a downstream consumer task involving the Lakebrain repository; it does not authorize creating a second provider transport or routing implementation.

The public OpenCode AI Decide selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). The linked selector specification owns the exact requested display text, task examples and model/effort/route semantics; it supersedes prototype selector names.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Lakebrain consumes the packaged code/OpenCode integration and shared routing owners rather than keeping copied runtime/router logic.
- [ ] #2 The Lakebrain client registers an isolated DBX Lakebrain derived native OpenCode entry or exposes the integration under native OpenCode using supported configuration; ordinary OpenCode, Codex and Claude settings and existing sessions are not rewritten.
- [ ] #3 Available models/settings and the exact Auto, Prophet, Elite, Jackal and Grunt names/descriptions come from actual OpenCode discovery and owning metadata rather than a duplicated model/mode list; native tools/MCP access and user-selected provider boundaries are retained.
- [ ] #4 Setup is reproducible and idempotent and uses the selected host/client home and explicit auth profile/config path; any required running-daemon application uses supported reload rather than restart.
- [ ] #5 No app is launched, no running work is interrupted and no service is restarted without separate user authorization; test runtime ownership and cleanup are explicit.
- [ ] #6 Provider/model discovery, a bounded native routed turn and relevant native child/timeline behavior are verified through the supported API or remaining UI acceptance is recorded accurately; no custom chat interface is introduced.
- [ ] #7 The actual selectable name, access instructions, log location, icon limitation and validation results are documented in the owning consumer package.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect installed Paseo 0.20.1 and packaged dbx code launch/discovery APIs, then resolve the installed Lakebrain client auth profile and home.
2. Configure the selected local host native OpenCode command to invoke dbx code with explicit profile and native argument forwarding; retain all unrelated provider and daemon settings.
3. Apply through supported configuration reload, verify provider/model discovery and a bounded native turn without restarting services or disturbing existing work, and record exact remaining acceptance.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Concurrent follow-up context preserved from the local checkout: the installed global @dbx-tools/cli 0.11.61 exposes dbx code. Lakebrain uses Paseo 0.20.1 under /Users/reggie.pierce/.lakebrain-client with configured profile FEVM-REGGIE-PIERCE-AWS, and OpenCode was disabled when inspected. The proposed native launch configuration required no new provider transport, router, or source wrapper.

Closed by explicit user direction on December 12, 2026 after the independent dbx code capability shipped and passed global validation. No Lakebrain repository changes, Paseo provider registration, daemon reload, or consumer-specific validation were performed for this subtask. Its unchecked acceptance criteria remain unverified and are waived for this initiative.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Closed by explicit user direction after v0.11.61 shipped and validated the independent dbx code capability. Lakebrain/Paseo consumption was not implemented under this task, and no running service or existing session was modified. The unchecked criteria remain an accurate record of the waived downstream scope.
<!-- SECTION:FINAL_SUMMARY:END -->
