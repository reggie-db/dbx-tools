---
id: TASK-155.9
title: Build a Paseo plugin for AI Decide upgrades and decisions
status: Done
assignee:
  - '@codex'
created_date: '2026-12-30T11:42:10Z'
updated_date: '2026-12-31T08:52:39Z'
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

Namespaced tool calls, December 31, 2026: the model gateway now presents Codex namespace members as separate functions (full description and schema) to non-GPT models on translated and direct Responses routes, and restores namespace and name on returned calls (streaming and JSON), replayed calls, tool_choice, allowed_tools and tool_search_output tools (dbx-tools packages/js/node/model-protocol/src/tool-namespaces.ts). Translated decode also read no Responses parameters before, so every Codex function reached Claude with an empty schema; fixed. Translated routes merge a root oneOf/anyOf/allOf (Anthropic rejected people_local_people_record_metric); Gemini routes relax only required fields and minItems that close a recursive ref loop (messages_local_messages_search filter caused the pinned Helium 400). Port 4000 reinstalled from the checkout with --events and both profiles. Live: Paseo agent b713056b on codex/databricks/ai-decide-auto, Codex thread 01a2cb4a-20dd-7812-91e9-6c9a597c70cf, answered 4 on databricks-gemini-helium (route.selected source router, then affinity); it called model_upgrade.request_model_upgrade, which returned status pending, fromModel databricks-gemini-helium, minimumLevel 2; the next route.selected for that session hash has source upgrade and model databricks-gpt-6-3-astra (level 2). Its routing row reads 'AI Decide switched to databricks-gpt-6-3-astra' with How: Upgrade requested and Previously: databricks-gemini-helium. Pinned Claude Opus 5.6 (56bf1686), Claude Sonnet 5.6 (5b2a7f97) and Gemini Helium (dab00606) each called model_upgrade.request_model_upgrade with the reason argument and received the expected not-routed 409 message; no unsupported call. dbx-tools bun run build passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
System serves request_model_upgrade to Codex agents and renders AI Decide decisions and upgrades as routing rows. The model gateway fix makes the namespaced call work on Claude and Gemini as well as GPT. A live AI Decide Auto session stepped up from databricks-gemini-helium (level 1) to databricks-gpt-6-3-astra (level 2) with route source upgrade and How: Upgrade requested; pinned Claude Opus 5.6, Claude Sonnet 5.6 and Gemini Helium received the expected 409. Follow-up risk: Codex multi_agent_v2 subagent tasks are encrypted and only OpenAI-backed models read them.
<!-- SECTION:FINAL_SUMMARY:END -->
