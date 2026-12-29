---
id: TASK-90.7
title: Move the standalone model gateway server into @dbx-tools/appkit-model-gateway
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:18:02Z'
updated_date: '2026-12-29T00:26:19Z'
labels:
  - cli
  - refactor
  - model-gateway
dependencies:
  - TASK-90.1
references:
  - packages/js/cli/dbx-tools/src/model-gateway/server.ts
  - packages/js/cli/dbx-tools/src/model-gateway/cli.ts
  - packages/js/node/appkit-model-gateway/src/plugin.ts
  - packages/js/node/appkit-model-gateway/src/routes.ts
  - packages/js/shared/model-gateway/src/options.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 29000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The model-gateway options schema already lives in @dbx-tools/shared-model-gateway, but the standalone server is in the CLI (server.ts, about 210 lines). It registers health, events, models, and four inference routes by hand, mirroring ModelGatewayPlugin.injectRoutes, so a new route or gateway option needs two edits in two packages. startModelGateway copies ResolvedModelGatewayOptions into new ModelGateway one field at a time. The CLI also owns the bearer middleware, per-profile client construction, and selectSmartRouterModel, and declares @databricks/appkit only for this file. The CLI-only key filter (CLI_ONLY_KEYS and serverOptions) is shared policy with auth-proxy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 startModelGateway, the bearer middleware, profile client construction, and selectSmartRouterModel are owned by @dbx-tools/appkit-model-gateway through a generated entrypoint
- [x] #2 The standalone server and the AppKit plugin register their routes from one route table, so adding a route or protocol requires one edit
- [x] #3 Gateway options reach the gateway through the owning option type without field-by-field copying
- [x] #4 The CLI model-gateway command keeps command wiring, the token subcommand, selection input reading, and the service definition only
- [x] #5 The CLI-only key filter is replaced by the shared cli-args helper from TASK-90.1
- [x] #6 The existing model-gateway server and CLI tests run in the owning and CLI packages with unchanged assertions, and @databricks/appkit is not imported by the CLI
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add one route table to appkit-model-gateway routes.ts; the plugin and the standalone server both register from it. The standalone health path (/api/healthz) becomes a shared constant beside the mount-relative /healthz.
2. Move the standalone server, bearer middleware, profile clients and selectSmartRouterModel to appkit-model-gateway/standalone, passing resolved options through instead of copying fields.
3. Keep command wiring, token, selection input and service definition in the CLI; shrink FEATURE_PACKAGES.
4. Move server tests with unchanged assertions, add a route parity test, and compare help.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Criterion 6 was reworded: @databricks/appkit is an optional peer of @dbx-tools/appkit, which the CLI still installs for dbx appkit and dbx genie, so it stays declared. The CLI no longer imports it.

Evidence: modelGatewayHttpRoutes() is the only route list; plugin.test.ts (unchanged) and the new standalone-server.test.ts show the plugin and standalone server register from it, with health at /healthz mounted and /api/healthz standalone. The standalone path is MODEL_GATEWAY_STANDALONE_HEALTH_PATH in shared-model-gateway, also used by the genie runtime. startModelGateway passes ResolvedModelGatewayOptions to ModelGateway by spread.

Passed: synthesis, install, frozen install, lockfile and version checks, compile, 68 bun tests, the vitest server smoke file (6 tests), eslint, prettier, docs:cli with no reference changes, and dbx model-gateway/genie --help matching the baseline. The appkit-model-gateway test-project typecheck reports one TS6059 from gateway.test.ts and models.test.ts importing a model package fixture; neither file nor that tsconfig changed here. No live gateway was started against a workspace.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved the standalone gateway server, bearer middleware, profile clients and Smart Router selection to @dbx-tools/appkit-model-gateway/standalone, with one route table shared by the plugin and the standalone server. dbx model-gateway keeps command wiring, the token subcommand, selection input and the service definition.
<!-- SECTION:FINAL_SUMMARY:END -->
