# dbx-tools-graphiti

Run Graphiti REST, MCP, model routing, and PostgreSQL-backed graph memory from
one Python runtime. Use embedded PostgreSQL for local persistence or connect to
an external PostgreSQL or Lakebase database.

## Start the server

```bash
uv add 'dbx-tools-graphiti[dev]'
GRAPHITI_LISTEN=tcp://127.0.0.1:8000 \
uv run python -m dbx_tools.graphiti
```

The application exposes:

- FastAPI documentation at `/docs`.
- OpenAPI at `/openapi.json`.
- Health, search, and ingestion routes, including `/healthcheck` and `/search`.
- Direct tool operations under `/tools/*`.
- Streamable HTTP MCP at `/mcp/`.

The direct HTTP and MCP operations share the same operation definitions.
OpenAPI includes field-level argument descriptions for AppKit tool
registration.

From this repository, start the local runtime with an explicit configured
profile:

```bash
cd packages/py/graphiti
DATABRICKS_CONFIG_PROFILE=<profile> \
uv run --extra dev python -m dbx_tools.graphiti
```

## Print the OpenAPI document

Generate the OpenAPI JSON without starting PostgreSQL or model clients:

```bash
python -m dbx_tools.graphiti docs
```

The command writes the document to standard output and exits.

## Configure Graphiti

The Python server and Node supervisor use the same environment contract:

| Setting                                 | Default                        | Purpose                                                                     |
| --------------------------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| `DATABRICKS_CONFIG_PROFILE`             | Python SDK default credentials | Selects a Databricks CLI profile.                                           |
| `MODEL_TIER`                           | Unset                          | Restricts chat selection to one catalog-owned model tier.                  |
| `TEMPERATURE`                           | `1`                            | Sets the Graphiti LLM sampling temperature from 0 through 2.                |
| `LLM_STRUCTURED_OUTPUT_MODE`            | `json_object`                  | Selects the structured-output mode passed to Graphiti.                      |
| `GRAPHITI_LISTEN`                       | `tcp://127.0.0.1:7272`         | Sets the HTTP listener.                                                     |
| `GRAPHITI_TOKEN`                        | Unset                          | Requires one bearer token for every Graphiti HTTP endpoint.                 |
| `GRAPHITI_HOME`                         | Platform data directory        | Sets the embedded runtime data directory.                                   |
| `DATABASE_URL` or `LAKEBASE_ENDPOINT`   | Unset                          | Selects external PostgreSQL or Lakebase. Omit both for embedded PostgreSQL. |
| `GRAPHITI_DATABASE_SCHEMA`              | `dbx_tools_graphiti`           | Selects the PostgreSQL schema for graph tables.                             |
| `DBX_TOOLS_GRAPHITI_STARTUP_TIMEOUT_MS` | `180000`                       | Limits startup time for Node-supervised processes.                          |

PostgreSQL settings such as `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and
`PGSSLMODE` follow the shared dbx-tools Postgres option schema.

## Understand model selection

The process creates one auth client and one model client at startup. It selects
the chat endpoint from `modelTier` when supplied; otherwise it ranks compatible
chat models for speed. It independently selects the highest-ranked embedding
endpoint by the `llm/v1/embeddings` task. REST and MCP reuse the same model
clients. The auth client adds refreshed Databricks headers to each model request.

Graphiti reads embedding dimensions from discovered endpoint metadata before it
initializes PostGraph. Startup fails when the selected endpoint doesn't publish
a positive dimension. There is no model-name or dimension fallback.

## Use Graphiti from Python

Use the importable runtime without starting Uvicorn:

```python
from dbx_tools.graphiti.runtime import GraphitiRuntime

async with GraphitiRuntime.from_options({"profile": "MY-PROFILE", "modelTier": "fast"}) as runtime:
    graphiti = runtime.graphiti
```

In a Databricks notebook or Lakeflow Job, omitted auth options use the Python
SDK's default `WorkspaceClient`. Pass `profile` only when you need to select an
explicit Databricks CLI profile.

Graphiti depends on `dbx-tools-node-runtime`. A normal pip installation works
on Databricks serverless compute without system Node.js or npm:

```python
%pip install dbx-tools-graphiti
```

The shared runtime uses system npm when available. Otherwise, its first binding
load installs a compatible `nodejs-wheel` and PythonMonkey into the active
Python environment.

## Project a known graph without models

Use `KnownGraphProjection` when the source already supplies canonical entities
and relationships. It saves the public core `EntityNode` and `EntityEdge`
models directly through PostGraph. It does not construct Graphiti, discover
models, generate embeddings, extract entities, rerank, start a service, or load
the generated Node bindings. Isolated nodes are included in the write and its
receipt. The constructor performs no I/O.

```python
from datetime import datetime

from dbx_tools.graphiti import KnownGraphProjection
from dbx_tools.graphiti.postgraph import PostGraphDriver
from graphiti_core.edges import EntityEdge
from graphiti_core.nodes import EntityNode


async def project_observation(graph_dsn, graph_connection_options):
    driver = PostGraphDriver(
        dsn=graph_dsn,
        embedding_dim=1024,
        connection_options=graph_connection_options,
    )
    projection = KnownGraphProjection(driver, group_id="tenant/estate/generation-1")
    observed_at = datetime.fromisoformat("2026-12-01T10:00:00+00:00")
    try:
        await projection.initialize()
        receipt = await projection.upsert(
            idempotency_key="manifest-v1/chunk-0",
            reference_time=observed_at,
            nodes=[
                EntityNode(
                    uuid=identity,
                    group_id=projection.group_id,
                    name=name,
                    labels=["Asset"],
                    created_at=observed_at,
                    attributes={
                        "canonical_id": identity,
                        "status": "validated",
                        "origin": "observed",
                        "evidence": ["collection:v1:row-42"],
                    },
                )
                for identity, name in [
                    ("workspace-1:table-1", "sales"),
                    ("workspace-1:table-2", "orders"),
                    ("workspace-1:table-3", "isolated"),
                ]
            ],
            edges=[
                EntityEdge(
                    uuid="lineage:row-7",
                    group_id=projection.group_id,
                    source_node_uuid="workspace-1:table-1",
                    target_node_uuid="workspace-1:table-2",
                    name="READS_FROM",
                    fact="Sales reads orders.",
                    created_at=observed_at,
                    reference_time=observed_at,
                    valid_at=observed_at,
                    attributes={"origin": "observed", "status": "validated"},
                )
            ],
            provenance={"source_version": "v1", "run_id": "collection-7"},
        )
        nodes = await projection.get_nodes(receipt.node_uuids)
        edges = await projection.get_edges(receipt.edge_uuids)
        recovered = await projection.get_receipt("manifest-v1/chunk-0")
        matches = await projection.search_nodes("sales", limit=10)
        return receipt, nodes, edges, recovered, matches
    finally:
        await driver.close()
```

The caller supplies an authenticated external DSN and asyncpg connection
options targeting a dedicated, already provisioned graph schema. The DSN must
be a PostgreSQL connection URL, not a Lakebase resource path. Credential
refresh, role, and `search_path` belong in those connection options; the
projection does not resolve profiles or provide a fallback database. For example,
`connection_options` can contain `server_settings={"search_path": "lakespan_knowledge,public"}`
and an asyncpg `password` callback supplied by the public `dbx_tools.postgres`
client's authenticated connection setup. Database credentials remain separate
from any model profile.

The projection does not create schemas, tables,
extensions, or indices. `await projection.initialize()` or
`await driver.initialize()` only opens the connection pool; repeated calls reuse
it. This step is optional because reads and writes also connect lazily. Neither
initialization path starts an embedded database, provisions tables, loads model
routes, or downloads dependencies.

For a separately authorized
provisioning phase, `await driver.build_indices_and_constraints()` creates the
PostGraph tables and indices in the configured search path; the caller must
have prepared the schema and vector extension first. Set `embedding_dim` on
the driver at provisioning time if a later embedding phase needs a particular
vector dimension. The example explicitly chooses 1024 without constructing a
model route. No embedding endpoint is contacted to determine it. Initialization
does not verify the dimensions of existing tables or migrate existing vectors.

`GraphitiRuntime` currently uses its one `profile` for both database resolution
and model routing. There is no `databaseProfile` option. Use the direct driver
above when database and model credentials differ or when startup must avoid
model discovery and embedded-runtime downloads. A caller that already owns a
Graphiti instance can instead use
`KnownGraphProjection.from_graphiti(graphiti, group_id=authorized_group)`;
this factory uses that instance's PostGraph driver without calling its models.
Closing the projection is not necessary; the caller closes the driver or
Graphiti instance that owns it.

### Public projection contract

```python
KnownGraphProjection(driver: PostGraphDriver, *, group_id: str)
KnownGraphProjection.from_graphiti(graphiti: Graphiti, *, group_id: str)

async def initialize(self) -> None: ...

async def upsert(
    self,
    *,
    idempotency_key: str,
    reference_time: datetime,
    nodes: Sequence[EntityNode] = (),
    edges: Sequence[EntityEdge] = (),
    provenance: dict[str, JsonValue] | None = None,
) -> KnownGraphReceipt: ...

async def get_receipt(self, idempotency_key: str) -> KnownGraphReceipt | None: ...
async def get_nodes(self, uuids: Sequence[str]) -> list[EntityNode]: ...
async def get_edges(self, uuids: Sequence[str]) -> list[EntityEdge]: ...
async def search_nodes(self, query: str, *, limit: int = 10) -> list[EntityNode]: ...
```

`PostGraphDriver.initialize() -> None` is also async and connection-only.
`PostGraphDriver.build_indices_and_constraints(delete_existing: bool = False)`
is the existing public async graph DDL operation; it connects when needed.

- **Identity and scope:** UUID strings are preserved exactly, not generated from
  display names. Include source scope and type in canonical IDs. Every input
  model must carry the projection's explicit, non-empty `group_id`. Reads
  filter that realm in SQL, including receipts; the same UUID in another realm
  cannot satisfy an endpoint check. All edge endpoints must be present in the
  batch or already exist in that realm. Empty manifests are valid. Duplicate
  UUIDs within a node or edge batch are rejected.
- **Metadata:** JSON-compatible attributes, summaries, statuses, evidence IDs,
  confidence, epistemic origin, supporting episode IDs, and core temporal fields
  survive scoped retrieval. Core entity storage adds its `Entity` label. The
  projection does not promote inferred claims to observed facts, invent
  confidence, merge evidence lists, resolve identity, or infer invalidation.
  Put per-object epistemic metadata in `attributes`; `provenance` belongs to the
  import event. Source timestamps must be timezone-aware. `persisted_at` is
  separate from source observation and fact-validity time.
- **Text retrieval:** `search_nodes` delegates to the driver's existing
  `node_fulltext_search` with core `SearchFilters()` and only the projection's
  realm. PostgreSQL plain-text search matches names and summaries, including
  isolated nodes, and returns core `EntityNode` objects with metadata. It does
  not search arbitrary attributes or call models. `limit` must be an integer
  from 1 through 50; invalid limits raise `ValueError`. Blank queries return an
  empty list without I/O. Results follow the existing full-text ranking; ties
  have no guaranteed ordering. The graph full-text columns and indices must
  already exist.
- **Receipts:** `KnownGraphReceipt` contains `episode_uuid`, `group_id`,
  `idempotency_key`, SHA-256 `digest`, `status="persisted"`, sorted `node_uuids`
  and `edge_uuids`, `reference_time`, `persisted_at`, and `provenance`. It is stored
  as a versioned JSON episode in the same realm, with its edge coverage in
  `entity_edges`. Existing edge `episodes` are not rewritten. Receipts share
  episode retention with the realm; deleting one removes its deduplication
  history.
- **Replay and failure:** graph objects and receipt use one connection-bound
  PostgreSQL transaction. Cooperating projection writers serialize per realm
  using PostGraph's transaction-scoped advisory lock, including across
  processes. Identical event input returns the original receipt without
  rewriting objects, even after a later event updates them. Changed input under
  the same key raises the public `KnownGraphConflictError` before writes.
  Input node/edge ordering and dictionary key ordering do not affect the digest.

  Preserve the complete event payload: event `reference_time`, node/edge
  `created_at`, and each edge's `reference_time`, `valid_at`, `invalid_at`, and
  `expired_at`. Reuse their exact timezone-aware datetime values; reconstructing
  core models with fresh default timestamps changes that payload. After a
  connection loss or missing acknowledgement, reopen the driver and call
  `get_receipt(key)` or retry the exact event. Absent receipts are safe to retry;
  failed writes and receipts roll back together. No process-local queue is
  involved, and there is no separate acknowledgement checkpoint to lose.

- **Ordering and coverage:** a new key intentionally upserts current values;
  the caller must enforce source ordering, stale-generation rejection, and
  bounded chunks. A receipt records that event's committed coverage, not a
  current inventory or immunity to later deletes. Omitted nodes/edges are not
  deleted by `upsert`; use `replace` for an authoritative projection scope.
  This is not a distributed transaction with the caller's canonical
  store. Keep projection writers on this API: raw core writers/deleters do not
  acquire its realm lock. Do not share a driver transaction with spawned tasks.
- **Paid enrichment:** this path makes zero model requests. Keep
  `Graphiti.add_episode` / `add_episode_bulk`, embeddings, and reranking in a
  separate stage with the optional request accountant described below. Canonical coverage
  must not depend on extraction recall. Exact-ID reads do not need embeddings;
  semantic/vector retrieval requires that separate embedding stage.

Namespace selection and authorization remain the caller's responsibility.
Do not expose a caller-controlled realm selector to an untrusted planner. This
Python contract does not add HTTP administration routes or a durable remote job
service.

### Provision a shared schema safely

`build_indices_and_constraints()` coordinates cooperating provisioners across
processes by physical database and effective PostgreSQL schema. Graph realms
and model profiles do not split this lock. The driver maintenance API, graph
operations API, and raw-connection maintenance path use the same boundary.
Lock acquisition, native PostGraph table/trigger/index provisioning, and the
projection-control tables run on one pinned connection in one transaction.
Cancellation, database timeouts, and connection loss fail provisioning; a later
authorized attempt can reconcile without deleting graph rows or receipts.
Different effective schemas have separate coordination keys.

Prepare the target schema and pgvector extension first. The provisioner needs
`USAGE` and `CREATE` on the target schema, ownership of existing graph tables
and functions it alters, and permission to use the installed vector extension.
Ordinary projection callers need graph and control-table read/write privileges,
sequence privileges for inserts, and audit-table insert privileges. A reader
needs only connection, schema usage, and table reads. Neither `initialize()`
nor a lazy read performs DDL or model discovery.

Edge deletion does not delete its endpoint vertices. Native foreign keys still
delete incident edges when a vertex is removed. Reprovisioning updates older
edge-trigger configuration through PostGraph's supported options and preserves
existing data. External DDL that bypasses this owner does not participate in
the advisory-lock contract. Use a dedicated graph schema; realm erasure also
uses PostGraph's realm-wide cleanup of its data and audit tables.

### Replace, remove, and erase known projections

Provision once through the driver, then use the same direct, authenticated
driver as the known-graph example. These operations do not construct model
clients or invoke an accountant:

```python
from datetime import datetime

from dbx_tools.graphiti import KnownGraphProjection
from graphiti_core.nodes import EntityNode


async def reconcile_inventory(driver):
    projection = KnownGraphProjection(driver, group_id="tenant/estate/generation-1")
    observed_at = datetime.fromisoformat("2026-12-01T10:00:00+00:00")
    receipt = await projection.replace(
        scope="inventory/current",
        idempotency_key="inventory-v1",
        reference_time=observed_at,
        nodes=[
            EntityNode(
                uuid="asset-1",
                group_id=projection.group_id,
                name="sales",
                created_at=observed_at,
            )
        ],
        provenance={"source_version": "v1"},
    )
    membership = await projection.get_membership("inventory/current")
    assert membership.node_uuids == ["asset-1"]
    await projection.remove(
        scope="inventory/current",
        idempotency_key="remove-asset-1",
        reference_time=observed_at,
        node_uuids=["asset-1"],
    )
    return receipt, await projection.get_lifecycle_receipt("remove-asset-1")


async def erase_authorized_realm(driver, authorized_group):
    projection = KnownGraphProjection(driver, group_id=authorized_group)
    return await projection.erase(
        idempotency_key="erasure-request-1",
        reference_time=datetime.fromisoformat("2026-12-02T10:00:00+00:00"),
        history_policy="purge",
    )
```

`replace` accepts the same `nodes`, `edges`, stable `reference_time`, and
`provenance` as `upsert`, with a required `scope`. Membership is many-to-many
and separate from caller attributes. Omission removes only that scope's
membership; physical deletion requires no remaining owner. Existing unmanaged
objects are never deleted merely by omission. Explicitly including one adopts
it. Shared objects retain last-authorized-upsert payload semantics; membership
does not merge competing payloads.

`remove` accepts exact `node_uuids` and `edge_uuids` for a required scope.
Nonexistent IDs and empty requests are valid. Existing unmanaged exact targets
require `allow_unmanaged=True`. A node with a surviving incident relation
fails before mutation. Include owned incident entity edges in `edge_uuids`;
authorize other relations explicitly through
`dependencies={"episodic_edges": ["relation-uuid"]}`. Dependency keys are the
driver's relation tables: `entity_edges`, `episodic_edges`, `community_edges`,
`has_episode_edges`, and `next_episode_edges`. These authorizations never
override another scope's ownership. Unknown foreign-key families fail closed
for node removal. Edges are removed before nodes; endpoint checks, membership,
graph writes, and the receipt share one realm-locked transaction with `upsert`.

`get_membership(scope)` returns `ProjectionMembership`; replacement and removal
return `LifecycleReceipt`, or `RedactedLifecycleReceipt` when replaying a
receipt retained after erasure. Full lifecycle receipts contain the scope's
resulting coverage and physical deletions by table. Their digest covers the
versioned `LifecycleIntent`: operation, realm, scope, complete desired models
or exact IDs, dependency/unmanaged/history policy, source time, and provenance.
Model, ID, and dictionary ordering is normalized. Identical retry returns the
original acknowledgement without applying the graph write again. Changed
intent under the same lifecycle key raises `KnownGraphConflictError`. Upsert
receipts keep their existing episode-backed format and separate key namespace.
After an uncertain acknowledgement, recover with `get_lifecycle_receipt(key)`
or retry the identical call.

`erase` requires `history_policy`. Both policies delete all graph families,
memberships, episode-backed upsert receipts, data histories, and audit copies
for the realm without affecting another realm. `purge` removes prior lifecycle
receipts and tombstones. `retain-digests` retains only version, operation,
digest, status, and persistence time; it removes object lists, payloads,
evidence, embeddings, scope, free-form keys, and provenance. Previous minimal
erasure tombstones may also remain under `retain-digests`. Both policies store
the current `ErasureReceipt` in a separate tombstone table keyed by hashed
realm and event key. It contains only version, operation, digest, status,
history policy, and persistence time. Digests can still be identifying; choose
`purge` when earlier reconciliation history must not remain.

Erasure does not revoke credentials or stop external producers. Stop writers
and stale work before erasing. Purging history also removes earlier retry
deduplication; callers must not resubmit those old writes. A new authorized
write can populate the realm again. The library never restores erased content
when recovering an erasure tombstone.

## Account for model requests in Python

Inject a Python `RequestAccountant` into `GraphitiRuntime`; it is not a shared
option, environment variable, Node callback, or built-in pricing ledger:

```python
from dataclasses import dataclass

from dbx_tools.graphiti import RequestIntent, RequestOutcome, RequestPermit
from dbx_tools.graphiti.runtime import GraphitiRuntime


@dataclass(frozen=True)
class ObservationPermit:
    id: str


class Observer:
    async def admit(self, intent: RequestIntent) -> RequestPermit:
        print(intent.kind, intent.request_id, intent.item_count)
        return ObservationPermit(intent.request_id)

    async def settle(self, permit: RequestPermit, outcome: RequestOutcome) -> None:
        print(permit.id, outcome.status, outcome.provider_status, outcome.usage)


async def run_accounted(options):
    async with GraphitiRuntime(options, accountant=Observer()) as runtime:
        await runtime.wait_idle()
```

The observer example records metadata only; a consumer enforcing budgets must
durably reserve in `admit` and reconcile by permit identity in `settle`.
Admission failures raise `AccountingAdmissionError` before transport. Settlement
is invoked once for each admitted attempt, including failures and cancellation.
A settlement callback failure raises `AccountingSettlementError` with its
permit and does not trigger another paid request. The library does not retry
settlement; the caller owns ledger recovery. Preserve durable accounting
outside this process if process termination must be reconciled.

Native Graphiti clients still own prompt formatting, JSON parsing, embedding
batching, and reranking. Accounting adds semantic operation/parse scopes and
uses HTTPX's public transport extension for admission and provider observations.
Native HTTPX still owns proxies, TLS, pooling, and transport execution. OpenAI
SDK retries are disabled for accounted clients; Graphiti's bounded structured
response retries remain, with a new admission and settlement for each actual
attempt. Each reranker passage has a separate request identity and shares its
parent operation identity. Embedding batches report one request and their item
count. Without an accountant, existing client and retry behavior is unchanged.

Intent contains operation/request IDs, kind, attempt number, selected model,
route without URL credentials/query, optional prompt/group names, item count,
and maximum output tokens. It excludes messages, documents, embedding inputs,
and authorization headers. Keep prompt/group identifiers non-sensitive.
`RequestOutcome` separates provider status from application status: successful
provider responses followed by JSON parsing failure still retain observed
usage. Missing or partial usage remains `None`, never synthetic zero. Usage
fields are input, output, total, and cached input tokens; estimates are not
reported as provider usage. Errors supplied to settlement are local exceptions
and may contain provider diagnostics; redact them before external logging.

Cancellation stops new admissions. Started requests with no observed response
settle as indeterminate, with unknown usage; locally cancelled work is not proof
that a remote provider stopped spending. `await runtime.wait_idle()` waits for
active operations and settlement. Shutdown blocks admissions, cancels/drains
local work and settlement, then closes the shared HTTP client. It cannot cancel
remote work durably. Unstarted native reranker coroutines drain without model
admission so cancellation does not abandon queued coroutine objects.

## Choose database persistence

Install the optional embedded runtime when you don't provide `databaseUrl`:

```bash
uv add 'dbx-tools-graphiti[dev]'
```

Embedded mode starts PostgreSQL with pgvector and persists data under
`GRAPHITI_HOME` or the platform data directory. The PostgreSQL process stops
with the runtime. Its data remains for the next start.

Pass a PostgreSQL URL to use an existing database. A passwordless non-local
URL, Lakebase resource path, or Lakebase project name is resolved by the
generated Lakebase client. It adds a short-lived credential when asyncpg opens
a physical connection without persisting that credential in the URL.

Lakebase mode uses `GRAPHITI_DATABASE_SCHEMA`, which defaults to
`dbx_tools_graphiti`, because application identities normally can't write to
`public`. If no `vector` extension exists, Graphiti installs it in that schema.
If the database has an existing `vector` installation, Graphiti uses that
extension schema for type resolution.

Lakebase startup verifies schema ownership before creating extensions or
starting Graphiti. Without `POSTGRES_ROLE`, the active login must own an
existing schema. With `POSTGRES_ROLE`, that role must own it. A mismatched owner
fails immediately.

An application that must migrate a login-owned schema to a distinct shared role
can call `prepare_lakebase_schema(database_url, schema, role)` from
`dbx_tools.graphiti.database` before starting Graphiti. The function is a no-op
when the requested role already owns the schema, including when that role is the
active login. It rejects a destructive migration targeting the active login and
rejects schemas owned by another principal. Otherwise it drops and recreates
the login-owned schema under the shared role. Recreating the schema deletes its
existing objects.

## Wait for memory writes

The direct HTTP and MCP `add_memory` operation queues a write and returns
immediately. Call `wait_for_memory_queue` before stopping a short-lived runtime
when queued work must be durable. Queue processing errors are logged with their
tracebacks and raised by the wait operation.

Use `add_memory_sync` when the request must wait for persistence.
`get_queue_status` reports the pending count and worker state.

When you create an episode, omit `uuid` and use the generated UUID for later
retrieval. A supplied `uuid` selects an existing episode to update.

## Understand operational limits

- `get_episodes` returns the newest episodes first. When you page from Python
  with `uuid_cursor`, pass the UUID of the last episode you received. An
  unknown cursor raises `NodeNotFoundError`.
- Embedded PostgreSQL requires the `dev` extra. Without an external database
  or that extra, startup fails.
- External PostgreSQL must support the `vector` extension. The runtime installs
  it only when the connected identity has permission.
- Queued `add_memory` calls can outlive the request that submitted them. Use
  `add_memory_sync` or `wait_for_memory_queue` before shutdown when required.
- `GRAPHITI_TOKEN` is one shared HTTP bearer token. It doesn't replace
  Databricks model authentication or provide per-user authorization.
- Set `GRAPHITI_TOKEN` before you expose `GRAPHITI_LISTEN` on a non-loopback
  interface.
- Model and embedding discovery happens at startup. A model endpoint change
  requires a runtime restart before selection runs again.
