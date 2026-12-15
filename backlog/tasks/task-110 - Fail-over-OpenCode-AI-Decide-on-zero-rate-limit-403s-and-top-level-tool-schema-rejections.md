---
id: TASK-110
title: >-
  Fail over OpenCode AI Decide on zero-rate-limit 403s and top-level tool schema
  rejections
status: Done
assignee: []
created_date: '2026-12-14T22:09:40Z'
updated_date: '2026-12-15T00:07:37Z'
labels:
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/routing.ts
  - packages/js/node/opencode-ai-decide/src/plugin.ts
  - packages/js/node/opencode-model-provider/src/plugin.ts
modified_files:
  - packages/js/node/opencode-ai-decide/README.md
  - packages/js/node/opencode-ai-decide/index.ts
  - packages/js/node/opencode-ai-decide/src/plugin.ts
  - packages/js/node/opencode-ai-decide/src/routing.ts
  - packages/js/node/opencode-ai-decide/test/plugin.test.ts
  - packages/js/node/opencode-ai-decide/test/routing.test.ts
  - packages/js/node/opencode-ai-decide/test/selection.smoke.test.ts
  - packages/js/node/opencode-model-provider/README.md
  - packages/js/node/opencode-model-provider/index.ts
  - packages/js/node/opencode-model-provider/src/config.ts
  - packages/js/node/opencode-model-provider/src/plugin.ts
  - packages/js/node/opencode-model-provider/src/selectors.ts
  - packages/js/node/opencode-model-provider/src/transport.ts
  - packages/js/node/opencode-model-provider/test/config.test.ts
  - packages/js/node/opencode-model-provider/test/plugin.test.ts
  - packages/js/node/opencode-model-provider/test/transport.test.ts
  - packages/js/node/opencode/src/config.ts
  - packages/js/node/opencode/test/config.test.ts
priority: high
type: bug
ordinal: 49000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subagents spawned under `databricks/auto` failed on their first turn due to two upstream errors that `@dbx-tools/opencode-ai-decide` and `@dbx-tools/opencode-model-provider` currently treat as non-retryable terminal errors:

1. **Zero rate limit returned as HTTP 403 (`provider.auth`):** On `E2-DOGFOOD-DBX-TOOLS-MODEL-GATEWAY`, `/api/2.0/serving-endpoints` lists `databricks-claude-haiku-5-5` as `READY` with `CAN_QUERY`, but the underlying `system.ai.claude-haiku-5-5` service has its rate limit configured to `0`. Databricks returns HTTP `403 PERMISSION_DENIED` with message `Endpoint system.ai.claude-haiku-5-5 has a rate limit set to 0.`. OpenCode normalizes HTTP 403 to `error.type = "provider.auth"`, which `isAvailabilityFailure` in `packages/js/node/opencode-ai-decide/src/routing.ts` unconditionally rejects (`return false`), bypassing model cooldown and failover.
2. **Anthropic top-level `oneOf`/`allOf`/`anyOf` tool schema rejection (`provider.invalid-request` HTTP 400):** Host-injected MCP tools (such as `paseo_mail_mark_read` and `paseo_mailbox_manage`) define top-level `anyOf` parameter schemas without an outer `type: "object"` wrapper. While Gemini and OpenAI models on Databricks Unified Responses accept these tool schemas, routing a turn to a Claude model (`databricks-claude-sonnet-5` or `databricks-claude-fable-5`) fails with HTTP `400 BAD_REQUEST` (`tools.34.custom.input_schema: input_schema does not support oneOf, allOf, or anyOf at the top level`). Because `isAvailabilityFailure` treats all HTTP 400 `provider.invalid-request` errors as terminal caller errors and outbound tool schemas are not normalized, the turn fails immediately instead of either normalizing the schema or failing over to a compatible model.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Endpoint rate-limit 403 responses (such as `Endpoint <name> has a rate limit set to 0`) are classified as model availability failures, mark only that exact configured model/route unavailable for the cooldown window, and trigger AI Decide retry failover before any output or tool side effects.
- [x] #2 Genuine authentication and credential failures (such as invalid tokens, missing credentials, or workspace-wide 401/403 permission errors unrelated to per-endpoint rate limits) remain non-retryable and surface directly.
- [x] #3 Turns carrying tool parameter schemas with top-level `oneOf`, `allOf`, or `anyOf` either normalize into valid object schemas accepted by Claude on Unified Responses or fail over cleanly to a compatible candidate model without aborting the session.
- [x] #4 Deterministic unit tests in `@dbx-tools/opencode-ai-decide` (and `@dbx-tools/opencode-model-provider` if request/schema handling changes) cover zero-rate-limit 403 failover, genuine 403 auth non-retry, and top-level `anyOf`/`oneOf`/`allOf` tool schema handling.
- [x] #5 Managed Databricks selectors and concrete models remain hidden until the AI Decide plugin is ready, then publish together with Auto first.
- [x] #6 Managed non-standalone launches restart the supported OpenCode background service after plugin-version changes and explicitly reload unchanged installations before launching.
- [x] #7 The exact released and globally installed `dbx opencode --no-standalone -- run --model databricks/auto` path succeeds after upgrading from the previous release.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
- [x] #4 The live v0.11.72 regression is fixed in a new release, installed globally, and re-verified through Paseo/OpenCode.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Gate Databricks model publication until the AI Decide plugin has completed setup, so selectors and concrete models appear atomically only when routing is ready.
2. Synchronize managed non-standalone launches with OpenCode using a supported service restart on plugin-version changes and an explicit reload otherwise.
3. Add deterministic provider, AI Decide, and runtime tests; validate the exact global databricks/auto launch.
4. Merge to main, release, globally install the published CLI, and re-verify the Paseo/OpenCode launch path.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented in commits 8e2ee25cb, 2916d8d65, and 2e86e8b7c on task-110-auto-profile-glm. Validation passed: 32 focused tests; compiles for @dbx-tools/opencode-ai-decide, @dbx-tools/opencode-model-provider, and @dbx-tools/opencode; production and test TypeScript checks; Prettier; ESLint; package entrypoint tests; documentation source checks; docs:check-readme-policy 12/12.

Released in v0.11.72 at commit 18effcff94bd24286e49d2bb1fc3449707935c3c. GitHub Actions release run 49420572721 completed successfully, including npm and PyPI publication and documentation deployment. The configured registry reports @dbx-tools/cli latest and exact version 0.11.72. Global Bun installation completed and bun pm ls -g reports @dbx-tools/cli@0.11.72; /Users/reggie.pierce/.bun/bin/dbx, dbx --help, and dbx opencode --help were verified.

Live regression after v0.11.72: the OpenCode background service retained the pre-release @dbx-tools/opencode-model-provider API module. @dbx-tools/opencode-ai-decide failed to load with `Export named CODE_PROVIDER_ID not found`, and `databricks/auto` was unavailable. `opencode service restart` immediately restored the exact global Auto launch, proving stale background-service module state.

Implemented readiness gating and managed background-service synchronization. The provider now publishes no Databricks models while `includeSelectors` is enabled until AI Decide has installed its routing hooks; it then publishes Auto-first selectors and concrete models together. Non-standalone launches now restart OpenCode once when the managed plugin fingerprint changes and call `opencode reload` on unchanged installs. Validation so far: 48 package tests passed across the three affected packages, 20 focused tests passed after formatting, all three affected TypeScript compiles passed, Prettier passed, generated root ESLint passed before formatting-only changes, and documentation source/readme policy checks passed.

Release and live verification completed for v0.11.73. Commit 2ea583b2f was merged to main in ef859e42f and released from 97ce6fb9d84d7c0e5b8ed7e5fc1868c4bce096b8. GitHub Actions release run 49424866969 succeeded: validation, npm and PyPI publication, docs build, and Pages deployment all passed.

Installed @dbx-tools/cli@0.11.73 globally with Bun. The managed OpenCode package paths and service fingerprint all resolve @dbx-tools/opencode, @dbx-tools/opencode-model-provider, and @dbx-tools/opencode-ai-decide at 0.11.73. The first exact non-standalone Auto launch automatically restarted the stale OpenCode service and returned AUTO_OK after failover. A second unchanged-install launch invoked `opencode reload`, logged `location services reloaded`, loaded both plugins without errors, and returned AUTO_RELOAD_OK. Native `opencode models` lists databricks/auto first. Paseo provider discovery includes `AI Decide - Auto` as databricks/auto alongside the concrete models.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed AI Decide failover for endpoint-specific zero-rate-limit 403s while preserving terminal handling for genuine authentication failures. Normalized top-level union tool schemas for Claude-compatible Unified Responses. Added readiness-gated model publication so Auto and concrete Databricks models become visible together with Auto first, and synchronized managed non-standalone launches with OpenCode service restart/reload behavior.

Validation passed across focused package tests, affected compiles, full repository tests, generated ESLint, formatting, documentation policy, and the v0.11.73 release workflow. @dbx-tools/cli@0.11.73 is installed globally. Both the upgrade/restart path and unchanged/reload path succeeded through the exact `dbx opencode --no-standalone -- run --model databricks/auto` command, and Paseo now discovers databricks/auto.
<!-- SECTION:FINAL_SUMMARY:END -->
