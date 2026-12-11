---
id: doc-198
title: 2026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts - proposal
type: other
created_date: '2026-12-11T22:45:27Z'
updated_date: '2026-12-11T22:58:55Z'
---
> Imported supporting material for [TASK-16](../../../../tasks/task-16%20-%202026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

`KnownGraphProjection` can atomically upsert canonical objects but cannot authoritatively replace a projected set, remove stale objects, or erase a realm without consumers dropping to raw PostGraph deletes that bypass projection locks and receipts. Separately, `GraphitiRuntime` can issue extraction, embedding, and reranking requests without a caller-owned admission and usage-settlement boundary, so a consumer cannot reliably enforce a paid-request budget or reconcile work after cancellation and uncertain responses.

## What Changes

- Add transactional, realm-scoped projection lifecycle operations for authoritative set replacement, explicit object removal, and policy-driven realm erasure.
- Make lifecycle mutations validate ownership and edge dependencies, serialize with projection writes, and return deterministic durable receipts that support replay and ambiguous-timeout recovery.
- Define how mutation receipts, projection membership, and non-sensitive erasure tombstones are retained or purged so successful erasure does not silently recreate deleted graph content.
- Add a Python in-process request-accounting contract that admits every Graphiti LLM, embedding, and model-backed reranking request attempt before transport execution and settles its observed outcome exactly once.
- Preserve unknown or unavailable provider usage as unknown rather than coercing it to zero, and define cancellation behavior for admitted, in-flight, completed, and residual work.
- Keep existing model-free known-graph upserts and exact/full-text reads free of model admission requirements.
- Keep Node and shared Graphiti configuration unchanged in this enhancement: generated Node bindings continue to own authentication and model routing, while lifecycle behavior and behavioral accounting callbacks remain Python-owned.

## Capabilities

### New Capabilities

- `known-graph-projection-lifecycle`: Transactional authoritative replacement, removal, erasure, dependency safety, receipts, and reconciliation for one explicit graph realm.
- `graphiti-model-request-accounting`: Caller-controlled admission and outcome settlement for every Python Graphiti model request attempt, including retries, concurrency, unknown usage, and cancellation.

### Modified Capabilities

None. The current capability inventory contains no known-graph lifecycle or Graphiti model-request accounting specification.

## Impact

The primary implementation owner is the Python `dbx-tools-graphiti` package: `KnownGraphProjection`, its PostGraph transaction/receipt persistence, `GraphitiRuntime`, and the Python Graphiti LLM/embedder/reranker adapters. The public Python API gains lifecycle receipt models and an in-process accounting protocol; existing method behavior remains compatible.

No Node graph lifecycle implementation, mirrored TypeScript callback interface, HTTP administration route, application-specific budget ledger, or serialized limit option is included. `@dbx-tools/shared-graphiti` and generated PythonMonkey bindings change only if implementation discovery proves that new static wire configuration is required; behavioral callbacks, permits, cancellation handles, and usage observations MUST NOT cross that serialization boundary.

The user authorized implementation together with
`fix-postgraph-concurrent-schema-initialization`. Both changes are delivered
through the same Python provisioning and projection owners. Publication and
consumer rollout remain separate from local implementation and validation.
