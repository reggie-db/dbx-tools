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
| `MODEL_CLASS`                           | `chat-fast`                    | Selects the chat model capability class.                                    |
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
the chat endpoint by `modelClass` and independently selects the highest-ranked
embedding endpoint. REST and MCP reuse the same model clients. The auth client
adds refreshed Databricks headers to each model request.

Graphiti reads embedding dimensions from discovered endpoint metadata before it
initializes PostGraph. Startup fails when the selected endpoint doesn't publish
a positive dimension. There is no model-name or dimension fallback.

## Use Graphiti from Python

Use the importable runtime without starting Uvicorn:

```python
from dbx_tools.graphiti.runtime import GraphitiRuntime

async with GraphitiRuntime.from_options(
    {"profile": "MY-PROFILE", "modelClass": "chat-fast"}
) as runtime:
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
  deleted. This is not a distributed transaction with the caller's canonical
  store. Keep projection writers on this API: raw core writers/deleters do not
  acquire its realm lock. Do not share a driver transaction with spawned tasks.
- **Paid enrichment:** this path makes zero model requests and provides no LLM
  budget wrapper. Keep `Graphiti.add_episode` / `add_episode_bulk`, embeddings,
  and reranking in a separate explicitly budgeted stage. Canonical coverage
  must not depend on extraction recall. Exact-ID reads do not need embeddings;
  semantic/vector retrieval requires that separate embedding stage.

Namespace selection and authorization remain the caller's responsibility.
Do not expose a caller-controlled realm selector to an untrusted planner. This
Python contract does not add HTTP ingestion routes, a durable remote job
service, or generation/deletion administration.

### Use the unpublished local checkout

These projection additions are available in this working checkout; they have
not been released to a package registry. A consumer with the existing Python
dependencies installed can select this source tree for one worker process:

```bash
GRAPHITI_OWNER_SRC=/Users/reggie.pierce/Projects/github-reggie-db/dbx-tools/packages/py/graphiti/src
PYTHONPATH="$GRAPHITI_OWNER_SRC${PYTHONPATH:+:$PYTHONPATH}" \
  /path/to/consumer/.venv/bin/python -B /path/to/worker.py
```

The prefix changes import resolution only; it performs no install or download.
Use the owner-compatible `graphiti-core` and `post-graph` dependencies already
provisioned in that environment. Confirm the selected source before ingestion:

```python
import inspect
from dbx_tools.graphiti import KnownGraphProjection

print(inspect.getfile(KnownGraphProjection))
```

This does not change an existing Graphiti service or its installed version.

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
