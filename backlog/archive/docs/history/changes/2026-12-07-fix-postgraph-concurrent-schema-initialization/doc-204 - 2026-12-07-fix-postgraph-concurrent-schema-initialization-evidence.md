---
id: doc-204
title: 2026-12-07-fix-postgraph-concurrent-schema-initialization - evidence
type: other
created_date: '2026-12-11T22:45:32Z'
updated_date: '2026-12-11T22:58:56Z'
---
> Imported supporting material for [TASK-17](../../../../tasks/task-17%20-%202026-12-07-fix-postgraph-concurrent-schema-initialization.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Joint Graphiti and PostGraph implementation

## Scope and authorization

On December 6, 2026, the user requested: "Do post graph and new graphiti work in
one." This implements this schema-provisioning change together with
`add-graphiti-projection-lifecycle-and-budget-contracts`. No customer database,
paid model, live tunnel, running demo, or unrelated OpenSpec change was modified.
The pre-existing untracked Graphiti plan is preserved and updated in place.

## Owners and native APIs

- Installed dependencies: `post-graph==1.16.0`, `graphiti-core==0.32.1`,
  `openai==3.60.0`, `httpx==0.28.1`, and `embedded-postgres==18.6.3`.
  The reported incident used a different PostGraph version, 1.18.1; the
  historical process interleaving is not independently proven.
- The controlled reproduction pauses native `create_edge_table` calls around
  cascade function creation/drop and trigger creation. It deterministically
  raises `asyncpg.UndefinedFunctionError` without sleeps or customer data.
- `PostGraphDriver.build_indices_and_constraints`, graph-maintenance operations,
  and raw-connection provisioning converge on one protected boundary. It
  resolves `current_database()` and `current_schema()` on the pinned connection,
  then calls native `advisory_xact_lock`. Native table/index/trigger creation
  and new control-table DDL run within the same asyncpg transaction.
- The existing driver transaction composition was extracted for reuse. Testing
  PostGraph 1.16's native `transaction()` on an exceptional body produced a pool
  reset and delayed rollback on an already-released connection; that generator
  is not substituted for the driver's existing asyncpg boundary. No installed
  wheel, synchronized source, or native trigger implementation is patched.
- `create_edge_table(cascade_delete_from=False, cascade_delete_to=False)` corrects
  reverse-cascade semantics that would otherwise delete shared endpoints when
  removing an edge. Native vertex foreign-key cascades remain enabled. The
  preservation acceptance task now names these actual native behaviors rather
  than requiring the unsafe reverse-cascade function to remain installed.
- Graphiti remains the owner of prompting, parsing, retry bounds, embedding
  slicing, concurrency, and ranking. Accounting scopes surround native methods;
  HTTPX's public transport extension captures individual attempts and usage
  within those scopes. A native inner HTTPX client retains proxy/TLS/pooling
  configuration. No Graphiti provider algorithm or SDK retry loop is copied.

## Contract ownership

`projection_store.py` owns record validation policy, shared receipt metadata,
lifecycle discriminators/policies, control persistence, redacted receipts, and
erasure tombstones. `projection.py` composes those models with existing core
`EntityNode` / `EntityEdge`, source-event metadata, and shared object coverage.
The original episode-backed `KnownGraphReceipt` wire fields are preserved.
Lifecycle intent digests include policies, complete desired models or exact
IDs, scope, realm, source time, and provenance.

The request accountant, permits, usage, outcomes, and tracker are Python
in-process dataclasses/protocols. No Zod configuration, Node callback surface,
PythonMonkey binding, environment option, or dependency declaration was added.
Provider completion and native application failure remain distinct; unavailable
usage remains unknown. Every admitted attempt is settled once, even when a
sibling fails. Settlement failures do not repeat spend and shutdown still closes
resources after accounting drainage.

## Coverage

The focused suite exercises:

- Independent-process same-schema serialization and separate-schema progress,
  including populated graph objects and episode-backed ingestion receipts.
- Lock/DDL connection identity on all three provisioning entrypoints, native
  trigger catalog dependencies, repeated provisioning, endpoint preservation
  after edge deletion, and incident-edge deletion after vertex removal.
- Cancellation while waiting and holding a lock, statement timeout, connection
  loss, failure rollback, subsequent recovery, and a DDL-restricted lazy reader.
- Shared membership, unmanaged legacy adoption, exact removal, all installed
  relation families, fail-closed dependencies, transactional rollback, and
  same-realm lifecycle/upsert ordering across processes with different-realm
  progress.
- Both erasure history policies, audit/data cleanup, other-realm isolation,
  redacted replay, and committed-but-unacknowledged lifecycle/erasure recovery.
- Native structured-response and rate-limit retries, partial/absent usage,
  fail-closed admission, non-retryable settlement failure, batched embedding,
  out-of-order reranking, queued cancellation, quiescence, and HTTP shutdown.
- Package-root imports and executable README lifecycle/observer examples.

## Validation

Final focused run: **123 passed in 12.93 seconds**, with six existing upstream
Pydantic deprecation warnings:

```bash
cd packages/py/graphiti
uv run --no-sync pytest \
  tests/test_projection.py \
  tests/test_graphiti.py \
  tests/test_projection_lifecycle.py \
  tests/test_accounting.py \
  tests/test_postgraph_provisioning.py -q
```

The focused source/test Ruff lint and formatting checks passed. Both changes
passed strict OpenSpec validation. Pydantic boundary and native-client tests
exercise the Python contracts; no standalone Python static type-checker is
configured or installed in this workspace, and no new type-checking toolchain
was added for this change.

Generated-source and documentation checks passed:

```bash
bun run graphiti:python-sync:check
bun run python-node-bindings:check
bun run docs:link-check
```

The documentation link check validated 223 generated Markdown pages without
building HTML. No repository-wide test/build lane was run. Existing upstream
Pydantic deprecation warnings are outside this change.

## Untested operational boundaries

No live provider billing, remote cancellation guarantee, Lakebase transaction
pooler, physical server crash, or authorized consumer canary was exercised.
Accounting is process-local; a durable consumer ledger must reconcile crashes
and callback failures. Advisory coordination protects cooperating provisioners
and projection writers only. Erasure requires producer quiescence: `purge`
removes old deduplication history and does not revoke write credentials.

No release, deployment, archive, commit, or push is part of this implementation
record. Consumer rollout requires the normal separately authorized lockstep
release and unchanged-snapshot canary.
