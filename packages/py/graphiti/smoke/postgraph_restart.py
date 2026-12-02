"""Manual smoke test for PostGraph CRUD, search, and embedded restart persistence."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from tempfile import TemporaryDirectory
from typing import Any
from uuid import uuid4

from dbx_tools.graphiti.database import _start_embedded_database
from dbx_tools.graphiti.postgraph.driver import PostGraphDriver
from graphiti_core.edges import EntityEdge
from graphiti_core.nodes import EntityNode
from graphiti_core.search.search_filters import SearchFilters


async def _open(home: str) -> tuple[Any, PostGraphDriver]:
    database = await _start_embedded_database(home)
    driver = PostGraphDriver(
        dsn=database.dsn,
        embedding_dim=3,
        connection_options=database.connection_options,
    )
    await driver.build_indices_and_constraints()
    return database, driver


async def _seed(home: str) -> tuple[str, str]:
    database, driver = await _open(home)
    try:
        person = EntityNode(
            name="Reggie Pierce",
            group_id="smoke",
            name_embedding=[1.0, 0.0, 0.0],
            summary="Databricks engineer",
            attributes={"role": "engineer"},
        )
        company = EntityNode(
            name="Databricks",
            group_id="smoke",
            name_embedding=[0.0, 1.0, 0.0],
            summary="Data and AI company",
        )
        await person.save(driver)
        await company.save(driver)
        fact = EntityEdge(
            group_id="smoke",
            source_node_uuid=person.uuid,
            target_node_uuid=company.uuid,
            created_at=datetime.now(UTC),
            name="WORKS_FOR",
            fact="Reggie Pierce works for Databricks",
            fact_embedding=[1.0, 1.0, 0.0],
        )
        await fact.save(driver)
        interface = driver.graph_operations_interface
        assert interface is not None
        missing_node_uuid = str(uuid4())
        await interface.node_update_bulk(
            None,
            driver,
            None,
            [
                {
                    "uuid": person.uuid,
                    "name": person.name,
                    "group_id": person.group_id,
                    "summary": "Databricks architect",
                    "created_at": person.created_at,
                    "name_embedding": person.name_embedding,
                    "labels": person.labels,
                    "role": "architect",
                },
                {
                    "uuid": missing_node_uuid,
                    "name": "Missing",
                    "group_id": "smoke",
                    "summary": "Must not be created",
                    "created_at": person.created_at,
                    "name_embedding": person.name_embedding,
                    "labels": ["Entity"],
                },
            ],
        )
        nodes = await EntityNode.get_by_uuids(driver, [person.uuid, missing_node_uuid])
        assert len(nodes) == 1
        assert nodes[0].summary == "Databricks architect"
        assert nodes[0].attributes == {"role": "architect"}
        assert [
            node.uuid for node in await EntityNode.get_by_names(driver, [person.name], ["smoke"])
        ] == [person.uuid]
        assert [
            node.uuid
            for node in await EntityNode.get_by_attribute_values(
                driver,
                "smoke",
                {"role": "architect"},
                ["Entity"],
            )
        ] == [person.uuid]
        missing_edge_uuid = str(uuid4())
        await interface.edge_update_bulk(
            None,
            driver,
            None,
            [
                {
                    **fact.model_dump(),
                    "fact": "Reggie Pierce architects Databricks systems",
                },
                {
                    **fact.model_dump(),
                    "uuid": missing_edge_uuid,
                    "fact": "Must not be created",
                },
            ],
        )
        edges = await EntityEdge.get_by_uuids(driver, [fact.uuid, missing_edge_uuid])
        assert len(edges) == 1
        assert edges[0].fact == "Reggie Pierce architects Databricks systems"
        matches = await driver.search_interface.node_fulltext_search(
            driver,
            "Reggie Pierce",
            SearchFilters(),
            ["smoke"],
            10,
        )
        assert [node.uuid for node in matches] == [person.uuid]
        return person.uuid, fact.uuid
    finally:
        await driver.close()
        await database.close()


async def _verify_restart(home: str, person_uuid: str, fact_uuid: str) -> None:
    database, driver = await _open(home)
    try:
        person = await EntityNode.get_by_uuid(driver, person_uuid)
        fact = await EntityEdge.get_by_uuid(driver, fact_uuid)
        assert person.name == "Reggie Pierce"
        assert fact.fact == "Reggie Pierce architects Databricks systems"
        assert driver.build_fulltext_query("Reggie & Databricks") == "Reggie & Databricks"
    finally:
        await driver.close()
        await database.close()


async def main() -> None:
    """Run the smoke test outside the regular pytest suite."""
    with TemporaryDirectory(prefix="dbx-tools-graphiti-smoke-") as home:
        person_uuid, fact_uuid = await _seed(home)
        await _verify_restart(home, person_uuid, fact_uuid)
    print("PostGraph embedded restart smoke test passed")


if __name__ == "__main__":
    asyncio.run(main())
