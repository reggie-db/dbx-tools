---
id: TASK-110
title: >-
  Fail over OpenCode AI Decide on zero-rate-limit 403s and top-level tool schema
  rejections
status: Done
assignee: []
created_date: '2026-12-14T22:09:40Z'
updated_date: '2026-12-15T02:10:38Z'
labels:
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/routing.ts
  - packages/js/node/opencode-ai-decide/src/plugin.ts
  - packages/js/node/opencode-model-provider/src/plugin.ts
modified_files:
  - packages/js/node/opencode/src/runtime.ts
  - packages/js/node/opencode/test/runtime.test.ts
  - packages/js/node/opencode/test/cache-upgrade.smoke.test.ts
  - packages/js/node/opencode/README.md
  - packages/js/node/opencode/index.ts
  - packages/js/cli/dbx-tools/test/opencode-import.smoke.test.ts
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
1. Replace in-place managed OpenCode plugin references with version- or fingerprint-specific module trees so a long-lived externally owned `opencode serve` process imports a fresh module graph after upgrades.
2. Preserve dependency ownership and matching provider/AI Decide versions, and add deterministic tests for managed path/config generation.
3. Add a real-process smoke test that keeps OpenCode serve alive across a managed plugin path upgrade and verifies `databricks/auto` becomes available without restarting the process.
4. Validate focused tests and compiles, then reproduce with a brand-new real Paseo Auto agent.
5. Merge all TASK-110 work into main, run the root release, install the released CLI globally with Bun, and re-verify through Paseo before finalizing the task.

6. Replace raw Bun package-cache references with version-specific self-contained plugin capsules whose dependency trees are resolvable, and add a real OpenCode smoke test that loads the actual packaged plugins rather than a synthetic fixture.

7. Treat prior content-addressed dbx-tools capsule paths as owned plugins by reading their package identity, remove stale generations during config upsert, preserve their options, and add regression coverage before a corrective release and clean live Paseo verification.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented in commits 8e2ee25cb, 2916d8d65, and 2e86e8b7c on task-110-auto-profile-glm. Validation passed: 32 focused tests; compiles for @dbx-tools/opencode-ai-decide, @dbx-tools/opencode-model-provider, and @dbx-tools/opencode; production and test TypeScript checks; Prettier; ESLint; package entrypoint tests; documentation source checks; docs:check-readme-policy 12/12.

Released in v0.11.72 at commit 18effcff94bd24286e49d2bb1fc3449707935c3c. GitHub Actions release run 49420572721 completed successfully, including npm and PyPI publication and documentation deployment. The configured registry reports @dbx-tools/cli latest and exact version 0.11.72. Global Bun installation completed and bun pm ls -g reports @dbx-tools/cli@0.11.72; /Users/reggie.pierce/.bun/bin/dbx, dbx --help, and dbx opencode --help were verified.

Live regression after v0.11.72: the OpenCode background service retained the pre-release @dbx-tools/opencode-model-provider API module. @dbx-tools/opencode-ai-decide failed to load with `Export named CODE_PROVIDER_ID not found`, and `databricks/auto` was unavailable. `opencode service restart` immediately restored the exact global Auto launch, proving stale background-service module state.

Implemented readiness gating and managed background-service synchronization. The provider now publishes no Databricks models while `includeSelectors` is enabled until AI Decide has installed its routing hooks; it then publishes Auto-first selectors and concrete models together. Non-standalone launches now restart OpenCode once when the managed plugin fingerprint changes and call `opencode reload` on unchanged installs. Validation so far: 48 package tests passed across the three affected packages, 20 focused tests passed after formatting, all three affected TypeScript compiles passed, Prettier passed, generated root ESLint passed before formatting-only changes, and documentation source/readme policy checks passed.

Release and live verification completed for v0.11.73. Commit 2ea583b2f was merged to main in ef859e42f and released from 97ce6fb9d84d7c0e5b8ed7e5fc1868c4bce096b8. GitHub Actions release run 49424866969 succeeded: validation, npm and PyPI publication, docs build, and Pages deployment all passed.

Installed @dbx-tools/cli@0.11.73 globally with Bun. The managed OpenCode package paths and service fingerprint all resolve @dbx-tools/opencode, @dbx-tools/opencode-model-provider, and @dbx-tools/opencode-ai-decide at 0.11.73. The first exact non-standalone Auto launch automatically restarted the stale OpenCode service and returned AUTO_OK after failover. A second unchanged-install launch invoked `opencode reload`, logged `location services reloaded`, loaded both plugins without errors, and returned AUTO_RELOAD_OK. Native `opencode models` lists databricks/auto first. Paseo provider discovery includes `AI Decide - Auto` as databricks/auto alongside the concrete models.

Post-v0.11.73 correction: real Paseo agents `af2781ae-8999-4ed2-81b3-a9dad72be416` and `fdcd8b7e-ab12-4f4d-927e-094e37b7412a` failed immediately with `Model unavailable: databricks/auto`. Paseo owns a long-lived `opencode serve --hostname 127.0.0.1 --port 0` process that predates the global update; the supported background-service restart does not restart it. Its logs showed mixed stale/new Bun modules (`aiDecideReady` and `CODE_PROVIDER_ID` exports missing) after package files changed in place. CLI-only verification used a separately restarted process and was not sufficient. TASK-110 is reopened until a long-lived Paseo-owned server survives plugin upgrades and a newly created Paseo Auto agent succeeds.

Implemented immutable managed plugin references in `@dbx-tools/opencode`. Global installations now resolve the exact installed provider and AI Decide versions through Bun's package cache, verify the cached package contents match the installed packages, and write those version-specific paths to OpenCode config. Workspace development continues to use source paths so OpenCode can watch local files. Added deterministic cache-path/content tests and a real-process smoke test that keeps one `opencode serve` process alive, switches from a v1 plugin path to a v2 path, reloads configuration, and verifies `databricks/auto` appears without a process restart. Focused evidence: 16 targeted tests passed including both smoke suites; @dbx-tools/opencode and @dbx-tools/cli compiles passed; @dbx-tools/opencode 12/12 unit tests and @dbx-tools/cli 125/125 unit tests passed; Prettier, generated ESLint, docs source/readme policy, and 272-page Markdown link validation passed.

Live v0.11.74 evidence: both released plugins fail to load from raw Bun cache paths because @dbx-tools/auth cannot be resolved. The restarted Paseo daemon therefore exposes 83 concrete models but no databricks/auto selector. A new real Paseo Auto agent c9c2fc99-d5b2-4210-848a-0cc98b6d0b6e failed with Model unavailable: databricks/auto.

Correction implementation now builds a content-addressed plugin capsule with a complete runtime dependency graph. Matching Bun cache packages are linked into immutable wrappers; same-version cache mismatches are copied exactly from the installed graph. Required peer dependencies are included and optional peers are excluded. A new real-process smoke test imports both current built plugins through the generated capsule. Focused evidence: 7 tests passed across runtime and capsule smoke suites; @dbx-tools/opencode compile and Prettier passed. A temporary capsule built from the actual globally installed v0.11.74 provider and AI Decide graphs imported both plugin entrypoints successfully; the first build completed in about 20 seconds and a cached resolution in about 1.1 seconds.

v0.11.75 root cause: the capsule package directories contained symlinked package.json and lib entries. OpenCode canonicalized those entrypoints back to Bun's cache, bypassing the capsule dependency links, so the plugins were either ignored or loaded without their dependency graph. Capsule format 2 now materializes every package's contents as real files while retaining only relative dependency links inside the complete graph. Added a real OpenCode smoke that loads a generated capsule and verifies databricks/auto is published; focused evidence: 12 unit tests, 3 smoke tests, and @dbx-tools/opencode compile passed. A capsule generated from the globally installed v0.11.75 graph now logs both real plugin entrypoints loading from the capsule with no plugin-load failure.

Final v0.11.76 evidence: the full root validation completed successfully with 2,589 Bun tests passed, 1 skipped, 0 failed; the serial Bun lane passed 82/82; formatting, ESLint, documentation source, README policy, and link checks passed. Release v0.11.76 was created at d3744ab645b32fab6728c2a6c0053db0c9a21d90, pushed to main/tag v0.11.76, published to the configured local npm/Python registries, and GitHub Actions run 49439019817 was started without waiting as requested. `bun add -g @dbx-tools/cli@0.11.76` installed the exact release globally. The managed OpenCode configuration was regenerated for E2-DOGFOOD-DBX-TOOLS-MODEL-GATEWAY and FEVM-REGGIE-PIERCE-AWS-MODEL-GATEWAY. The supported desktop-managed Paseo restart retained supervisor PID 76703 and replaced the worker with PID 96323. `paseo provider models opencode --json` then published `AI Decide - Auto` as `databricks/auto`. The exact global command `dbx opencode --no-standalone ... -- run --model databricks/auto` returned `AUTO_0_11_76_OK` after an availability retry. New real Paseo agent 7a6c5524-fcd8-4b35-bb29-4c59e5e0217c completed on model `databricks/auto`; its timeline contains the exact response `PASEO_AUTO_0_11_76_OK`.

Live v0.11.76 follow-up: the new Paseo Auto agent succeeded, but its timeline then showed extra assistant turns responding to the AI Decide selection text. OpenCode 2.4.5 documents session synthetic input as model-readable user input; `resume: false` only delays delivery until the next execution. The existing selection synthetic therefore contaminated later turns despite being intended as a display-only event. Reopened TASK-110 to remove the queued synthetic input while retaining durable selection metadata, then re-release and re-verify a clean single-response Paseo Auto agent.

Post-v0.11.77 live diagnosis found six managed plugin entries in the global OpenCode config: three provider/AI Decide capsule generations. Content-addressed package paths do not contain package names, so the upsert failed to recognize prior capsules and OpenCode loaded v0.11.76 synthetic-input behavior alongside v0.11.77. Updated config ownership detection to read absolute plugin package manifests, prune all prior dbx-tools generations, and preserve their options. Regression tests pass, and applying the new upsert to a temporary copy of the live config reduced six managed entries to the intended current pair.

Corrective v0.11.78 evidence: clean root validation passed with the ignored root .env moved aside and restored by trap, preserving the suite's temporary dotenv coverage. Bun unit lanes passed 2,590 tests with 1 platform skip and 0 failures plus 82/82 serial tests; Python, integration, ESLint, formatting, generated-source, README policy, and documentation checks passed. Release commit e561f58ff created and published v0.11.78; GitHub Actions run 49443673504 was started without waiting. Global Bun installation reports @dbx-tools/cli@0.11.78. The effective OpenCode config now contains exactly two managed capsules: @dbx-tools/opencode-model-provider@0.11.78 and @dbx-tools/opencode-ai-decide@0.11.78. Paseo restarted successfully and publishes AI Decide - Auto as databricks/auto. The exact global Auto probe returned AUTO_0_11_78_OK after availability failover. New Paseo agent dd077e49-bf0d-4837-9324-0b89bdfbdf21 completed idle on databricks/auto with exactly one assistant message, PASEO_AUTO_0_11_78_OK, and no assistant response to selection text. AI Decide records the selection through ctx.session.update metadata, which emits OpenCode's native durable session.metadata.updated event; it does not use synthetic/model-readable input.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed AI Decide failover for endpoint-specific zero-rate-limit 403s, preserved genuine authentication failures, normalized Claude-incompatible top-level tool unions, gated managed model publication until AI Decide readiness, and made long-lived OpenCode/Paseo upgrades use complete immutable plugin capsules. The final corrective upgrade removes stale capsule generations by package identity while preserving options, so old synthetic selection behavior cannot load beside the current plugin. Released and globally installed v0.11.78. The effective config contains one provider and one AI Decide plugin, the restarted Paseo catalog exposes databricks/auto, the direct Auto command succeeds, and a new Paseo Auto agent produces exactly one intended response. Model selection is published only as session metadata through OpenCode's native durable session.metadata.updated event, never as model input.
<!-- SECTION:FINAL_SUMMARY:END -->
