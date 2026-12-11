---
id: TASK-17
title: 2026-12-07-fix-postgraph-concurrent-schema-initialization
status: Done
assignee: []
created_date: '2026-12-11T22:46:33Z'
updated_date: '2026-12-11T22:55:28Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-07-fix-postgraph-concurrent-schema-initialization/doc-202
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-07-fix-postgraph-concurrent-schema-initialization.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-fix-postgraph-concurrent-schema-initialization/doc-203
    - 2026-12-07-fix-postgraph-concurrent-schema-initialization-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-fix-postgraph-concurrent-schema-initialization/doc-204
    - 2026-12-07-fix-postgraph-concurrent-schema-initialization-evidence.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-fix-postgraph-concurrent-schema-initialization/doc-205
    - 2026-12-07-fix-postgraph-concurrent-schema-initialization-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-fix-postgraph-concurrent-schema-initialization/specs/postgraph-schema-provisioning/doc-206
    -
    2026-12-07-fix-postgraph-concurrent-schema-initialization-specs-postgraph-schema-provisioning-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-fix-postgraph-concurrent-schema-initialization/doc-207
    - 2026-12-07-fix-postgraph-concurrent-schema-initialization-tasks.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source change was already archived. Done preserves that recorded disposition, including any documented deferred or waived acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Add a disposable-schema integration fixture for two independent provisioners with synchronization barriers around dependent function/trigger DDL; verify the installed behavior reproduces the reported failure without customer data, sleeps, or elapsed-time assertions and record exact dependency versions.
- [x] #2 1.2 Trace every public provisioning entry point, its effective schema resolution and physical connection use; verify a checked-in regression test identifies which paths bypass schema coordination and document the confirmed versus inferred findings.
- [x] #3 2.1 Add owner-level database/effective-schema advisory coordination with pinned-connection protected DDL; verify same-schema/different-realm provisioners serialize across processes while independent schema provisioners do not share the coordination key.
- [x] #4 2.2 Compose a supported atomic/idempotent post-graph trigger lifecycle or land the necessary upstream post-graph change instead of copying its DDL; verify forced trigger/function interleaving cannot leave missing-function or invalid-trigger catalog state.
- [x] #5 2.3 Propagate failure and cancellation through lock acquisition and protected provisioning, including connection loss and database timeouts; verify waiting/holding cancellation releases resources and a later provisioner reconciles the same schema without graph deletion.
- [x] #6 2.4 Document the public provisioning contract, cooperating-writer boundary and required privileges in the Graphiti package guide; verify examples keep connection-only initialization separate and do not add model discovery or consumer wrappers.
- [x] #7 3.1 Run the same-schema concurrency fixture repeatedly with populated graph records and ingestion receipts; verify identities/payloads survive repeated provisioning, required native trigger functions and foreign-key cascades work without reverse-deleting edge endpoints, and graph projection replay/atomicity tests still pass.
- [x] #8 3.2 Add regression coverage for connection-only initialization and lazy reads with a DDL-restricted caller; verify neither path provisions schemas, discovers models, or invokes embeddings.
- [x] #9 3.3 Run targeted Graphiti/PostGraph tests and strict OpenSpec validation; record exact results, dependency requirements and untested boundaries beside this change without claiming the operational serialization workaround is the library fix.
<!-- AC:END -->
