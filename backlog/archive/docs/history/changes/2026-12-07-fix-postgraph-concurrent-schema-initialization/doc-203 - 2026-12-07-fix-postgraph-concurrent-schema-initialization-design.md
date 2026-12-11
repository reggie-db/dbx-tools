---
id: doc-203
title: 2026-12-07-fix-postgraph-concurrent-schema-initialization - design
type: other
created_date: '2026-12-11T22:45:31Z'
updated_date: '2026-12-11T22:58:56Z'
---
> Imported supporting material for [TASK-17](../../../../tasks/task-17%20-%202026-12-07-fix-postgraph-concurrent-schema-initialization.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See proposal.md for motivation. Evidence was inspected on December 6, 2026.
The user authorized combined implementation with the Graphiti lifecycle and accounting change.

- Installed versions in Lakespan: `dbx-tools-graphiti==0.11.26`, `post-graph==1.18.1`, `graphiti-core==0.32.1`.
- Lakespan's existing `.logs/knowledge-gateway-prod-20261206.out` records an `asyncpg.exceptions.UndefinedFunctionError` at logged timestamp `2026-12-06 10:07:20` (no explicit timezone on that log line): `function cascade_delete_func_episodic_edges() does not exist`. The traceback follows `PostGraphDriver.build_indices_and_constraints()` to graph maintenance, then `post_graph/client_asyncpg.py:1917` while creating the cascade trigger. The DEV and PROD workers were launched against the same `lakespan_knowledge` destination schema; this operational chronology was supplied by the coordinating agent and has not been independently reconstructed from process history.
- Installed `post_graph/client_asyncpg.py:1888-1922` drops the trigger, drops the cascade function, creates the function, then creates the trigger through separate awaited `_execute_ddl` calls. This exposes an interleaving consistent with the observed error. A controlled race reproduction has not yet been performed; the causal diagnosis remains an inference, not a proven independent reproduction.
- Current dbx-tools source `packages/py/graphiti/src/dbx_tools/graphiti/postgraph/driver.py:298` obtains a client and delegates provisioning without schema-scoped cross-process coordination. `postgraph/operations/graph_ops.py:75` creates all vertex and edge tables, suppressing `TableExistsError`; edge creation requests cascade deletion. Suppression does not make the dependent DDL atomic.
- The public Graphiti README explicitly separates connection-only `initialize()` from authorized `build_indices_and_constraints()`. Its existing per-realm projection-write lock protects graph writes and receipts, not schema provisioning shared by many realms.

## Goals / Non-Goals

**Goals:**

- Protect every cooperating public provisioning path for one physical database/effective schema, including separate processes and driver instances.
- Preserve database connection affinity, cancellation, idempotence, and existing graph/receipt data.
- Keep the fix at the Graphiti/PostGraph owner; pursue an upstream post-graph change if the required trigger lifecycle cannot be composed through supported APIs.

**Non-Goals:**

- No implicit provisioning in connection-only initialization.
- No application lock wrappers, monkeypatches, copied trigger implementation, arbitrary sleep/retry loops, or patched installed wheels.
- No schema recreation, graph refresh, model calls, credential changes, or event-bus diagnosis.
- No claim that application-level serialized retries constitute a shipped owner fix.

## Decisions

### Database-scoped coordination rather than an in-process mutex

Use PostgreSQL advisory coordination keyed by a stable provisioning operation identity and resolved database/effective schema. Exclude graph realms and caller profile names because they can differ while addressing the same physical objects. Resolve quoted/schema-qualified targets through the owning connection rather than hashing unnormalized search-path text. A local async mutex cannot coordinate independent workers; a per-realm projection lock protects the wrong boundary.

### One connection and one protected mutation sequence

Acquire coordination and execute the protected provisioning sequence on the same pinned physical connection. Prefer a transaction-scoped advisory lock with transactional DDL so cancellation or connection loss releases coordination and rolls back incomplete changes. Review the full actual DDL sequence before selecting that transaction boundary; do not place transaction-incompatible statements inside it. If post-graph cannot expose safe connection-bound provisioning, extend that owner instead of relying on a lock acquired through one pooled connection while DDL runs on another. Preserve public async methods and explicit provisioning semantics.

### Avoid destructive function replacement windows

Review whether post-graph's unconditional cascade-function drop is necessary. Prefer an upstream idempotent/transactional trigger lifecycle through the supported owner. Schema coordination is still required across the complete table/index provisioning sequence; removing only the reported function drop is not evidence that other catalog races are safe. Do not recover by dropping populated schemas or deleting ingestion receipts.

### Deterministic concurrency acceptance

Tests must synchronize explicit provisioner phases with barriers or controlled hooks rather than depend on sleeps or elapsed-time success. Exercise independent processes/connections and a forced function/trigger interleaving. Verify resulting function-to-trigger dependencies using the database catalog and exercise a cascade operation in a disposable graph. Verify cancellation both while waiting and while holding coordination. Existing realm projection atomicity/isolation tests remain separate regression requirements.

### Preserve honest operational status

Surface lock/provisioning failure as failure, never graph readiness. Redacted logs may identify the operation and effective schema, but never credentials. Retrying the same frozen collection after provisioning is repaired must continue to reconcile owner receipts instead of resending unchanged paid work. Consumer-side serialized startup is an interim operational workaround only.

## Risks / Trade-offs

- [Long schema-wide coordination blocks another provisioner] → Keep model discovery and graph ingestion outside the critical section; support normal task cancellation and database timeout propagation.
- [Pool acquisition loses lock affinity] → Test actual connection identity for lock and every protected mutation; transaction-mode pooling must not leave a session lock stranded.
- [External non-cooperating DDL bypasses advisory coordination] → Document the cooperating-writer boundary and required deployment/provisioning ownership; do not advertise universal protection from arbitrary database administrators.
- [Existing partially configured triggers survive a failed earlier run] → Reconcile in a disposable reproduction first and verify repeated provisioning restores required objects without deleting graph records.
- [Fix diverges from post-graph] → Use supported public composition or an upstream release; do not vendor the DDL lifecycle into dbx-tools.

## Migration Plan

1. Reproduce the observed failure using a disposable database/schema and record exact versions and the synchronized interleaving.
2. Implement and test the owner-level coordination and trigger lifecycle, including any required upstream post-graph release.
3. Verify connection-only initialization remains DDL/model free and existing single-worker provisioning/write/receipt behavior is unchanged.
4. Release through the repository's normal lockstep workflow. Upgrade consumers through published packages, then run same-schema concurrent canaries over existing frozen collections with explicit authorization.
5. If a rollout fails, stop new provisioners and return operationally to serialized explicit provisioning. Preserve graph data, immutable snapshots, pending ingestion work, and receipt history; do not roll back by recreating the graph schema.

## Implementation decisions

- The disposable fixture reproduces `UndefinedFunctionError` on installed
  `post-graph==1.16.0` by pausing one native provisioner between function creation
  and trigger creation while another drops the function. This confirms the
  mechanism, not the precise historical Lakespan process interleaving.
- The common maintenance boundary uses native `AsyncPostGraph` connection
  binding, `advisory_xact_lock`, and table-creation APIs inside one asyncpg
  transaction. It shares the driver's existing pinned transaction owner rather
  than introducing a second pool or session lock. The installed native
  `transaction()` generator was tested and releases a pooled connection before
  exceptional-body rollback; it is not used for this boundary. No native DDL
  lifecycle was copied or patched.
- Native `cascade_delete_from/to=True` means deleting an edge deletes endpoint
  vertices. That conflicts with shared projection ownership. Explicit
  reprovisioning now configures both flags false atomically, removing those
  reverse-cascade triggers through the native API. Native foreign keys still
  remove incident edges when a vertex is deleted. Tests exercise both directions
  and verify the required remaining trigger/function catalog dependencies.
- Lifecycle control tables are provisioned under this same lock and transaction;
  connection-only initialization remains unchanged. See `evidence.md` for the
  joint implementation and validation record.
