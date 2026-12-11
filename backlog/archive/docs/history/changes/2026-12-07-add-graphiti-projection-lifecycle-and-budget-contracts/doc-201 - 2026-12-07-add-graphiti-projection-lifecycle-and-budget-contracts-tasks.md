---
id: doc-201
title: 2026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts - tasks
type: other
created_date: '2026-12-11T22:45:29Z'
updated_date: '2026-12-11T22:58:56Z'
---
> Imported supporting material for [TASK-16](../../../../tasks/task-16%20-%202026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Projection control persistence

- [x] 1.1 Add Python-owned projection membership, lifecycle receipt, and erasure tombstone persistence through the PostGraph schema-provisioning owner; verify repeated provisioning is idempotent, connection-only initialization performs no DDL, and the new tables do not require Node or generated-binding changes.
- [x] 1.2 Implement realm/scope/object membership operations inside caller-owned transactions and verify tests cover shared objects, legacy unmanaged objects, adoption, membership replacement, and rollback without mutating graph payload attributes.
- [x] 1.3 Add versioned Python lifecycle intent and receipt models with deterministic normalization and digesting; verify ordering-independent replay, changed-intent conflicts, timezone/JSON validation, and ambiguous-acknowledgement recovery in focused receipt tests.

## 2. Known-graph lifecycle APIs

- [x] 2.1 Add authoritative replacement on `KnownGraphProjection` using the existing realm transaction lock; verify focused database tests cover exact scope membership, desired-object upserts, omission of exclusively owned objects, retention of shared/unmanaged objects, and complete rollback on validation or persistence failure.
- [x] 2.2 Add exact removal with a precomputed dependency plan and edge-before-node execution; verify tests cover authorized dependent deletion, surviving out-of-scope dependencies, model-derived relations, nonexistent IDs, empty requests, and no dangling endpoints across every installed PostGraph relation family.
- [x] 2.3 Add realm erasure with explicit `purge` and `retain-digests` history policies plus an external minimal tombstone; verify disposable-database tests remove every realm-local graph/receipt family, redact retained history, preserve other realms, and recover success after a lost response.
- [x] 2.4 Export and document the additive lifecycle API, ownership/adoption rules, idempotency contract, erasure retention limits, direct-driver usage, and model-free guarantee in the Graphiti package README; verify examples run against the public imports and contain no consumer-composed raw delete path.

## 3. Python model-request accounting

- [x] 3.1 Define Python dataclasses/protocols for request intent, permit, usage, outcome, accountant, and quiescence tracking, then inject the optional accountant through `GraphitiRuntime`; verify API tests accept a Python observer without adding fields to `GraphitiOptionsSchema`, PythonMonkey bindings, environment serialization, or Node packages.
- [x] 3.2 Add an accounted Graphiti LLM adapter and disable hidden OpenAI SDK retries; verify every structured-response/provider retry is separately admitted and settled, provider success plus parse failure retains observed usage, admission failure sends no request, and settlement failure does not repeat spend.
- [x] 3.3 Add accounted embedding and model-backed reranker adapters; verify one batch embedding request reports item count without input content, missing usage remains unknown, reranker fan-out receives one permit per passage request, and concurrent out-of-order settlements keep correct identities.
- [x] 3.4 Add cancellation-aware attempt tracking and an awaitable idle boundary used by runtime shutdown; verify deterministic tests stop new admissions after cancellation, settle started work as cancelled or indeterminate from observed state, wait for residual local work, and close the HTTP client only after accounting quiescence.
- [x] 3.5 Document accountant injection, privacy-safe intent fields, retry/attempt semantics, unknown usage, callback-failure behavior, and the distinction between this library contract and a consumer-owned budget ledger; verify the documented observer example runs without MLflow or a Node callback facade.

## 4. Cross-capability integration and validation

- [x] 4.1 Add cross-process lifecycle/upsert concurrency tests using explicit barriers rather than sleeps; verify same-realm operations serialize, different realms remain independent, cancellation releases the realm lock, and graph/membership/receipt state is transactionally consistent after failure.
- [x] 4.2 Run `cd packages/py/graphiti && uv run --no-sync pytest tests/test_projection.py tests/test_graphiti.py` plus the new focused lifecycle/accounting test modules, then run `bun run graphiti:python-sync:check`, `bun run python-node-bindings:check`, and strict OpenSpec validation; record exact results and any intentionally untested external-provider behavior without running the repository-wide suite unless a focused failure requires it.

## Workflow follow-up

- Combined implementation was authorized by the user: "Do post graph and new graphiti work in one."
- Release through the existing lockstep publication workflow after implementation and focused validation; consumers should observe accounting before enforcing admission and should establish projection membership before omission-based deletion.
- Archive only after both capability specs are satisfied and the public Python ownership boundary remains free of mirrored Node callbacks.
