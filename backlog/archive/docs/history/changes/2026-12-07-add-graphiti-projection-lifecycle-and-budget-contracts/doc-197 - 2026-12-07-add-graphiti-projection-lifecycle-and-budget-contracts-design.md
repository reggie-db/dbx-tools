---
id: doc-197
title: 2026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts - design
type: other
created_date: '2026-12-11T22:45:26Z'
updated_date: '2026-12-11T22:58:54Z'
---
> Imported supporting material for [TASK-16](../../../../tasks/task-16%20-%202026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See proposal.md for motivation and the two delta specs for required behavior.

- `packages/py/graphiti` owns `KnownGraphProjection`, `GraphitiRuntime`, PostGraph transactions, Graphiti model clients, and the generated PythonMonkey bindings used for authentication and model routing.
- `KnownGraphProjection.upsert()` serializes cooperating writers with a transaction-scoped realm advisory lock and stores its receipt as a realm-local episode. Its public surface has no replacement, removal, membership, erasure, or lifecycle receipt APIs.
- PostGraph exposes lower-level node and edge delete operations, but direct use cannot safely infer projection ownership and does not acquire the projection lock or create replayable receipts.
- `GraphitiRuntime` resolves auth and model routes through generated Node bindings, then creates Python `AsyncOpenAI`, Graphiti LLM, embedder, and reranker clients. The actual extraction, embedding, and reranking requests execute in Python.
- Graphiti's generic LLM client currently discards chat usage, its embedder returns vectors without exposing response usage, and its reranker fans out one chat request per passage. Graphiti and the OpenAI SDK can both retry, so accounting only the outer Graphiti method would undercount actual provider attempts.
- Shared `GraphitiOptionsSchema` is serialized static configuration. A request accountant is a behavioral, stateful, cancellation-aware in-process contract and does not belong in that schema or its generated bindings.

## Goals / Non-Goals

**Goals:**

- Add owner-safe lifecycle mutations without making consumers compose raw PostGraph deletes.
- Preserve realm isolation, shared-object ownership, dependency integrity, transactionality, idempotency, and ambiguous-timeout recovery.
- Give callers an exact boundary around each actual model transport attempt and enough outcome information to maintain their own budget or ledger.
- Keep model-free projection operations independent from model routing and accounting.

**Non-Goals:**

- No generic graph administration API, untrusted realm selector, HTTP deletion route, remote job queue, or application-specific retention policy.
- No automatic deletion of legacy objects merely because they predate projection membership tracking.
- No built-in dollar pricing, token quota store, MLflow database, or consumer budget implementation.
- No mirrored TypeScript callback protocol or Node implementation of graph lifecycle behavior.
- No generated-source patching or direct edits to synchronized upstream Graphiti files.

## Decisions

### Python owns both new public contracts

Implement lifecycle APIs and request-accounting protocols in `dbx-tools-graphiti`. Lifecycle mutations already depend on Python PostGraph transactions and Graphiti core models. Model requests are created by Python LLM/embedder/reranker clients after Node-generated bindings resolve auth and routes.

The runtime accepts an optional keyword-only Python accountant object. Keep its intent, permit, outcome, usage, and quiescence types as Python dataclasses and protocols because they contain callables, exceptions, cancellation state, and runtime handles. Do not add them to `GraphitiOptionsSchema`, Zod, PythonMonkey bindings, environment variables, or Node packages. Existing Node launchers keep sending the current static options unchanged.

Alternative rejected: define matching Node and Python callback interfaces. That would create two owners for one behavioral contract and require serializing process-local state that cannot retain callback or cancellation semantics.

### Persist projection ownership and lifecycle receipts outside graph episodes

Add driver-owned projection-control tables in the configured PostGraph schema for:

- projection scope membership keyed by realm, projection scope, object kind, and object UUID;
- lifecycle receipts keyed by realm and idempotency key, including operation kind, normalized digest, outcome metadata, counts, timestamps, and caller provenance;
- minimal erasure tombstones keyed independently from the erased realm-local graph rows.

These records participate in the same database transaction as graph mutation. Do not encode multi-scope membership only in graph object attributes: attributes are caller payload, can be overwritten by later upserts, and cannot safely model shared ownership. Do not store erasure recovery only as a realm episode because successful realm erasure must delete that episode.

Existing known-graph upsert receipts remain compatible realm-local episodes. A later consolidation may move all receipt kinds to one control store, but this change does not rewrite or migrate existing receipts.

Control-table provisioning remains explicit schema DDL. It must use the owning PostGraph provisioning boundary and, when implemented, compose with `fix-postgraph-concurrent-schema-initialization` rather than creating another provisioning lock.

### Replacement uses many-to-many membership and conservative legacy adoption

A projection scope identifies one caller-owned authoritative set inside a realm. Replacement validates the complete desired set, upserts desired objects, replaces that scope's membership rows, then considers omitted managed objects for deletion.

Physical deletion occurs only when an object has no remaining projection memberships. A pre-existing object with no lifecycle membership is legacy/unmanaged and is not deleted by omission. Including it in a replacement adopts it into that scope for future lifecycle decisions. Explicit exact removal may delete an unmanaged object only through a distinct opt-in path and only after dependency validation.

Alternative rejected: treat every object in a realm as owned by the latest replacement. Realms can contain multiple producers, shared canonical nodes, model-derived records, and existing upsert-only data; realm-wide inference would make an ordinary replacement destructive.

### Dependency planning precedes mutation

Build a deletion plan inside the realm transaction before issuing deletes. Remove entity edges before nodes. For a node target, enumerate dependent entity and Graphiti relationship records through owner queries. Delete only dependencies explicitly authorized by the requested scope/policy; otherwise fail before mutation. Realm erasure uses the complete PostGraph dependency order across entity, episode, community, saga, and relationship records.

Use the existing transaction-scoped advisory key for the realm so lifecycle operations and known-graph upserts serialize across processes. Do not share a driver transaction with spawned tasks. Different realms retain independent locks.

Alternative rejected: rely on database cascade behavior alone. Cascades cannot decide projection ownership, protect shared memberships, or distinguish caller-authorized model-derived dependencies.

### Normalize lifecycle intent before computing the receipt digest

Each lifecycle operation has a versioned kind and normalized intent containing realm, projection scope when applicable, sorted IDs or complete desired models, dependency/erasure policy, stable source time, and validated provenance. The receipt digest covers the entire normalized intent. Replay returns the original receipt before rewriting graph state; a changed digest under the same key raises a public conflict.

Persist mutation, membership changes, and receipt in one transaction. After uncertain completion, callers recover by idempotency key or retry identical intent. For realm erasure, commit a minimal tombstone outside realm-local rows. The history policy is explicit:

- `purge`: remove prior control receipts and memberships for the realm, retaining only the current non-sensitive tombstone;
- `retain-digests`: retain redacted operation metadata and digests, but remove exact object lists, caller payloads, evidence, embeddings, and free-form provenance.

Do not offer full-payload receipt retention during erasure because it would undermine the erasure contract.

### Instrument semantic Python adapters and eliminate hidden transport retries

Create dbx-tools-owned subclasses/adapters for the Graphiti LLM, embedder, and model-backed reranker clients. Each adapter constructs a request intent, obtains a permit, performs one provider request attempt, extracts any response usage, and settles the permit exactly once in `finally`-style control flow.

Configure the shared `AsyncOpenAI` client with SDK automatic retries disabled so an adapter call corresponds to one provider attempt. Preserve required retry behavior explicitly at the Graphiti/dbx-tools layer, where every retry receives a new permit and settlement. This covers Graphiti's structured-response retries, batch embedding calls, and the reranker's per-passage fan-out without an unobservable retry beneath the accounting layer.

Alternative rejected: instrument only `httpx.AsyncClient`. Transport hooks can see HTTP requests but lack semantic request kind, prompt name, batch size, and application parsing outcome. Alternative rejected: instrument only outer Graphiti operations, which would merge retries and concurrent fan-out into one inaccurate budget event.

### Separate provider completion from application outcome

Settlement records both transport/provider status and the Graphiti/application outcome. A provider response followed by JSON or model validation failure is still a completed paid request with provider usage when available. Transport failure without response metadata has unknown usage. Every numeric usage field is optional; missing values remain `None` and estimated input size uses separate fields.

Admission intent contains metadata needed for policy decisions but excludes prompt bodies, source documents, embedding inputs, bearer tokens, and database credentials. Correlation includes a runtime operation ID, semantic request kind, attempt number, selected model/route, prompt name or group when already available, maximum output tokens, and embedding/reranker item counts.

### Cancellation has a tracked quiescence boundary

The accounting adapters register each admitted attempt in a runtime tracker before transport execution and remove it only after settlement completes. Once parent cancellation is observed, adapters stop admitting new fan-out work. In-flight attempts are cancelled where supported and settle as cancelled or indeterminate based on whether a provider response was observed.

Expose an awaitable runtime quiescence method and make runtime shutdown drain or cancel tracked attempts before closing the shared HTTP client. It must not report idle while tracked provider work or settlement is still running. This is process-local drainage, not durable remote cancellation.

Settlement callback failure is surfaced as a distinct accounting failure after the provider attempt and is not fed into model-request retry logic. Admission failure remains fail-closed before transport.

## Risks / Trade-offs

- [Projection-control tables add schema state] → Provision them through the existing owner and explicit DDL path; keep connection-only initialization unchanged and add migration/idempotency tests.
- [Legacy objects have no membership] → Adopt them only when explicitly included and never delete them by omission; require an explicit exact-removal policy for unmanaged objects.
- [Shared UUIDs can carry conflicting payloads across scopes] → Retain existing last-authorized-upsert semantics, record membership separately, and document that membership does not merge object payloads.
- [Dependency enumeration misses an upstream Graphiti relation type] → Centralize the owner query/delete plan, test every PostGraph table/edge family in the installed version, and fail closed on unknown dependencies.
- [Disabling SDK retries changes transient-failure behavior] → Recreate intentional retries in the accounted adapter with the existing bounds and errors, then test exact attempt counts.
- [Settlement failure occurs after spend] → Surface it without an automatic model retry and give callers the permit identity needed to reconcile their ledger.
- [Cancellation cannot prove provider-side abort] → Record indeterminate completion and unknown usage, then wait for local quiescence rather than claiming zero spend.
- [Retained digests can still be identifying] → Make purge the conservative policy and document the exact metadata retained by `retain-digests`.

## Migration Plan

1. Add idempotent projection-control table provisioning through the Python Graphiti/PostGraph owner, coordinated with the existing schema-provisioning change if both are applied.
2. Add lifecycle models and methods as additive Python APIs; preserve current upsert methods, receipt episodes, and model-free behavior.
3. Add optional Python accountant injection and accounted model adapters; runtimes without an accountant retain current public behavior.
4. Release through the repository's lockstep workflow. Consumers first adopt accounting in a non-enforcing observer mode, compare request/usage reconciliation, then enable admission limits.
5. Consumers adopt projection scopes by replacing the current desired set once to establish membership, then use replacement/removal for later reconciliation. No omission-based deletion occurs before adoption.
6. Roll back by stopping use of the additive APIs and accountant. Leave control tables intact for receipt recovery; do not drop them or restore erased graph content automatically.

## Implementation decisions

- The user authorized implementation together with
  `fix-postgraph-concurrent-schema-initialization`. Its maintenance transaction
  also provisions membership, receipt, and tombstone tables. Native PostGraph
  vertex/edge deletion remains the graph mutation owner; native realm cleanup
  runs after dependency-ordered deletion to remove audit and append-only copies.
- Pydantic owns persisted intent/receipt/membership shapes. Shared record policy,
  receipt metadata, coverage, lifecycle discriminators, and event provenance are
  composed rather than mirrored. Accountant callbacks and tracking are Python
  dataclasses/protocols only; Node options and generated bindings are unchanged.
- Native Graphiti client methods remain responsible for retries, prompts,
  structured parsing, vectors, and ranking. Thin accounting scopes surround
  native methods. HTTPX's public transport extension observes each actual
  attempt within those semantic scopes and defers settlement until native
  parsing returns. This combines semantic context with transport observation;
  transport-only accounting remains insufficient. An inner native HTTPX client
  preserves environment-proxy and TLS ownership. No provider implementation or
  retry algorithm was copied.
- Native reranker work is shielded while cancelled operations drain its queue.
  Active transports are cancelled and queued requests fail closed before
  admission. This avoids abandoning coroutine objects inside native
  semaphore-based fan-out. Settlement and quiescence include this local cleanup.
- `purge` intentionally destroys prior deduplication history. Producers and stale
  retries must stop before erasure; credentials are not revoked by graph erasure.
  `retain-digests` can acknowledge an old lifecycle replay without restoring
  erased content. Current erasure recovery always returns the external minimal
  tombstone. New authorized writes may populate a realm again.
- The joint validation record lives beside the schema-provisioning change in
  `backlog/archive/docs/fix-postgraph-concurrent-schema-initialization/evidence.md`.
