"""Deterministic native DDL reproduction and owner-coordinated process regressions."""

import asyncio
import multiprocessing
from datetime import UTC, datetime
from importlib.metadata import version
from uuid import uuid4

import asyncpg
import pytest
from dbx_tools.graphiti import KnownGraphProjection, ProjectionMembership
from dbx_tools.graphiti.postgraph import PostGraphDriver
from graphiti_core.edges import EntityEdge
from graphiti_core.nodes import EntityNode
from post_graph import AsyncPostGraph


pytestmark = pytest.mark.smoke

def driver_for(dsn, schema):
    return PostGraphDriver(
        dsn=dsn,
        embedding_dim=2,
        connection_options={
            "min_size": 1,
            "max_size": 2,
            "server_settings": {"search_path": f'"{schema}", public'},
        },
    )


def process_worker(dsn, schema, pipe, release, mode="provision", realm="realm"):
    """Each process has its own pool; hooks are test barriers, not production policy."""

    async def run():
        driver = driver_for(dsn, schema)
        original_lock = AsyncPostGraph.advisory_xact_lock

        async def lock(client, table, target):
            pipe.send(("waiting", table, target))
            await original_lock(client, table, target)
            pipe.send(("held", dict(await client.fetchrow("SELECT pg_backend_pid() AS pid"))))
            await asyncio.to_thread(release.wait)

        AsyncPostGraph.advisory_xact_lock = lock
        try:
            if mode == "provision":
                await driver.build_indices_and_constraints()
            else:
                projection = KnownGraphProjection(driver, group_id=realm)
                when = datetime(2026, 12, 1, tzinfo=UTC)
                values = {
                    "idempotency_key": mode,
                    "reference_time": when,
                    "nodes": [EntityNode(uuid=mode, group_id=realm, name=mode, created_at=when)],
                }
                if mode == "upsert":
                    await projection.upsert(**values)
                else:
                    await projection.replace(scope="scope", **values)
            pipe.send(("done",))
        except BaseException as error:
            pipe.send(("error", type(error).__name__, str(error)))
            raise
        finally:
            await driver.close()
            pipe.close()

    asyncio.run(run())


async def receive(pipe):
    assert await asyncio.to_thread(pipe.poll, 20), (
        "worker did not reach the next deterministic barrier"
    )
    value = pipe.recv()
    assert value[0] != "error", value
    return value


async def test_native_trigger_interleaving_reproduces_missing_function(
    postgres_dsn, monkeypatch, record_property
):
    for package in ("post-graph", "asyncpg", "graphiti-core"):
        record_property(package, version(package))
    schema = f"race_{uuid4().hex}"
    connection = await asyncpg.connect(postgres_dsn)
    await connection.execute(f'CREATE SCHEMA "{schema}"')
    clients = [
        AsyncPostGraph(
            dsn=postgres_dsn,
            min_size=1,
            max_size=1,
            server_settings={"search_path": f'"{schema}", public'},
        )
        for _ in range(2)
    ]
    function_ready = asyncio.Event()
    function_removed = asyncio.Event()
    trigger_attempted = asyncio.Event()
    original = AsyncPostGraph._execute_ddl

    async def ddl(client, sql, *args, **kwargs):
        if client is clients[1] and 'DROP FUNCTION IF EXISTS "cascade_delete_func_links"' in sql:
            await original(client, sql, *args, **kwargs)
            function_removed.set()
            await trigger_attempted.wait()
            return
        if client is clients[0] and 'CREATE TRIGGER "cascade_delete_trigger_links"' in sql:
            await function_removed.wait()
            try:
                return await original(client, sql, *args, **kwargs)
            finally:
                trigger_attempted.set()
        await original(client, sql, *args, **kwargs)
        if client is clients[0] and 'CREATE OR REPLACE FUNCTION "cascade_delete_func_links"' in sql:
            function_ready.set()

    try:
        for client in clients:
            await client.connect()
        await clients[0].create_vertex_table("vertices")
        monkeypatch.setattr(AsyncPostGraph, "_execute_ddl", ddl)
        first = asyncio.create_task(
            clients[0].create_edge_table(
                "links",
                from_vertex_table="vertices",
                to_vertex_table="vertices",
                cascade_delete_from=True,
            )
        )
        await function_ready.wait()
        second = asyncio.create_task(
            clients[1].create_edge_table(
                "links",
                from_vertex_table="vertices",
                to_vertex_table="vertices",
                cascade_delete_from=True,
            )
        )
        with pytest.raises(asyncpg.UndefinedFunctionError):
            await first
        await second
    finally:
        for client in clients:
            await client.close()
        await connection.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await connection.close()


@pytest.mark.parametrize("mode", ["provision", "replace"])
async def test_independent_processes_serialize_same_target_not_other_schema_or_realm(
    graph_driver, postgres_dsn, mode
):
    preserved = KnownGraphProjection(graph_driver, group_id="preserved")
    observed = datetime(2026, 12, 1, tzinfo=UTC)
    before = await preserved.upsert(
        idempotency_key="populated",
        reference_time=observed,
        nodes=[
            EntityNode(
                uuid=identity, group_id=preserved.group_id, name=identity, created_at=observed
            )
            for identity in ("a", "b")
        ],
        edges=[
            EntityEdge(
                uuid="ab",
                group_id=preserved.group_id,
                source_node_uuid="a",
                target_node_uuid="b",
                name="LINK",
                fact="source links target",
                created_at=observed,
            )
        ],
    )
    schema = (await graph_driver.client.fetchrow("SELECT current_schema() AS name"))["name"]
    ctx = multiprocessing.get_context("spawn")
    processes = []
    pipes = []
    releases = []

    def start(target_schema, worker_mode, realm):
        parent, child = ctx.Pipe()
        release = ctx.Event()
        process = ctx.Process(
            target=process_worker,
            args=(postgres_dsn, target_schema, child, release, worker_mode, realm),
        )
        process.start()
        child.close()
        processes.append(process)
        pipes.append(parent)
        releases.append(release)
        return parent, release

    other_schema = f"independent_{uuid4().hex}"
    admin = await asyncpg.connect(postgres_dsn)
    await admin.execute(f'CREATE SCHEMA "{other_schema}"')
    try:
        first, release_first = start(schema, mode, "same-realm")
        assert (await receive(first))[0] == "waiting"
        held = await receive(first)
        assert held[0] == "held"
        second, release_second = start(
            schema,
            "provision" if mode == "provision" else "upsert",
            "different-realm" if mode == "provision" else "same-realm",
        )
        assert (await receive(second))[0] == "waiting"
        independent, release_independent = start(
            other_schema if mode == "provision" else schema, mode, "other-realm"
        )
        assert (await receive(independent))[0] == "waiting"
        assert (await receive(independent))[0] == "held"
        while not await admin.fetch(
            "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted"
        ):
            pass
        release_independent.set()
        assert (await receive(independent))[0] == "done"
        release_first.set()
        assert (await receive(first))[0] == "done"
        assert (await receive(second))[0] == "held"
        release_second.set()
        assert (await receive(second))[0] == "done"
        assert await preserved.get_receipt("populated") == before
        assert len(await preserved.get_nodes(["a", "b"])) == 2
        assert len(await preserved.get_edges(["ab"])) == 1
        if mode != "provision":
            projection = KnownGraphProjection(graph_driver, group_id="same-realm")
            assert {node.uuid for node in await projection.get_nodes(["replace", "upsert"])} == {
                "replace",
                "upsert",
            }
            assert await projection.get_membership("scope") == ProjectionMembership(
                node_uuids=["replace"], edge_uuids=[]
            )
    finally:
        for release in releases:
            release.set()
        for process in processes:
            await asyncio.to_thread(process.join, 20)
            if process.is_alive():
                process.terminate()
                await asyncio.to_thread(process.join)
            assert process.exitcode == 0
        for pipe in pipes:
            pipe.close()
        await admin.execute(f'DROP SCHEMA "{other_schema}" CASCADE')
        await admin.close()


@pytest.mark.parametrize("path", ["driver", "operations", "raw"])
async def test_every_provisioning_path_pins_lock_and_all_ddl(graph_driver, monkeypatch, path):
    lock_pid = []
    mutation_pids = []
    lock = AsyncPostGraph.advisory_xact_lock
    execute = AsyncPostGraph._execute_ddl

    async def locked(client, table, realm):
        await lock(client, table, realm)
        lock_pid.append(await client.connection.fetchval("SELECT pg_backend_pid()"))

    async def ddl(client, sql, *args, **kwargs):
        mutation_pids.append(await client.connection.fetchval("SELECT pg_backend_pid()"))
        assert client.connection.is_in_transaction()
        await execute(client, sql, *args, **kwargs)

    monkeypatch.setattr(AsyncPostGraph, "advisory_xact_lock", locked)
    monkeypatch.setattr(AsyncPostGraph, "_execute_ddl", ddl)
    if path == "driver":
        await graph_driver.build_indices_and_constraints()
    elif path == "operations":
        await graph_driver.graph_ops.build_indices_and_constraints(graph_driver)
    else:
        async with graph_driver.client.connection.acquire() as connection:
            await graph_driver.graph_ops.build_indices_and_constraints_raw(connection)
    assert len(lock_pid) == 1
    assert mutation_pids and set(mutation_pids) == set(lock_pid)


@pytest.mark.parametrize(
    "failure", ["cancel-holding", "cancel-waiting", "error", "timeout", "connection-loss"]
)
async def test_failed_provisioner_releases_lock_and_preserves_graph(
    graph_driver, postgres_dsn, monkeypatch, failure
):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    when = datetime(2026, 12, 1, tzinfo=UTC)
    receipt = await projection.upsert(
        idempotency_key="keep",
        reference_time=when,
        nodes=[EntityNode(uuid="keep", group_id="realm", name="keep", created_at=when)],
    )
    schema = (await graph_driver.client.fetchrow("SELECT current_schema() AS name"))["name"]
    contender = driver_for(postgres_dsn, schema)
    acquired = asyncio.Event()
    waiting = asyncio.Event()
    original = AsyncPostGraph.advisory_xact_lock

    async def lock(client, table, realm):
        if acquired.is_set():
            waiting.set()
        await original(client, table, realm)
        if not acquired.is_set():
            acquired.set()
            await client.execute("CREATE TABLE partial_provision (id int)")
            if failure == "error":
                raise RuntimeError("injected provisioning failure")
            if failure == "timeout":
                await client.execute("SET LOCAL statement_timeout = '1ms'")
                await client.execute("SELECT pg_sleep(60)")
            if failure == "connection-loss":
                await client.connection.close()
                raise ConnectionError("lost connection")
            await asyncio.Event().wait()

    monkeypatch.setattr(AsyncPostGraph, "advisory_xact_lock", lock)
    task = asyncio.create_task(contender.build_indices_and_constraints())
    try:
        await acquired.wait()
        if failure == "cancel-waiting":
            waiter = driver_for(postgres_dsn, schema)
            try:
                cancelled = asyncio.create_task(waiter.build_indices_and_constraints())
                await waiting.wait()
                cancelled.cancel()
                with pytest.raises(asyncio.CancelledError):
                    await cancelled
            finally:
                await waiter.close()
        if failure.startswith("cancel"):
            task.cancel()
        with pytest.raises(
            (
                asyncio.CancelledError,
                RuntimeError,
                asyncpg.QueryCanceledError,
                asyncpg.InterfaceError,
                ConnectionError,
            )
        ):
            await task
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        await contender.close()
    monkeypatch.setattr(AsyncPostGraph, "advisory_xact_lock", original)
    await graph_driver.build_indices_and_constraints()
    assert (
        await graph_driver.client.fetchrow(
            "SELECT 1 WHERE to_regclass('partial_provision') IS NOT NULL"
        )
        is None
    )
    assert await projection.get_receipt("keep") == receipt
    assert (await projection.get_nodes(["keep"]))[0].name == "keep"


async def test_restricted_reader_initialization_and_lazy_reads_are_ddl_free(
    graph_driver, postgres_dsn
):
    schema = (await graph_driver.client.fetchrow("SELECT current_schema() AS name"))["name"]
    role = f"reader_{uuid4().hex}"
    client = graph_driver.client
    await client.execute(f'CREATE ROLE "{role}"')
    await client.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO "{role}"')
    await client.execute(f'GRANT SELECT ON ALL TABLES IN SCHEMA "{schema}" TO "{role}"')
    reader = driver_for(postgres_dsn, schema)
    reader._connection_options["server_settings"]["role"] = role
    try:
        projection = KnownGraphProjection(reader, group_id="reader")
        assert await projection.get_nodes(["absent"]) == []
        await projection.initialize()
        assert await projection.get_lifecycle_receipt("absent") is None
        assert await projection.get_receipt("absent") is None
        assert await projection.search_nodes("absent") == []
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await reader.build_indices_and_constraints()
    finally:
        await reader.close()
        await client.execute(f'DROP OWNED BY "{role}"')
        await client.execute(f'DROP ROLE "{role}"')


async def test_repeated_provisioning_preserves_receipts_and_callable_native_triggers(graph_driver):
    projection = KnownGraphProjection(graph_driver, group_id="realm")
    when = datetime(2026, 12, 1, tzinfo=UTC)
    nodes = [
        EntityNode(uuid=identity, group_id="realm", name=identity, created_at=when)
        for identity in ("a", "b")
    ]
    edge = EntityEdge(
        uuid="ab",
        group_id="realm",
        source_node_uuid="a",
        target_node_uuid="b",
        name="LINK",
        fact="source links target",
        created_at=when,
    )
    receipt = await projection.upsert(
        idempotency_key="populated", reference_time=when, nodes=nodes, edges=[edge]
    )
    before = await graph_driver.client.fetch("SELECT id, payload FROM entity_nodes ORDER BY id")
    for _ in range(3):
        await graph_driver.build_indices_and_constraints()
    promoted = await graph_driver.client.fetchrow(
        "SELECT generation_expression FROM information_schema.columns "
        "WHERE table_schema = current_schema() "
        "AND table_name = 'episodic_nodes' AND column_name = 'p_uuid'"
    )
    assert promoted is not None
    assert "payload" in promoted["generation_expression"]
    index = await graph_driver.client.fetchrow(
        "SELECT to_regclass('idx_episodic_nodes_realm_p_uuid')::text AS name"
    )
    assert index["name"] == "idx_episodic_nodes_realm_p_uuid"
    assert (
        await graph_driver.client.fetch("SELECT id, payload FROM entity_nodes ORDER BY id")
        == before
    )
    assert await projection.get_receipt("populated") == receipt
    triggers = await graph_driver.client.fetch(
        "SELECT t.tgname, p.oid FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_class c ON c.oid = t.tgrelid WHERE c.oid = 'entity_edges'::regclass AND NOT t.tgisinternal"
    )
    assert {row["tgname"] for row in triggers} == {
        "update_entity_edges_modtime",
        "audit_entity_edges_trigger",
    }
    edge_id = await graph_driver._resolve_edge_id("entity_edges", "realm", "ab")
    assert await graph_driver.client.delete_edge("entity_edges", "realm", str(edge_id))
    assert len(await projection.get_nodes(["a", "b"])) == 2
    await edge.save(graph_driver)
    node_id = await graph_driver._resolve_vertex_id("entity_nodes", "realm", "a")
    assert await graph_driver.client.delete_vertex("entity_nodes", "realm", str(node_id))
    assert not await projection.get_edges(["ab"])
    assert len(await projection.get_nodes(["b"])) == 1
