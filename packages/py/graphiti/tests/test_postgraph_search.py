"""Episode order, search filters, centered ranking, and status against real PostgreSQL."""

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import mcp
import pytest
from dbx_tools.graphiti import main
from graphiti_core.edges import EntityEdge, EpisodicEdge
from graphiti_core.errors import NodeNotFoundError
from graphiti_core.nodes import EntityNode, EpisodeType, EpisodicNode
from graphiti_core.search.search import search
from graphiti_core.search.search_config_recipes import (
    EDGE_HYBRID_SEARCH_NODE_DISTANCE,
    NODE_HYBRID_SEARCH_EPISODE_MENTIONS,
)
from graphiti_core.search.search_filters import ComparisonOperator, DateFilter, SearchFilters
from graphiti_core.search.search_utils import (
    edge_bfs_search,
    edge_fulltext_search,
    edge_similarity_search,
    node_bfs_search,
    node_distance_reranker,
    node_similarity_search,
)

pytestmark = pytest.mark.smoke

GROUP = "realm"
START = datetime(2026, 1, 1, tzinfo=UTC)
NAIVE = (START + timedelta(days=4)).replace(tzinfo=None)
NEAR = [1.0, 0.0]
FAR = [0.8, 0.6]


async def save_nodes(driver, *uuids, labels=(), embedding=NEAR):
    for uuid in uuids:
        await EntityNode(
            uuid=uuid,
            name=f"topic {uuid}",
            group_id=GROUP,
            labels=list(labels),
            created_at=START,
            name_embedding=embedding,
        ).save(driver)


async def save_edge(driver, uuid, source="a", target="b", embedding=NEAR, **fields):
    await EntityEdge(
        uuid=uuid,
        source_node_uuid=source,
        target_node_uuid=target,
        name="RELATES",
        fact=f"topic {uuid}",
        group_id=GROUP,
        created_at=START,
        fact_embedding=embedding,
        **fields,
    ).save(driver)


async def save_episode(driver, uuid, created_at):
    await EpisodicNode(
        uuid=uuid,
        name=uuid,
        group_id=GROUP,
        source=EpisodeType.text,
        source_description="",
        content=uuid,
        created_at=created_at,
        valid_at=created_at,
    ).save(driver)


def date_filter(operator, date=None):
    return DateFilter(comparison_operator=ComparisonOperator(operator), date=date)


async def uuids_by_path(driver, filters, limit=10):
    """Run one filter through the text, vector, and traversal edge searches."""
    found = {
        "text": await edge_fulltext_search(driver, "topic", filters, [GROUP], limit),
        "vector": await edge_similarity_search(
            driver, NEAR, None, None, filters, [GROUP], limit, 0.1
        ),
        "traversal": await edge_bfs_search(driver, ["a"], 1, filters, [GROUP], limit),
    }
    return {path: sorted(edge.uuid for edge in edges) for path, edges in found.items()}


async def test_episodes_page_newest_first_without_gaps_or_repeats(graph_driver):
    # UUID order disagrees with age, and two episodes share a timestamp.
    ages = {"e": 0, "a": 1, "d": 2, "b": 2, "c": 3}
    for uuid, day in ages.items():
        await save_episode(graph_driver, uuid, START + timedelta(days=day))
    newest_first = ["c", "d", "b", "a", "e"]

    latest = await EpisodicNode.get_by_group_ids(graph_driver, [GROUP], limit=2)
    assert [episode.uuid for episode in latest] == newest_first[:2]

    paged, cursor = [], None
    while page := await EpisodicNode.get_by_group_ids(
        graph_driver, [GROUP], limit=2, uuid_cursor=cursor
    ):
        paged.extend(episode.uuid for episode in page)
        cursor = paged[-1]
    assert paged == newest_first

    with pytest.raises(NodeNotFoundError):
        await EpisodicNode.get_by_group_ids(graph_driver, [GROUP], uuid_cursor="missing")


@pytest.mark.parametrize(
    ("filters", "expected"),
    [
        ({"valid_at": [[date_filter(">=", START + timedelta(days=5))]]}, ["new"]),
        ({"valid_at": [[date_filter("<", NAIVE)]]}, ["old"]),
        ({"valid_at": [[date_filter("<>", START)]]}, ["new"]),
        ({"valid_at": [[date_filter("IS NULL")]]}, ["undated"]),
        ({"valid_at": [[date_filter("IS NOT NULL")]]}, ["new", "old"]),
        (
            {"valid_at": [[date_filter("=", START)], [date_filter("IS NULL")]]},
            ["old", "undated"],
        ),
        (
            {
                "valid_at": [
                    [
                        date_filter(">", START),
                        date_filter("<", START + timedelta(days=5)),
                    ]
                ]
            },
            [],
        ),
        ({"edge_source_node_uuids": ["a"], "edge_target_node_uuids": ["c"]}, ["undated"]),
    ],
)
async def test_edge_filters_agree_across_search_paths(graph_driver, filters, expected):
    await save_nodes(graph_driver, "a", "b", "c")
    await save_edge(graph_driver, "old", valid_at=START)
    await save_edge(graph_driver, "new", valid_at=START + timedelta(days=10))
    await save_edge(graph_driver, "undated", target="c")

    found = await uuids_by_path(graph_driver, SearchFilters(**filters))

    assert found == {"text": expected, "vector": expected, "traversal": expected}


async def test_traversal_stays_in_the_requested_groups(graph_driver):
    await save_nodes(graph_driver, "a", "b")
    await save_edge(graph_driver, "fact")

    found = {
        group: (
            await edge_bfs_search(graph_driver, ["a"], 1, SearchFilters(), [group]),
            await node_bfs_search(graph_driver, ["a"], SearchFilters(), 1, [group]),
        )
        for group in (GROUP, "other")
    }

    assert [[item.uuid for item in items] for items in found[GROUP]] == [["fact"], ["b"]]
    assert found["other"] == ([], [])


async def test_vector_search_filters_before_limiting(graph_driver):
    await save_nodes(graph_driver, "a", "b", *(f"near{i}" for i in range(60)))
    await save_nodes(graph_driver, "wanted", labels=["Wanted"], embedding=FAR)
    # More nearer rows than the limit and than the HNSW index's default depth of 40.
    for index in range(60):
        await save_edge(graph_driver, f"near{index}", valid_at=START)
    await save_edge(graph_driver, "wanted", "wanted", "b", FAR, valid_at=START + timedelta(days=10))
    recent = SearchFilters(valid_at=[[date_filter(">", START)]])

    dated = await edge_similarity_search(graph_driver, NEAR, None, None, recent, [GROUP], 2, 0.1)
    between = await edge_similarity_search(
        graph_driver, NEAR, "wanted", "b", SearchFilters(), [GROUP], 2, 0.1
    )
    labelled = await node_similarity_search(
        graph_driver, NEAR, SearchFilters(node_labels=["Wanted"]), [GROUP], 2, 0.1
    )
    too_far = await edge_similarity_search(graph_driver, NEAR, None, None, recent, [GROUP], 2, 0.9)

    assert [edge.uuid for edge in dated] == ["wanted"]
    assert [edge.uuid for edge in between] == ["wanted"]
    assert [node.uuid for node in labelled] == ["wanted"]
    assert dated[0].fact_embedding == pytest.approx(FAR)
    assert too_far == []


async def run_search(driver, config, center=None):
    clients = SimpleNamespace(driver=driver, embedder=None, cross_encoder=None)
    return await search(
        clients,
        "topic",
        [GROUP],
        config,
        SearchFilters(),
        center_node_uuid=center,
        query_vector=NEAR,
    )


async def test_centered_search_ranks_neighbouring_facts_first(graph_driver):
    await save_nodes(graph_driver, "a", "b", "center", "x", "y")
    # The unrelated fact is the closest text and vector match.
    await save_edge(graph_driver, "unrelated", "x", "y")
    await save_edge(graph_driver, "neighbour", "a", "center", FAR)
    await save_edge(graph_driver, "own", "center", "b", FAR)

    centered = await run_search(graph_driver, EDGE_HYBRID_SEARCH_NODE_DISTANCE, "center")
    missing = await run_search(graph_driver, EDGE_HYBRID_SEARCH_NODE_DISTANCE, "missing")

    assert [edge.uuid for edge in centered.edges] == ["own", "neighbour", "unrelated"]
    assert {edge.uuid for edge in missing.edges} == {"own", "neighbour", "unrelated"}
    assert await node_distance_reranker(graph_driver, ["x", "a", "center"], "center", 0.5) == (
        ["center", "a"],
        [10.0, 1.0],
    )


async def test_mention_search_ranks_most_mentioned_nodes_first(graph_driver):
    await save_nodes(graph_driver, "never", "once", "twice")
    for index, nodes in enumerate((["once", "twice"], ["twice"])):
        await save_episode(graph_driver, f"episode{index}", START)
        for node in nodes:
            await EpisodicEdge(
                source_node_uuid=f"episode{index}",
                target_node_uuid=node,
                group_id=GROUP,
                created_at=START,
            ).save(graph_driver)

    result = await run_search(graph_driver, NODE_HYBRID_SEARCH_EPISODE_MENTIONS)

    assert [node.uuid for node in result.nodes] == ["twice", "once", "never"]
    assert result.node_reranker_scores == [2.0, 1.0, 0.0]


async def test_mcp_status_probes_postgraph(graph_driver, monkeypatch):
    runtime = SimpleNamespace(graphiti=SimpleNamespace(driver=graph_driver))
    service = SimpleNamespace(
        get_client=lambda: _resolved(runtime.graphiti),
        config=SimpleNamespace(database=SimpleNamespace(provider="postgraph")),
    )
    monkeypatch.setattr(main.graphiti_mcp, "graphiti_service", service)
    monkeypatch.setattr(main.app.state, "ready", True, raising=False)
    monkeypatch.setattr(main.app.state, "runtime", runtime, raising=False)

    async with mcp.Client(main.graphiti_mcp.mcp) as client:
        result = await client.call_tool("get_status", {})

    assert json.loads(result.content[0].text)["status"] == "ok"


async def _resolved(value):
    return value
