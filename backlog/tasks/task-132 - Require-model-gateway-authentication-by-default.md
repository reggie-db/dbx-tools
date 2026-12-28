---
id: TASK-132
title: Require model gateway authentication by default
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-28T17:46:42Z'
updated_date: '2026-12-28T18:04:11Z'
labels:
  - model-gateway
  - cli
dependencies: []
priority: high
type: security
ordinal: 80000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The standalone model gateway listens on 0.0.0.0:4000 and admits any local process without a token because loopback bypass defaults on. Any local process can therefore spend the configured Databricks credentials, and clients configured with placeholder tokens appear to work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Starting the gateway without auth options requires a bearer token from every peer, including loopback
- [x] #2 Without a configured token source the CLI creates and reuses a private token file, and the token command prints that same token
- [x] #3 Unauthenticated loopback access requires the explicit --allow-loopback option
- [x] #4 Service installation persists the token file path and never the token
- [x] #5 CLI reference and gateway guides describe the new default
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Default allowLoopback to false and enforce the token at server startup. 2. Default the CLI and service token file to ~/.dbx-tools/model-gateway/token. 3. Update tests, guides and generated CLI reference. 4. Release, then reinstall the local service without loopback bypass.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Focused option, CLI, Genie runtime, token and server smoke tests pass; compile, format and docs link checks pass. Source pushed in 1d5c05947; release started.

Released in 0.11.101; release workflow 52352478454 succeeded. The first release attempt failed on stale Graphiti node bindings, regenerated in 06f92ca35. The local service now runs with --no-allow-loopback: no token and a wrong token return 401, the saved token returns 200. It is still on 0.11.84, because Lakebrain Ops on main reads only version 4 events (dbx-lakebrain TASK-5 and TASK-6).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The standalone gateway requires its bearer token from every client by default, including loopback. The CLI, service and token command share ~/.dbx-tools/model-gateway/token when no source is configured, and --allow-loopback is an explicit opt-in. Unit, CLI, smoke, compile and release validation passed. Upgrading the local service past 0.11.84 waits for the Lakebrain version 5 event reader.
<!-- SECTION:FINAL_SUMMARY:END -->
