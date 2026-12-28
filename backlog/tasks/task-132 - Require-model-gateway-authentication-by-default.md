---
id: TASK-132
title: Require model gateway authentication by default
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-28T17:46:42Z'
updated_date: '2026-12-28T17:52:33Z'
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
- [ ] #1 Starting the gateway without auth options requires a bearer token from every peer, including loopback
- [ ] #2 Without a configured token source the CLI creates and reuses a private token file, and the token command prints that same token
- [ ] #3 Unauthenticated loopback access requires the explicit --allow-loopback option
- [ ] #4 Service installation persists the token file path and never the token
- [ ] #5 CLI reference and gateway guides describe the new default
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
<!-- SECTION:NOTES:END -->
