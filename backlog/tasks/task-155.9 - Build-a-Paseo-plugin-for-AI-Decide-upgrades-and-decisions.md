---
id: TASK-155.9
title: Build a Paseo plugin for AI Decide upgrades and decisions
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-30T11:42:10Z'
updated_date: '2026-12-31T08:26:47Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: feature
ordinal: 31000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After the gateway exposes session decision records and an upgrade route, a Paseo plugin can offer request_model_upgrade to agents and show decisions in the timeline. Not part of the gateway work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The plugin registers request_model_upgrade from the shared contract
- [x] #2 The plugin renders AI Decide session decisions as timeline items
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Test System registration, the authenticated gateway request, safe errors and upgrade timeline rows. 2. Add the shared tool for Codex at session open and resolve the calling thread at execution using the same gateway as the collector. 3. Run plugin and repository checks, verify a live AI Decide Auto upgrade and record evidence.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented in dbx-lakebrain/plugins/dbx-lakebrain-system, pushed to main as 266f8c3335d0725c5cd8d7f5f5408e95a94f815a. server/modules/model-usage.ts registers the shared contract for tool-enabled Codex sessions only. A new thread has no routing event at open, so eligibility is checked by the gateway on invocation. Uses the same endpoint resolver and authenticated shared client as the collector and chat rows. Documented in OVERVIEW.md.

AC1: eight tool tests failed before implementation, then passed. tests/model-upgrade.test.ts verifies the shared name, description and schema, exclusions, authenticated POST to the calling thread, structured record, missing session and 400/401/403/409/network errors. After System reload, Paseo Auto agent 6fded63f-632d-4657-ad76-e461d9812223 recorded a real paseo.request_model_upgrade call with a handled conflict. AC2: its timeline included dbx-lakebrain-model-routing row routing:11d60e0d-2968-4ba3-9305-b0ff6e844646 for the Auto decision. Existing server/model-usage/chat-rows.ts handles upgrade selections; tests/chat-rows.test.ts verified a matching session receives the model switch and How: Upgrade requested, with source upgrade preserved.

December 31, 2026: System bun run check passed (110 tests); repository bun run check passed outside the sandbox (1,153 passed, one macOS Keychain test skipped). Live step-up remains unverified. Auto selected databricks-gpt-6-3-astra at the maximum measured catalog level (2) for both successful tool discoveries. Gemini Helium (level 1) sessions reported no deferred tool search. No source=upgrade route was observed in these smoke tests. Retry on an Auto session with tool discovery and a lower initial level; verify the next route.selected and higher measured capability.

Direct exposure, December 31, 2026: dbx-lakebrain 2178171 serves request_model_upgrade from a loopback MCP server (server/model-usage/upgrade.ts) and starts Codex with features.code_mode.direct_only_tool_namespaces for that namespace only. System check passed (115 tests); repository check passed outside the sandbox (1,158 passed, 1 skipped). Live: GPT-6.2 Sol, pinned and not AI Decide-routed, called the tool directly and received the expected 409. Gemini Helium through Auto and Claude Opus 5.6 and Sonnet 5.6 (pinned) saw the namespace, but their calls returned without a separate namespace field and Codex answered unsupported call. A local Codex probe confirmed that only namespace plus name is accepted; bare and joined names fail. Remaining: the model gateway must present namespace tools to these models as callable functions and restore the namespace on returned calls. Live step-up and a source=upgrade route are still unverified.
<!-- SECTION:NOTES:END -->
