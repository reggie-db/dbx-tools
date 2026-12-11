---
id: doc-52
title: OpenSpec closeout review
type: other
created_date: '2026-12-11T22:43:41Z'
updated_date: '2026-12-11T22:58:24Z'
---
> Imported supporting material for [TASK-70](../../../../tasks/task-70%20-%20OpenSpec-closeout-review.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# OpenSpec closeout review

Status: complete. Reviewed and archived on December 6, 2026, against commit
`672b267a07746b470fdc15fece8580ac8c061d62` and the unchanged runtime source.
This is a source-and-existing-evidence review, not a new runtime audit or live
verification. Task checkboxes alone were not used to determine whether work was
still needed. No runtime changes, service restarts, release, or deployment are
part of this closeout.

## Completed changes

- `add-persistent-dev-watch-services`: archive with its
  `development-persistent-services` requirements synced. The core
  `DevService` contract and `commandDevService()` live in
  `packages/js/node/core/src/dev-service.ts`. The watcher starts services once,
  retains them across backend replacement, pins the backend port while they
  run, and stops them after the backend in `projen/tasks/dev-watch.ts`.
  `projen/test/dev-watch-loop.test.ts` covers service persistence and shutdown;
  `projen/test/dev-watch-shutdown.test.ts` covers shutdown races and escalation.
- `split-appkit-dev-reload`: archive with its `appkit-dev-loop` requirements
  synced. Server-graph classification, generated-output exclusions, 300 ms
  default debounce, paused reload, browser state, and per-app port ownership
  have implementation owners under `projen/src/dev-watch*.ts`,
  `projen/tasks/dev-watch.ts`, and `projen/src/vite-dev-loop*.ts`. The change's
  design records actual demo and browser verification. This does not change the
  separate raw Bun-watch task into the external supervisor.

The persistent-service port-pinning requirement is the more specific policy when
services run. Otherwise the dev-loop spec allows moving a port that remains
occupied. These are conditional policies, not two competing implementations.

## Superseded tunnel plan

Archive `fix-native-dev-tunnel-restart-lifecycle` without syncing
`development-tunnel-lifecycle`. Do not check off its 15 unperformed tasks or
publish its proposed readiness and native-reload guarantees as implemented.

The original fix coupled tunnel registration to backend teardown and
replacement. `packages/js/cli/dbx-tools/src/tunnel/routes.ts` now owns a separate
gate, a proxy per upstream, one supervised Portr client, a route-store lease,
and serialized reconciliation. Backend availability is not a reconciliation
input. `packages/js/node/tunnel/src/portr.ts` accepts the edge's upstream-offline
condition and supervises every configured public route. The existing
`persistent-port-tunnels` main spec covers this architecture.

The optional AppKit adapter is not removed. Its interceptor still initializes
clients inside the application, and `projen/src/appkit-workspace.ts` still
generates raw `bun --watch` development commands. Asynchronous cleanup on that
reload path and proof that a public response reaches the newest backend were
not established by this review. Keeping a standalone route alive is not proof
of those stronger, different guarantees. The retained identity proposal already
owns late-initializer shutdown and native-server startup review; do not revive a
watcher-owned tunnel service as its solution.

## Changes that remain needed

### PostGraph concurrent schema initialization

Keep `fix-postgraph-concurrent-schema-initialization` open.
`PGGraphMaintenanceOperations.build_indices_and_constraints_pg()` in
`packages/py/graphiti/src/dbx_tools/graphiti/postgraph/operations/graph_ops.py`
still issues vertex/edge creation and dependent DDL as separate client calls
without a pinned-connection database/schema provisioning lock. Both its public
maintenance method and `PostGraphDriver.build_indices_and_constraints()` call
that path. Projection's realm-scoped write lock does not serialize schema
provisioning. Reproducing the reported race remains necessary; this review does
not turn the concurrency hypothesis into a confirmed root cause.

### Request-scoped Mastra tools

Keep `support-request-scoped-mastra-tools` open.
`MastraAgentDefinition.tools` in
`packages/js/node/appkit-mastra/src/agents.ts` remains a static map or
setup-time callback. `buildAgents()` resolves that callback before constructing
the shared agent. Native dynamic Code Mode already resolves per request, but
does not supply the proposed authenticated consumer resolver with per-turn MCP
resource cleanup. Reuse that native extension point rather than duplicating it.

### Authenticated tunnel identity boundary

Keep `support-authenticated-tunnel-dev-obo-boundary` open and rebase its owner
paths before implementation. AppKit mounting, lifecycle, and native startup
coordination belong in `packages/js/node/appkit-tunnel`; shared gate behavior
and `AuthGateApi` remain in `packages/js/node/tunnel`.

- No `APPKIT_DEV_OBO` coordination is present in the adapter or `createApp()`.
- `gateRequest()` still passes unrecognized Hosts through and matches protected
  paths with case-sensitive string comparisons. The adapter mounts those
  decisions on native Express routes. Standalone proxying does not certify the
  optional in-process listener's authority policy.
- `AuthGateApi` has no accessor proving the authenticated identity of the exact
  request after session-cookie stripping.
- `stampRequestContextUser()` in
  `packages/js/node/appkit-mastra/src/server.ts` still replaces attributed email
  with `currentUser.me()` in development service-principal context.

Independent tunnel lifecycle does not settle these authentication and caller
attribution boundaries. Email authentication must not imply Databricks OBO.

### Chat diagnostics and trace integrity

Keep `restore-chat-diagnostics-and-trace-integrity` open, reusing existing
contracts rather than implementing its entire checklist from scratch.
`MLFLOW_TRACE_PART_TYPE` and `MlflowTracePartDataSchema` already exist in
`packages/js/shared/mastra/src/feedback.ts`; live trace headers, transient SSE
parts, and topology tests also exist. However:

- `_telemetry.ts` publishes the trace part as transient;
  `ui/mastra/src/react/chat-history.ts` resets `feedbackByMessage` on hydration.
  Durable per-message history restoration remains missing.
- `ui/mastra/src/react/bubbles.tsx` exposes the MLflow action; no manager-gated
  direct Genie diagnostic resolution was found in the shared routes, server,
  or clients.
- `directMlflowTraceLocation()` validates three-part locations, but
  `normalizeUcPrefix()` used by other promotion paths only normalizes strings.
  The plan's unified destination-validation review still applies.

Metadata restoration remains evidence-driven. Preserve current non-blocking
telemetry and do not revert the provider or reimplement existing trace contracts.

## Concurrent planning

`add-graphiti-projection-lifecycle-and-budget-contracts` appeared as untracked
work during this review and was left untouched and out of this commit. Its
proposal is distinct from schema provisioning: authoritative replace/remove/
erase operations and per-model-request admission/settlement are not supplied by
the current `KnownGraphProjection` upsert/read/receipt surface or
`GraphitiRuntime`. It is not a completed change to archive; its author owns the
remaining planning and implementation decisions.

## Validation boundary

Only OpenSpec structure, spec-sync equivalence, formatting, and documentation
links are checked for this documentation-only closeout. Prior runtime and test
evidence is retained, not represented as rerun. No broad test suite or live
tunnel restart is required to move completed or explicitly superseded plans.

- Strict main-spec validation: 16 of 16 pass.
- Strict validation of the four retained original changes: all pass.
- Both synced main specs match their archived requirements and Purpose; the
  dev-loop port policy explicitly excludes persistent-service port pinning.
- Documentation link check: 223 generated Markdown pages pass.
- Scoped formatting and `git diff --check`: pass.
