---
id: TASK-86
title: Mastra auth and session lifecycle
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-11T22:47:02Z'
updated_date: '2026-12-29T03:22:07Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/work/enhancements/doc-71 - Mastra-auth-and-session-lifecycle.md
type: enhancement
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
First address request-scoped catalog and lookup lifetime, probe isolation, workspace creation, sidebar retry and MLflow deadlines. Then verify caller policy and expiry requirements against doc-71.

Use the trusted AppKit user in RequestContext for model and tool calls, require the configured identity on detached and resumed paths, and assess native suspension, token lifetime and caller isolation against installed Mastra. Verify observed behavior separately from deployment-only checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Progress note: Phase 0 and deployed demo thread-loading issues resolved; targeted fixes identified in doc-71 (single RequestContext user source, resolver memoization, per-tool auth policies) remain active. Task remains In Progress.

Started Phase 1 targeted slice: token payload logs now emit claim names only; durability documentation no longer claims restart/cross-process recovery without explicit Mastra recovery; Genie One availability cache uses finite 5-minute TTL; MLflow request discovery no longer retains caller client; model and Genie identity paths are being changed to fail closed under user mode; MCP active clients are tracked one per stable id.

Checkpoint: landed and validated a focused Phase 1/early-Phase 2 slice. Phase 1: model workspace resolution now fails closed under genieIdentity=user when only SP context exists; Genie tools enforce configured identity mode instead of accepting stamped SP context silently; MLflow request-scoped trace-prefix discovery no longer promotes the caller client into app-wide trace promotion state; MCP active clients are bounded per stable id; token payload debug logging now emits claim names only; durability config text no longer claims restart/cross-process recovery without explicit Mastra recovery; Genie One availability cache now uses finite 5-minute TTL semantics. Early Phase 2 started: request-local memoization added for MCP tool resolution and Code Mode resolution; Databricks filesystem SDK clients are memoized per source workspace client; capability probe process cache is now keyed by host+auth identity instead of client object. Focused validation passed: shared/core token.test.ts; appkit-model-gateway ai-decide.test.ts + smart-router.test.ts; appkit-mastra model.test.ts + genie.test.ts + genie-one.test.ts + mcp-readiness.test.ts + mlflow.smoke.test.ts.

December 23, 2026 backlog review: The first slice (fb59f4be7) shipped in v0.11.79. Model, Genie and MCP readiness suites passed (19, 3 and 4 tests). Resume doc-71 by checking explicit caller policies in appkit-memory and search, which still read ambient context. Verify detached and resumed runs before tackling expiry and reauthorization. Also check sidebar thread error recovery and the MLflow experiment lookup timeout.

Recovered from branch task-86-mastra-auth-session (recorded December 14, 2026, before the December 23 review): Progress note: Identity and server context tests pass (18/18). Phase 1 correctness (model SP fallback rules, Genie auth check, token payload logging) and Phase 2 memoization remain tracked in doc-71.

73a9e27cc, c1a52b9b3, 6dde1322b and 9f7d67017 addressed thread-list errors with Retry, MLflow deadlines, per-identity probes, current-token catalog refresh, step-budget client priority and redundant demo workspaces. Local chat and durable tool replay verified against FEVM. Deployed dbx-tools-demo currently reports CRASHED; logs at 2026-12-22T22:17:30Z show unexpected PostgreSQL termination. An actual forwarded-user expiry/resume test remains outstanding.

Merged task-86-identity (e1ce9da88..6e444f866) after reviewing the caller resolver, resume checks and workflow run ownership. Full test and compile passed on main; smoke suites passed for appkit, appkit-mastra, appkit-generator, appkit-web-search, appkit-slides and ui/mastra. Known gaps: no toolCallId idempotency (writes fail instead of repeating); a Genie question accepted before a rejected credential is not picked up again; workspace file tools and Code Mode do not pause on a 401 partway through; model calls have no lifetime check. The deployed demo crash was an unhandled pg pool error on the Mastra-owned pool; fixed with handlePoolDisconnects and a test that fails without it. Deployed checks follow the next release.

Released in 0.11.103 and deployed to dbx-tools-demo on December 29, 2026 (UTC). Deployed checks: app RUNNING; idle readiness 306 ms; ask_genie turn 3024dce4-d59d-4122-b64b-5976cc30581b answered in 38 s with the signed-in user context; durable replay complete, 75 events, zero errors; a browser request with spoofed x-forwarded-user and x-forwarded-email returned the same conversation list as the real user, so those headers were not honored. Not verified live: the Continue card with a token near expiry, a second signed-in user, token exp and lifetime, polling after expiry, and resume after a process restart. Deterministic tests cover user isolation, expiry suspension and rejected resumes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tools and model calls resolve credentials through one caller policy, never fall back from a user to the app, and pause for the same user to continue when a token is about to expire. Released and deployed in 0.11.103. The Continue flow has only been tested deterministically; remaining gaps are in the notes.
<!-- SECTION:FINAL_SUMMARY:END -->
