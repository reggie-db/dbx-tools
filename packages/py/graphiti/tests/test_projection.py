"""Exercise core model saves and owner operations against a transactional fixture."""

import asyncio
import copy
import inspect
import json
import re
import subprocess
import sys
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from dbx_tools.graphiti import (
    KnownGraphConflictError,
    KnownGraphProjection,
    KnownGraphReceipt,
)
from dbx_tools.graphiti.postgraph import PostGraphDriver
from dbx_tools.graphiti.postgraph import driver as driver_module
from dbx_tools.graphiti.postgraph import transaction as transaction_module
from dbx_tools.graphiti.postgraph.operations.entity_edge_ops import TABLE as EDGE_TABLE
from dbx_tools.graphiti.postgraph.operations.entity_node_ops import TABLE as NODE_TABLE
from dbx_tools.graphiti.postgraph.operations.episode_node_ops import TABLE as EPISODE_TABLE
from graphiti_core.edges import EntityEdge, EpisodicEdge
from graphiti_core.nodes import EntityNode, EpisodeType, EpisodicNode
from graphiti_core.search.search_filters import SearchFilters
from graphiti_core.utils.bulk_utils import (
    add_nodes_and_edges_bulk_tx,
    update_entity_edges_tx,
    update_entity_nodes_tx,
)
from pydantic import ValidationError

OBSERVED_AT = datetime(2026, 12, 1, 10, tzinfo=UTC)
GROUP = "tenant/estate/generation-1"


class _LostAcknowledgement(ConnectionError):
    pass


class _Database:
    def __init__(self):
        self.rows = {}
        self.sequence = 0
        self.locks = {}
        self.queries = []
        self.writes = []
        self.connections = 0
        self.fail_table = None
        self.skip_table = None
        self.failure = RuntimeError("fixture save failure")
        self.lose_ack = False


class _Connection:
    def __init__(self, database):
        self.database = database
        self.pending = None
        self.held = []

    @asynccontextmanager
    async def transaction(self, *, isolation):
        assert isolation == "read_committed"
        assert self.pending is None
        self.pending = {}
        try:
            yield
            self.database.rows.update(self.pending)
            if self.database.lose_ack:
                self.database.lose_ack = False
                raise _LostAcknowledgement("persisted before acknowledgement")
        finally:
            self.pending = None
            for lock in self.held:
                lock.release()
            self.held.clear()

    async def lock(self, table, realm):
        assert self.pending is not None
        lock = self.database.locks.setdefault((table, realm), asyncio.Lock())
        await lock.acquire()
        self.held.append(lock)
        await asyncio.sleep(0)

    async def fetch(self, query, *params):
        self.database.queries.append((query, params))
        table = re.search(r'FROM "(\w+)"', query).group(1)
        scope = re.search(r"\brealm = \$(\d+)", query)
        realm = params[int(scope.group(1)) - 1] if scope else None
        realm_list = re.search(r"\brealm = ANY\(\$(\d+)\)", query)
        realms = params[int(realm_list.group(1)) - 1] if realm_list else None
        uuid_params = re.findall(r"payload @> \$(\d+)::jsonb", query)
        uuids = {json.loads(params[int(position) - 1])["uuid"] for position in uuid_params}
        if "payload->>'uuid' = ANY($1)" in query or "p_uuid = ANY($1)" in query:
            uuids = set(params[0])
        visible = {**self.database.rows, **(self.pending or {})}
        rows = [
            copy.deepcopy(row)
            for (row_table, row_realm, _), row in visible.items()
            if row_table == table
            and (realm is None or row_realm == realm)
            and (realms is None or row_realm in realms)
            and ("plainto_tsquery" in query or row["payload"]["uuid"] in uuids)
        ]
        if "plainto_tsquery" in query:
            terms = params[-1].casefold().split()
            rows = [
                row
                for row in rows
                if all(
                    term in f"{row['payload']['name']} {row['payload']['summary']}".casefold()
                    for term in terms
                )
            ]
            return rows[: int(re.search(r"LIMIT (\d+)", query).group(1))]
        return rows

    def upsert(self, table, realm, record_id, payload, embedding, **fields):
        if self.database.fail_table == table:
            raise self.database.failure
        if self.database.skip_table == table:
            return
        if record_id is None:
            self.database.sequence += 1
            record_id = self.database.sequence
        self.database.writes.append((table, realm, payload["uuid"]))
        target = self.pending if self.pending is not None else self.database.rows
        target[table, realm, record_id] = {
            "id": record_id,
            "realm": realm,
            "payload": copy.deepcopy(payload),
            "embedding_text": json.dumps(embedding) if embedding is not None else None,
            **fields,
        }


class _Pool:
    def __init__(self, database):
        self.database = database

    @asynccontextmanager
    async def acquire(self):
        yield _Connection(self.database)

    async def fetch(self, query, *params):
        return await _Connection(self.database).fetch(query, *params)


class _PostGraph:
    schema_per_realm = False

    def __init__(self, connection):
        self.connection = connection

    async def connect(self):
        self.connection.database.connections += 1
        await asyncio.sleep(0)

    async def close(self):
        pass

    async def _fetch(self, query, *params):
        return await self.connection.fetch(query, *params)

    async def advisory_xact_lock(self, table, realm):
        await self.connection.lock(table, realm)

    @asynccontextmanager
    async def _connection(self):
        if isinstance(self.connection, _Pool):
            async with self.connection.acquire() as connection:
                yield connection
        else:
            yield self.connection

    async def upsert_vertex(self, table, realm, *, vertex_id, payload, embedding=None):
        async with self._connection() as connection:
            connection.upsert(table, realm, vertex_id, payload, embedding)

    async def upsert_edge(
        self, table, realm, *, from_id, to_id, relation_type, edge_id, payload, embedding=None
    ):
        async with self._connection() as connection:
            connection.upsert(
                table,
                realm,
                edge_id,
                payload,
                embedding,
                from_id=from_id,
                to_id=to_id,
                relation_type=relation_type,
            )


@pytest.fixture
def database(monkeypatch):
    storage = _Database()
    pool = _Pool(storage)
    monkeypatch.setattr(
        driver_module,
        "AsyncPostGraph",
        lambda *, connection_or_pool=None, **_: _PostGraph(connection_or_pool or pool),
    )
    monkeypatch.setattr(transaction_module, "AsyncPostGraph", driver_module.AsyncPostGraph)
    monkeypatch.setattr(
        EntityNode, "generate_name_embedding", AsyncMock(side_effect=AssertionError("model call"))
    )
    monkeypatch.setattr(
        EntityEdge, "generate_embedding", AsyncMock(side_effect=AssertionError("model call"))
    )
    return storage


def _projection(group_id=GROUP):
    driver = PostGraphDriver(dsn="postgresql://fixture/graph", embedding_dim=2)
    return KnownGraphProjection(driver, group_id=group_id)


def _node(uuid="asset-1", *, group_id=GROUP, **changes):
    return EntityNode(
        **{
            "uuid": uuid,
            "group_id": group_id,
            "name": "sales",
            "created_at": OBSERVED_AT,
            "labels": ["Asset"],
            "summary": "Source description",
            "attributes": {
                "canonical_id": uuid,
                "status": "validated",
                "origin": "observed",
                "confidence": 0.9,
                "name": "attribute name",
                "uuid": "source row uuid",
                "evidence": [{"id": "scan:row-42", "version": "v1"}],
            },
            **changes,
        }
    )


def _edge(uuid="lineage-1", *, group_id=GROUP, **changes):
    return EntityEdge(
        **{
            "uuid": uuid,
            "group_id": group_id,
            "source_node_uuid": "asset-1",
            "target_node_uuid": "asset-2",
            "name": "READS_FROM",
            "fact": "One table reads another.",
            "created_at": OBSERVED_AT,
            "reference_time": OBSERVED_AT,
            "valid_at": datetime(2026, 11, 1, tzinfo=UTC),
            "invalid_at": datetime(2026, 11, 30, tzinfo=UTC),
            "expired_at": OBSERVED_AT,
            "episodes": ["source-evidence-episode"],
            "attributes": {
                "status": "needs-review",
                "origin": "inferred",
                "confidence": 0.3,
                "evidence_authority": 0.85,
                "weight": 0.6,
                "evidence": ["lineage:row-7"],
            },
            **changes,
        }
    )


async def _write(projection, *, key="event-1", nodes=None, edges=(), **kwargs):
    return await projection.upsert(
        idempotency_key=key,
        reference_time=OBSERVED_AT,
        nodes=[_node()] if nodes is None else nodes,
        edges=edges,
        **kwargs,
    )


@pytest.mark.asyncio
async def test_native_bulk_ingestion_preserves_attributes_named_after_other_models(database):
    driver = PostGraphDriver(dsn="postgresql://fixture/graph", embedding_dim=2)
    episode = EpisodicNode(
        name="inventory",
        group_id=GROUP,
        source=EpisodeType.text,
        source_description="catalog",
        content="Sales reads inventory.",
        valid_at=OBSERVED_AT,
    )
    mention = EpisodicEdge(
        group_id=GROUP,
        source_node_uuid=episode.uuid,
        target_node_uuid="asset-1",
        created_at=OBSERVED_AT,
    )
    nodes = [_node(key, name_embedding=[1, 0]) for key in ("asset-1", "asset-2")]
    edge = _edge(fact_embedding=[0, 1], attributes={"summary": "lineage", "source": "catalog"})
    await driver.initialize()
    try:
        await add_nodes_and_edges_bulk_tx(
            driver.session(), [episode], [mention], nodes, [edge], None, driver
        )
        projection = KnownGraphProjection(driver, group_id=GROUP)
        (saved,) = await projection.get_edges([edge.uuid])
        assert saved.attributes == edge.attributes
        assert saved.reference_time == OBSERVED_AT
        (stored,) = await driver.episode_node_ops.get_by_uuids(
            driver, [episode.uuid], group_id=GROUP
        )
        assert stored.source == episode.source
        assert stored.valid_at == OBSERVED_AT
        saved_mention = await driver.episodic_edge_ops.get_by_uuid(driver, mention.uuid)
        assert saved_mention.model_dump() == mention.model_dump()
    finally:
        await driver.close()


@pytest.mark.asyncio
async def test_bulk_updates_do_not_create_records_found_only_in_another_group(database):
    driver = PostGraphDriver(dsn="postgresql://fixture/graph", embedding_dim=2)
    await driver.initialize()
    try:
        for group in (GROUP, "other"):
            for key in ("asset-1", "asset-2"):
                await _node(key, group_id=group).save(driver)
        await _node("asset-3").save(driver)
        scoped = await EntityNode.get_by_uuids(driver, ["asset-1", "asset-3"], group_id="other")
        assert [(node.group_id, node.uuid) for node in scoped] == [("other", "asset-1")]
        await _edge().save(driver)
        session = driver.session()
        await update_entity_nodes_tx(
            session,
            [
                _node("asset-3", group_id=group, name="renamed", name_embedding=[1, 0])
                for group in (GROUP, "other")
            ],
            None,
            driver,
        )
        await update_entity_edges_tx(
            session,
            [
                _edge(group_id=group, fact="updated", fact_embedding=[0, 1])
                for group in (GROUP, "other")
            ],
            None,
            driver,
        )
        original = KnownGraphProjection(driver, group_id=GROUP)
        other = KnownGraphProjection(driver, group_id="other")
        assert (await original.get_nodes(["asset-3"]))[0].name == "renamed"
        assert (await original.get_edges(["lineage-1"]))[0].fact == "updated"
        assert await other.get_nodes(["asset-3"]) == []
        assert await other.get_edges(["lineage-1"]) == []
    finally:
        await driver.close()


@pytest.mark.smoke
def test_public_import_and_factory_are_model_free():
    result = subprocess.run(
        [
            sys.executable,
            "-B",
            "-c",
            (
                "import sys; from dbx_tools.graphiti import KnownGraphProjection; "
                "from dbx_tools.graphiti.postgraph import PostGraphDriver; "
                "KnownGraphProjection(PostGraphDriver(), group_id='estate'); "
                "assert not any('._generated' in name for name in sys.modules)"
            ),
        ],
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    assert "idempotency_key" in inspect.signature(KnownGraphProjection.upsert).parameters


async def test_public_initialization_only_connects_and_reuses_pool(database):
    driver = PostGraphDriver(dsn="postgresql://fixture/graph", embedding_dim=1024)
    projection = KnownGraphProjection(driver, group_id=GROUP)
    with pytest.raises(RuntimeError, match=r"Await initialize\(\)"):
        _ = driver.client
    await asyncio.gather(driver.initialize(), projection.initialize(), projection.initialize())
    assert driver.client is not None
    assert database.connections == 1
    assert database.queries == database.writes == []
    assert database.rows == {}


async def test_public_initialization_forwards_connection_options_and_explicit_dimensions(
    monkeypatch,
):
    password = AsyncMock(return_value="fixture-credential")
    connection_options = {
        "password": password,
        "server_settings": {"search_path": "lakespan_knowledge,public"},
    }
    client = SimpleNamespace(connect=AsyncMock(), close=AsyncMock())
    factory = Mock(return_value=client)
    monkeypatch.setattr(driver_module, "AsyncPostGraph", factory)
    driver = PostGraphDriver(
        dsn="postgresql://fixture/graph",
        embedding_dim=1024,
        connection_options=connection_options,
    )
    await driver.initialize()
    factory.assert_called_once_with(dsn="postgresql://fixture/graph", **connection_options)
    password.assert_not_awaited()
    client.connect.assert_awaited_once_with()
    build = AsyncMock()
    monkeypatch.setattr(driver.graph_ops, "build_indices_and_constraints_pg", build)
    await driver.build_indices_and_constraints()
    build.assert_awaited_once_with(client, 1024)
    assert client.connect.await_count == 1
    await driver.close()
    client.close.assert_awaited_once_with()


async def test_public_search_delegates_to_fulltext_operations_with_scoped_filters(
    database, monkeypatch
):
    driver = PostGraphDriver(dsn="postgresql://fixture/graph", embedding_dim=1024)
    projection = KnownGraphProjection(driver, group_id=GROUP)
    expected = [_node()]
    search = AsyncMock(return_value=expected)
    monkeypatch.setattr(driver.search_ops, "node_fulltext_search", search)

    assert await projection.search_nodes("sales") == expected
    search.assert_awaited_once()
    executor, query, filters = search.await_args.args
    assert executor is driver
    assert query == "sales"
    assert isinstance(filters, SearchFilters)
    assert filters == SearchFilters()
    assert search.await_args.kwargs == {"group_ids": [GROUP], "limit": 10}
    assert database.connections == 1
    assert database.writes == []


async def test_public_search_scopes_sql_and_retains_isolated_node_metadata(database):
    other = _projection("other")
    await _write(other, nodes=[_node(group_id=other.group_id)])
    projection = _projection()
    source = _node("isolated", name="inventory", summary="Observed sales lineage")
    await _write(projection, nodes=[source, _node("second")])
    writes = list(database.writes)

    nodes = await projection.search_nodes("sales inventory", limit=1)
    assert len(nodes) == 1
    assert nodes[0].uuid == source.uuid
    assert nodes[0].group_id == GROUP
    assert nodes[0].attributes == source.attributes
    assert nodes[0].created_at == source.created_at
    assert nodes[0].name_embedding is None
    sql, params = database.queries[-1]
    assert "realm = ANY($1)" in sql
    assert "plainto_tsquery('simple', $2)" in sql
    assert "LIMIT 1" in sql
    assert params == ([GROUP], "sales inventory")
    assert await projection.search_nodes("sales", limit=50) == await projection.get_nodes(
        [source.uuid, "second"]
    )
    assert await _projection("unknown").search_nodes("sales") == []
    assert await projection.search_nodes("unmatched") == []
    assert database.writes == writes


async def test_public_search_keeps_query_parameterized(database):
    query = "sales'); DROP TABLE entity_nodes; --"
    assert await _projection().search_nodes(query) == []
    sql, params = database.queries[-1]
    assert query not in sql
    assert params == ([GROUP], query)


@pytest.mark.parametrize("limit", [0, -1, 51, True, False, 1.5, "10", None])
async def test_public_search_rejects_invalid_limits_before_io(database, limit):
    with pytest.raises(ValueError, match="1 through 50"):
        await _projection().search_nodes("sales", limit=limit)
    assert database.connections == 0


async def test_public_search_handles_blank_and_invalid_queries_without_io(database):
    projection = _projection()
    assert await projection.search_nodes("") == []
    assert await projection.search_nodes(" \n\t ") == []
    with pytest.raises(TypeError, match="query must be a string"):
        await projection.search_nodes(None)
    assert database.connections == 0


async def test_round_trip_exact_graph_isolated_nodes_metadata_and_temporal_fields(database):
    projection = _projection()
    nodes = [_node(), _node("asset-2"), _node("isolated")]
    edge = _edge()
    provenance = {"source_version": "v1", "run": "run-7", "origin": "observed"}
    receipt = await _write(projection, nodes=nodes, edges=[edge], provenance=provenance)
    restored = {node.uuid: node for node in await projection.get_nodes(receipt.node_uuids)}

    assert receipt.node_uuids == ["asset-1", "asset-2", "isolated"]
    assert receipt.edge_uuids == [edge.uuid]
    assert receipt.provenance == provenance
    assert receipt.status == "persisted"
    for node in nodes:
        assert restored[node.uuid].attributes == node.attributes
        assert restored[node.uuid].name == node.name
        assert restored[node.uuid].summary == node.summary
        assert restored[node.uuid].created_at == node.created_at
        assert restored[node.uuid].name_embedding is None
    assert [item.model_dump() for item in await projection.get_edges([edge.uuid])] == [
        edge.model_dump()
    ]
    assert await projection.get_receipt("event-1") == receipt
    assert KnownGraphReceipt.model_validate_json(receipt.model_dump_json()) == receipt
    assert len(database.rows) == 5


async def test_bulk_receipts_use_one_scoped_read_and_preserve_input_order(database):
    projection = _projection()
    first = await _write(projection)
    second = await _write(projection, key="event-2")
    database.queries.clear()

    receipts = await projection.get_receipts(["event-2", "missing", "event-1", "event-2"])

    assert list(receipts) == ["event-2", "event-1"]
    assert receipts == {"event-2": second, "event-1": first}
    assert len(database.queries) == 1
    query, params = database.queries[0]
    assert "p_uuid = ANY($1)" in query
    assert params[1] == GROUP


async def test_duplicate_is_noop_and_digest_ignores_object_and_attribute_key_order(database):
    projection = _projection()
    nodes = [_node(), _node("asset-2")]
    first = await _write(projection, nodes=nodes, edges=[_edge()])
    writes = list(database.writes)
    reordered = [
        node.model_copy(update={"attributes": dict(reversed(list(node.attributes.items())))})
        for node in reversed(nodes)
    ]
    assert await _write(projection, nodes=reordered, edges=[_edge()]) == first
    assert database.writes == writes


async def test_replay_after_later_update_never_restores_old_values(database):
    projection = _projection()
    first = await _write(projection)
    await _write(projection, key="event-2", nodes=[_node(name="renamed")])
    writes = list(database.writes)

    assert await _write(projection) == first
    assert database.writes == writes
    assert (await projection.get_nodes(["asset-1"]))[0].name == "renamed"
    assert len(database.rows) == 3


@pytest.mark.parametrize(
    "field", ["created_at", "reference_time", "valid_at", "invalid_at", "expired_at"]
)
async def test_edge_datetime_fields_are_part_of_exact_replay_payload(database, field):
    projection = _projection()
    nodes = [_node(), _node("asset-2")]
    edge = _edge()
    receipt = await _write(projection, nodes=nodes, edges=[edge])
    assert await _write(projection, nodes=nodes, edges=[edge]) == receipt
    writes = list(database.writes)
    changed = edge.model_copy(update={field: OBSERVED_AT.replace(day=3)})
    with pytest.raises(KnownGraphConflictError):
        await _write(projection, nodes=nodes, edges=[changed])
    assert database.writes == writes


@pytest.mark.parametrize("change", ["name", "provenance", "time", "edges"])
async def test_changed_payload_rejects_same_key_without_writes(database, change):
    projection = _projection()
    await _write(projection)
    kwargs = {"idempotency_key": "event-1", "reference_time": OBSERVED_AT, "nodes": [_node()]}
    if change == "name":
        kwargs["nodes"] = [_node(name="changed")]
    elif change == "provenance":
        kwargs["provenance"] = {"version": 2}
    elif change == "time":
        kwargs["reference_time"] = OBSERVED_AT.replace(day=2)
    else:
        kwargs["edges"] = [_edge()]
    writes = list(database.writes)
    with pytest.raises(KnownGraphConflictError):
        await projection.upsert(**kwargs)
    assert database.writes == writes


async def test_receipt_recovers_on_fresh_driver_after_persist_before_ack(database):
    database.lose_ack = True
    with pytest.raises(_LostAcknowledgement):
        await _write(_projection())
    assert len(database.rows) == 2
    writes = list(database.writes)
    restarted = _projection()
    receipt = await restarted.get_receipt("event-1")

    assert receipt is not None
    assert await _write(restarted) == receipt
    assert database.writes == writes


@pytest.mark.parametrize("failed_table", [NODE_TABLE, EDGE_TABLE, EPISODE_TABLE])
async def test_partial_write_rolls_back_graph_and_receipt_and_can_retry(database, failed_table):
    projection = _projection()
    database.fail_table = failed_table
    with pytest.raises(RuntimeError, match="fixture save failure"):
        await _write(projection, nodes=[_node(), _node("asset-2")], edges=[_edge()])
    assert database.rows == {}
    assert await _projection().get_receipt("event-1") is None

    database.fail_table = None
    await _write(projection, nodes=[_node(), _node("asset-2")], edges=[_edge()])
    assert len(database.rows) == 4


async def test_cancellation_rolls_back_and_releases_transaction_context(database):
    projection = _projection()
    database.fail_table = EPISODE_TABLE
    database.failure = asyncio.CancelledError()
    with pytest.raises(asyncio.CancelledError):
        await _write(projection)
    assert database.rows == {}
    database.fail_table = None
    assert (await _write(projection)).status == "persisted"


@pytest.mark.parametrize("skipped_table", [NODE_TABLE, EDGE_TABLE])
async def test_silently_skipped_saves_cannot_acknowledge_complete_coverage(database, skipped_table):
    projection = _projection()
    database.skip_table = skipped_table
    with pytest.raises(RuntimeError, match="did not cover"):
        await _write(projection, nodes=[_node(), _node("asset-2")], edges=[_edge()])
    assert database.rows == {}
    assert await projection.get_receipt("event-1") is None


async def test_receipt_failure_cannot_acknowledge_persisted_graph(database):
    projection = _projection()
    database.skip_table = EPISODE_TABLE
    with pytest.raises(RuntimeError, match="receipt was not persisted"):
        await _write(projection)
    assert database.rows == {}


async def test_failed_update_preserves_previous_graph_and_receipts(database):
    projection = _projection()
    original = await _write(projection)
    database.fail_table = EPISODE_TABLE
    with pytest.raises(RuntimeError):
        await _write(projection, key="event-2", nodes=[_node(name="renamed")])
    assert (await projection.get_nodes(["asset-1"]))[0].name == "sales"
    assert await projection.get_receipt("event-1") == original
    assert await projection.get_receipt("event-2") is None


async def test_same_ids_names_and_event_keys_remain_isolated_between_realms(database):
    first = _projection()
    second = _projection("other-tenant")
    first_receipt = await _write(first, nodes=[_node(), _node("asset-2")], edges=[_edge()])
    second_receipt = await _write(
        second,
        nodes=[_node(group_id=second.group_id), _node("asset-2", group_id=second.group_id)],
        edges=[_edge(group_id=second.group_id, attributes={"origin": "authored"})],
    )
    assert first_receipt.episode_uuid != second_receipt.episode_uuid
    assert (await first.get_edges(["lineage-1"]))[0].attributes["origin"] == "inferred"
    assert (await second.get_edges(["lineage-1"]))[0].attributes["origin"] == "authored"
    assert await _projection("unknown").get_receipt("event-1") is None
    assert await _projection("unknown").get_nodes(["asset-1"]) == []
    assert await _projection("unknown").get_edges(["lineage-1"]) == []
    assert len(database.rows) == 8
    assert all("realm = $" in query for query, _ in database.queries)


async def test_existing_endpoints_allowed_but_cross_realm_endpoints_rejected(database):
    projection = _projection()
    await _write(projection, nodes=[_node(), _node("asset-2")])
    await _write(projection, key="edges-only", nodes=[], edges=[_edge()])
    other = _projection("other")
    with pytest.raises(ValueError, match="endpoints missing"):
        await _write(other, nodes=[], edges=[_edge(group_id=other.group_id)])
    assert await other.get_receipt("event-1") is None
    assert len(database.rows) == 5


@pytest.mark.parametrize("kind", ["nodes", "edges"])
async def test_cross_realm_and_duplicate_models_rejected_before_io(database, kind):
    projection = _projection()
    factory = _node if kind == "nodes" else _edge
    with pytest.raises(ValueError, match="group_id"):
        await _write(projection, **{kind: [factory(group_id="wrong")]})
    with pytest.raises(ValueError, match="Duplicate UUID"):
        await _write(projection, **{kind: [factory(), factory()]})
    assert database.connections == 0


@pytest.mark.parametrize("value", ["", "   ", None])
def test_namespace_is_required(value):
    with pytest.raises(ValueError, match="group_id"):
        _projection(value)


async def test_empty_manifest_and_empty_reads_are_valid(database):
    projection = _projection()
    assert await projection.get_nodes([]) == []
    assert await projection.get_edges([]) == []
    assert database.connections == 0
    receipt = await _write(projection, nodes=[])
    assert receipt.node_uuids == receipt.edge_uuids == []
    assert len(database.rows) == 1


async def test_invalid_json_and_naive_time_fail_before_persistence(database):
    projection = _projection()
    with pytest.raises(ValueError):
        await _write(projection, nodes=[_node(attributes={"score": float("nan")})])
    with pytest.raises(ValidationError):
        await projection.upsert(
            idempotency_key="event", reference_time=OBSERVED_AT.replace(tzinfo=None)
        )
    with pytest.raises(ValidationError):
        await _write(projection, nodes=[_node(created_at=OBSERVED_AT.replace(tzinfo=None))])
    with pytest.raises(ValueError, match="idempotency_key"):
        await _write(projection, key=" ")
    assert database.connections == 0


async def test_concurrent_duplicate_writes_share_one_receipt_and_one_pool(database):
    projection = _projection()
    receipts = await asyncio.gather(*(_write(projection) for _ in range(8)))
    assert all(receipt == receipts[0] for receipt in receipts)
    assert len(database.rows) == 2
    assert len(database.writes) == 2
    assert database.connections == 1


async def test_concurrent_changed_body_has_one_winner_across_driver_instances(database):
    results = await asyncio.gather(
        _write(_projection()),
        _write(_projection(), nodes=[_node(name="other")]),
        return_exceptions=True,
    )
    assert sum(isinstance(result, KnownGraphReceipt) for result in results) == 1
    assert sum(isinstance(result, KnownGraphConflictError) for result in results) == 1
    assert len(database.rows) == 2


async def test_factory_uses_existing_graphiti_driver_without_model_calls(database):
    graphiti = SimpleNamespace(
        driver=PostGraphDriver(dsn="postgresql://fixture/graph"),
        add_episode=AsyncMock(side_effect=AssertionError("extraction")),
    )
    projection = KnownGraphProjection.from_graphiti(graphiti, group_id=GROUP)
    await _write(projection)
    graphiti.add_episode.assert_not_awaited()


async def test_reads_bind_multiple_uuid_filters_to_the_group(database):
    projection = _projection()
    other = _projection("other")
    await _write(projection)
    await _write(other, nodes=[_node("other-only", group_id=other.group_id)])
    nodes = await projection.get_nodes(["other-only", "asset-1"])
    assert [node.uuid for node in nodes] == ["asset-1"]
    query, params = database.queries[-1]
    assert "WHERE (" in query
    assert ") AND realm = $3" in query
    assert params[-1] == GROUP


async def test_driver_nested_transaction_refuses_and_restores_pool_client(database):
    driver = PostGraphDriver(dsn="postgresql://fixture/graph")
    async with driver.transaction():
        assert isinstance(driver.client.connection, _Connection)
        with pytest.raises(RuntimeError, match="Nested"):
            async with driver.transaction():
                pytest.fail("nested transaction entered")
    assert isinstance(driver.client.connection, _Pool)
