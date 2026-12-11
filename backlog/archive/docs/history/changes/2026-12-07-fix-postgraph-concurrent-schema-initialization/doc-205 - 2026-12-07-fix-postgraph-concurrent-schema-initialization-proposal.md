---
id: doc-205
title: 2026-12-07-fix-postgraph-concurrent-schema-initialization - proposal
type: other
created_date: '2026-12-11T22:45:32Z'
updated_date: '2026-12-11T22:58:57Z'
---
> Imported supporting material for [TASK-17](../../../../tasks/task-17%20-%202026-12-07-fix-postgraph-concurrent-schema-initialization.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

While two authorized Lakespan collection workers were provisioning the same Graphiti/PostGraph schema concurrently on December 6, 2026, one failed because a cascade-trigger function was missing. The installed owner performs trigger/function replacement as separate statements, allowing an interleaving consistent with the failure; provisioning must coordinate across processes instead of requiring application-specific startup locks.

## What Changes

- Serialize cooperating PostGraph schema provisioners at the database-and-schema boundary through the owning Graphiti/PostGraph integration.
- Keep coordination and dependent DDL on the same physical database connection, with cancellation-safe release and transactional rollback where supported.
- Make repeated provisioning preserve existing graph objects, receipts, and working cascade triggers.
- Add deterministic same-schema concurrency, separate-schema, failure, and cancellation tests.
- Document explicit provisioning separately from connection-only initialization, including the limitation that external non-cooperating DDL is outside the lock contract.

## Capabilities

### New Capabilities

- `postgraph-schema-provisioning`: Idempotent, cross-process-safe provisioning of one Graphiti/PostGraph database schema.

### Modified Capabilities

None. The current capability inventory does not contain a Graphiti/PostGraph provisioning specification.

## Impact

The Python `dbx-tools-graphiti` driver and graph-maintenance operations own the public provisioning boundary. An upstream `post-graph` change may be needed for atomic trigger/function creation, rather than copying or patching its implementation in dbx-tools or consumers. Existing async initialization and provisioning APIs remain separate. No model calls, credential changes, graph-schema recreation, source-workspace changes, or application-specific concurrency wrappers are included.

The user authorized implementation together with the Graphiti lifecycle and
request-accounting change. A disposable-database fixture now reproduces the
native dependent-DDL race; `evidence.md` records the versions, limits, and
validation. This does not independently reconstruct the historical incident.
