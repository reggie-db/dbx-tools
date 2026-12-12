---
id: TASK-90.7
title: Move the standalone model gateway server into @dbx-tools/appkit-model-gateway
status: Backlog
assignee: []
created_date: '2026-12-12T03:18:02Z'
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
- [ ] #1 startModelGateway, the bearer middleware, profile client construction, and selectSmartRouterModel are owned by @dbx-tools/appkit-model-gateway through a generated entrypoint
- [ ] #2 The standalone server and the AppKit plugin register their routes from one route table, so adding a route or protocol requires one edit
- [ ] #3 Gateway options reach the gateway through the owning option type without field-by-field copying
- [ ] #4 The CLI model-gateway command keeps command wiring, the token subcommand, selection input reading, and the service definition only
- [ ] #5 The CLI-only key filter is replaced by the shared cli-args helper from TASK-90.1
- [ ] #6 The existing model-gateway server and CLI tests run in the owning and CLI packages with unchanged assertions, and the CLI no longer declares @databricks/appkit
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
