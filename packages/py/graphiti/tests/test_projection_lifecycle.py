"""Lifecycle boundaries exercised through public imports and real PostGraph tables."""

import asyncio
import json
import re
import runpy
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from dbx_tools.graphiti import (
    ErasureReceipt,
    KnownGraphConflictError,
    KnownGraphProjection,
    LifecycleReceipt,
    ProjectionMembership,
    RedactedLifecycleReceipt,
)
from graphiti_core.edges import EntityEdge
from graphiti_core.nodes import EntityNode
from pydantic import ValidationError

TIME = datetime(2026, 12, 1, tzinfo=UTC)


pytestmark = pytest.mark.smoke


def node(identity, group="realm", **extra):
    return EntityNode(uuid=identity, group_id=group, name=identity, created_at=TIME, **extra)


def edge(identity="ab", source="a", target="b", group="realm"):
    return EntityEdge(
        uuid=identity,
        group_id=group,
        name="LINK",
        fact="source links target",
        source_node_uuid=source,
        target_node_uuid=target,
        created_at=TIME,
    )


async def replace(projection, key="first", scope="inventory", **kwargs):
    return await projection.replace(scope=scope, idempotency_key=key, reference_time=TIME, **kwargs)


async def test_replace_adopts_legacy_retains_shared_and_deletes_only_owned(
    graph_driver, monkeypatch
):
    monkeypatch.setattr(
        EntityNode, "generate_name_embedding", AsyncMock(side_effect=AssertionError)
    )
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    await projection.upsert(
        idempotency_key="legacy",
        reference_time=TIME,
        nodes=[node("legacy"), node("adopt", attributes={"original": True})],
    )
    first = await replace(projection, nodes=[node("a"), node("b"), node("adopt")], edges=[edge()])
    assert isinstance(first, LifecycleReceipt)
    assert (
        await replace(projection, nodes=[node("adopt"), node("b"), node("a")], edges=[edge()])
        == first
    )
    await replace(projection, "shared", "other", nodes=[node("b")])
    await replace(projection, "empty")
    assert await projection.get_membership("inventory") == ProjectionMembership(
        node_uuids=[], edge_uuids=[]
    )
    assert {item.uuid for item in await projection.get_nodes(["a", "b", "adopt", "legacy"])} == {
        "b",
        "legacy",
    }
    assert await projection.get_edges(["ab"]) == []
    assert await projection.get_membership("other") == ProjectionMembership(
        node_uuids=["b"], edge_uuids=[]
    )
    with pytest.raises(KnownGraphConflictError):
        await replace(projection, nodes=[node("changed")])
    await graph_driver.build_indices_and_constraints()
    assert await projection.get_lifecycle_receipt("first") == first
    assert (await projection.get_nodes(["b"]))[0].attributes == {}


async def test_validation_and_database_failure_roll_back_everything(graph_driver, monkeypatch):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    await replace(projection, nodes=[node("a"), node("b")], edges=[edge()])
    with pytest.raises(TypeError, match="history_policy"):
        await projection.erase(idempotency_key="missing-policy", reference_time=TIME)
    with pytest.raises(ValidationError):
        await projection.erase(
            idempotency_key="invalid-policy", reference_time=TIME, history_policy="keep-payloads"
        )
    with pytest.raises(ValueError, match="endpoints"):
        await replace(projection, "missing", nodes=[node("a")], edges=[edge(source="missing")])
    with pytest.raises(ValueError, match="endpoints"):
        await replace(projection, "dangling", nodes=[node("a")], edges=[edge()])
    with pytest.raises(ValidationError):
        await projection.replace(
            scope="inventory", idempotency_key="naive", reference_time=TIME.replace(tzinfo=None)
        )
    with pytest.raises(ValueError):
        await replace(projection, "nan", nodes=[node("a", attributes={"not-json": float("nan")})])
    with pytest.raises(ValueError, match="Duplicate"):
        await replace(projection, "dupe", nodes=[node("a"), node("a")])
    from dbx_tools.graphiti.projection_store import ProjectionStore

    monkeypatch.setattr(
        ProjectionStore, "save_receipt", AsyncMock(side_effect=RuntimeError("receipt failure"))
    )
    with pytest.raises(RuntimeError, match="receipt failure"):
        await replace(projection, "rollback")
    assert len(await projection.get_nodes(["a", "b"])) == 2
    assert len(await projection.get_edges(["ab"])) == 1
    assert await projection.get_membership("inventory") == ProjectionMembership(
        node_uuids=["a", "b"], edge_uuids=["ab"]
    )
    assert await projection.get_lifecycle_receipt("rollback") is None


async def test_exact_removal_authorizes_dependencies_without_deleting_endpoints(graph_driver):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    await replace(projection, nodes=[node("a"), node("b")], edges=[edge()])
    with pytest.raises(ValueError, match="Unauthorized"):
        await projection.remove(
            scope="inventory", idempotency_key="blocked", reference_time=TIME, node_uuids=["a"]
        )
    removed = await projection.remove(
        scope="inventory",
        idempotency_key="remove",
        reference_time=TIME,
        node_uuids=["a"],
        edge_uuids=["ab"],
    )
    assert removed.removed == {"entity_edges": ["ab"], "entity_nodes": ["a"]}
    assert [item.uuid for item in await projection.get_nodes(["a", "b"])] == ["b"]
    empty = await projection.remove(
        scope="inventory", idempotency_key="empty", reference_time=TIME, node_uuids=["nonexistent"]
    )
    assert empty.removed == {}
    await projection.upsert(
        idempotency_key="unmanaged", reference_time=TIME, nodes=[node("legacy")]
    )
    with pytest.raises(ValueError, match="allow_unmanaged"):
        await projection.remove(
            scope="inventory", idempotency_key="legacy", reference_time=TIME, node_uuids=["legacy"]
        )
    await projection.remove(
        scope="inventory",
        idempotency_key="legacy",
        reference_time=TIME,
        node_uuids=["legacy"],
        allow_unmanaged=True,
    )
    assert not await projection.get_nodes(["legacy"])


@pytest.mark.parametrize(
    "relation,source_table",
    [("episodic_edges", "episodic_nodes"), ("community_edges", "community_nodes")],
)
async def test_model_derived_dependencies_require_explicit_authorization(
    graph_driver, relation, source_table
):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    await replace(projection, nodes=[node("a")])
    client = graph_driver.client
    source = await client.add_vertex(source_table, "realm", payload={"uuid": "source"})
    target = await graph_driver._resolve_vertex_id("entity_nodes", "realm", "a")
    await client.add_edge(
        relation,
        "realm",
        from_id=source.id,
        to_id=target,
        relation_type="LINK",
        payload={"uuid": "dependency"},
    )
    with pytest.raises(ValueError, match="Unauthorized dependent"):
        await projection.remove(
            scope="inventory", idempotency_key="remove", reference_time=TIME, node_uuids=["a"]
        )
    await projection.remove(
        scope="inventory",
        idempotency_key="remove",
        reference_time=TIME,
        node_uuids=["a"],
        dependencies={relation: ["dependency"]},
    )
    assert await client.get_vertices(source_table, "realm")
    assert not await projection.get_nodes(["a"])


@pytest.mark.parametrize("policy", ["purge", "retain-digests"])
async def test_erasure_removes_all_families_audits_and_payloads_but_preserves_other_realms(
    graph_driver, policy
):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    other = KnownGraphProjection(graph_driver, group_id="other")
    first = await replace(
        projection,
        nodes=[node("a"), node("b")],
        edges=[edge()],
        provenance={"secret": "evidence-content"},
    )
    await replace(other, nodes=[node("a", group="other")])
    await projection.upsert(idempotency_key="old-upsert", reference_time=TIME)
    client = graph_driver.client
    vertices = {}
    from dbx_tools.graphiti.postgraph.operations.graph_ops import (
        ALL_TABLES,
        EDGE_DEFS,
        VERTEX_TABLES,
    )

    for table in VERTEX_TABLES:
        vertices[table] = await client.add_vertex(
            table, "realm", payload={"uuid": table, "private": "evidence-content"}
        )
    for definition in EDGE_DEFS:
        await client.add_edge(
            definition["name"],
            "realm",
            from_id=vertices[definition["from"]].id,
            to_id=vertices[definition["to"]].id,
            relation_type="LINK",
            payload={"uuid": definition["name"]},
        )
    tombstone = await projection.erase(
        idempotency_key="erase", reference_time=TIME, history_policy=policy
    )
    assert isinstance(tombstone, ErasureReceipt)
    assert (
        await projection.erase(idempotency_key="erase", reference_time=TIME, history_policy=policy)
        == tombstone
    )
    assert await projection.get_lifecycle_receipt("erase") == tombstone
    assert await projection.get_receipt("old-upsert") is None
    for table in ALL_TABLES:
        for suffix in ("", "_audit", "_data"):
            assert not await client.fetch(
                f'SELECT 1 FROM "{table}{suffix}" WHERE realm=$1', "realm"
            )
    assert await other.get_nodes(["a"])
    history = await projection.get_lifecycle_receipt("first")
    if policy == "purge":
        assert history is None
    else:
        assert isinstance(history, RedactedLifecycleReceipt)
        assert history.digest == first.digest
        assert (
            await replace(
                projection,
                nodes=[node("a"), node("b")],
                edges=[edge()],
                provenance={"secret": "evidence-content"},
            )
            == history
        )
        assert not await projection.get_nodes(["a", "b"])
    assert "evidence-content" not in json.dumps(
        [
            dict(row)
            for row in await client.fetch(
                "SELECT * FROM graphiti_projection_receipts UNION ALL SELECT * FROM graphiti_erasure_tombstones"
            )
        ],
        default=str,
    )


@pytest.mark.parametrize("operation", ["replace", "erase"])
async def test_lifecycle_recovers_after_committed_acknowledgement_is_lost(
    graph_driver, monkeypatch, operation
):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    original = graph_driver.transaction
    lose_ack = True

    @asynccontextmanager
    async def transaction():
        nonlocal lose_ack
        async with original() as scope:
            yield scope
        if lose_ack:
            lose_ack = False
            raise ConnectionError("committed acknowledgement lost")

    monkeypatch.setattr(graph_driver, "transaction", transaction)

    async def mutate():
        if operation == "replace":
            return await replace(projection, nodes=[node("a")])
        return await projection.erase(
            idempotency_key="first", reference_time=TIME, history_policy="purge"
        )

    with pytest.raises(ConnectionError, match="acknowledgement"):
        await mutate()
    recovered = await projection.get_lifecycle_receipt("first")
    assert recovered is not None
    assert await mutate() == recovered


async def test_shared_and_unknown_dependencies_fail_closed(graph_driver):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    await replace(projection, nodes=[node("a"), node("b")], edges=[edge()])
    await replace(projection, "share", "other", edges=[edge()])
    with pytest.raises(ValueError, match="Unauthorized"):
        await replace(projection, "omit")
    with pytest.raises(ValueError, match="still owned"):
        await projection.remove(
            scope="inventory",
            idempotency_key="dependency",
            reference_time=TIME,
            node_uuids=["a"],
            dependencies={"entity_edges": ["ab"]},
        )
    assert len(await projection.get_nodes(["a", "b"])) == 2
    await replace(projection, "isolated", "isolated", nodes=[node("c")])
    await graph_driver.client.execute(
        "CREATE TABLE unknown_relations (realm text, to_id bigint, FOREIGN KEY (realm, to_id) REFERENCES entity_nodes(realm, id) ON DELETE CASCADE)"
    )
    with pytest.raises(ValueError, match="Unknown graph dependency"):
        await projection.remove(
            scope="isolated", idempotency_key="unknown", reference_time=TIME, node_uuids=["c"]
        )


async def test_cancellation_rolls_back_and_releases_the_projection_realm_lock(
    graph_driver, monkeypatch
):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    original = projection._save_graph
    saved = asyncio.Event()

    async def save(nodes, edges):
        await original(nodes, edges)
        saved.set()
        await asyncio.Event().wait()

    monkeypatch.setattr(projection, "_save_graph", save)
    running = asyncio.create_task(replace(projection, nodes=[node("a")]))
    await saved.wait()
    running.cancel()
    with pytest.raises(asyncio.CancelledError):
        await running
    assert not await projection.get_nodes(["a"])
    assert await projection.get_lifecycle_receipt("first") is None
    monkeypatch.setattr(projection, "_save_graph", original)
    await replace(projection, nodes=[node("a")])
    assert await projection.get_nodes(["a"])


async def test_readme_lifecycle_and_observer_examples_use_public_apis(
    graph_driver, monkeypatch, tmp_path
):
    from dbx_tools.graphiti import RequestIntent, RequestOutcome
    from dbx_tools.graphiti.runtime import GraphitiRuntime

    readme = (Path(__file__).parents[1] / "README.md").read_text()
    examples = []
    for source in re.findall(r"```python\n(.*?)```", readme, re.DOTALL):
        if "async def reconcile_inventory" in source or "class Observer:" in source:
            examples.append(source)
    example_file = tmp_path / "documented_examples.py"
    example_file.write_text("\n".join(examples))
    namespace = runpy.run_path(str(example_file))
    await namespace["reconcile_inventory"](graph_driver)
    await namespace["erase_authorized_realm"](graph_driver, "tenant/estate/generation-1")
    observer = namespace["Observer"]()
    intent = RequestIntent(
        operation_id="operation",
        request_id="request",
        kind="llm",
        attempt_number=1,
        model="fixture",
        route="https://model.invalid",
    )
    permit = await observer.admit(intent)
    await observer.settle(permit, RequestOutcome(intent, "success", "succeeded", None))
    monkeypatch.setattr(GraphitiRuntime, "start", AsyncMock())
    await namespace["run_accounted"]({})
