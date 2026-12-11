---
id: doc-207
title: 2026-12-07-fix-postgraph-concurrent-schema-initialization - tasks
type: other
created_date: '2026-12-11T22:45:34Z'
updated_date: '2026-12-11T22:58:57Z'
---
> Imported supporting material for [TASK-17](../../../../tasks/task-17%20-%202026-12-07-fix-postgraph-concurrent-schema-initialization.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Reproduce and bound the owner defect

- [x] 1.1 Add a disposable-schema integration fixture for two independent provisioners with synchronization barriers around dependent function/trigger DDL; verify the installed behavior reproduces the reported failure without customer data, sleeps, or elapsed-time assertions and record exact dependency versions.
- [x] 1.2 Trace every public provisioning entry point, its effective schema resolution and physical connection use; verify a checked-in regression test identifies which paths bypass schema coordination and document the confirmed versus inferred findings.

## 2. Implement cross-process schema coordination

- [x] 2.1 Add owner-level database/effective-schema advisory coordination with pinned-connection protected DDL; verify same-schema/different-realm provisioners serialize across processes while independent schema provisioners do not share the coordination key.
- [x] 2.2 Compose a supported atomic/idempotent post-graph trigger lifecycle or land the necessary upstream post-graph change instead of copying its DDL; verify forced trigger/function interleaving cannot leave missing-function or invalid-trigger catalog state.
- [x] 2.3 Propagate failure and cancellation through lock acquisition and protected provisioning, including connection loss and database timeouts; verify waiting/holding cancellation releases resources and a later provisioner reconciles the same schema without graph deletion.
- [x] 2.4 Document the public provisioning contract, cooperating-writer boundary and required privileges in the Graphiti package guide; verify examples keep connection-only initialization separate and do not add model discovery or consumer wrappers.

## 3. Verify preservation and release readiness

- [x] 3.1 Run the same-schema concurrency fixture repeatedly with populated graph records and ingestion receipts; verify identities/payloads survive repeated provisioning, required native trigger functions and foreign-key cascades work without reverse-deleting edge endpoints, and graph projection replay/atomicity tests still pass.
- [x] 3.2 Add regression coverage for connection-only initialization and lazy reads with a DDL-restricted caller; verify neither path provisions schemas, discovers models, or invokes embeddings.
- [x] 3.3 Run targeted Graphiti/PostGraph tests and strict OpenSpec validation; record exact results, dependency requirements and untested boundaries beside this change without claiming the operational serialization workaround is the library fix.

## Workflow follow-up

- Combined implementation was authorized by the user: "Do post graph and new graphiti work in one."
- Release through the existing lockstep publication workflow after implementation and targeted validation; upgrade consumers through published dependencies and verify an authorized concurrent canary over unchanged snapshots.
- Archive only after the owner-level concurrency contract and preservation/cancellation tests pass; retain the dated failure evidence and operational recovery limits.
