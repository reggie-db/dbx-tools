"""
PostGraph driver — a PostgreSQL-backed graph backend for Graphiti.

Uses the post-graph library (AsyncPostGraph) for connection management,
vertex/edge CRUD, vector search, and graph traversal.  Graphiti's domain
fields are stored in post-graph's ``payload`` JSONB column; embeddings
map to post-graph's ``embedding`` vector column; and Graphiti's
``group_id`` maps to post-graph's ``realm``.
"""

from __future__ import annotations

import json
import logging
import os
from asyncio import Lock
from collections.abc import AsyncIterator, Coroutine
from contextlib import asynccontextmanager
from contextvars import ContextVar
from typing import Any

try:
    from post_graph import AsyncPostGraph
except ImportError:
    raise ImportError(
        'post-graph is required for PostGraphDriver. '
        'Install it with: pip install graphiti-core[postgraph]'
    ) from None

from graphiti_core.driver.driver import GraphDriver, GraphDriverSession, GraphProvider
from graphiti_core.driver.operations.community_edge_ops import CommunityEdgeOperations
from graphiti_core.driver.operations.community_node_ops import CommunityNodeOperations
from graphiti_core.driver.operations.entity_edge_ops import EntityEdgeOperations
from graphiti_core.driver.operations.entity_node_ops import EntityNodeOperations
from graphiti_core.driver.operations.episode_node_ops import EpisodeNodeOperations
from graphiti_core.driver.operations.episodic_edge_ops import EpisodicEdgeOperations
from graphiti_core.driver.operations.graph_ops import GraphMaintenanceOperations
from graphiti_core.driver.operations.has_episode_edge_ops import HasEpisodeEdgeOperations
from graphiti_core.driver.operations.next_episode_edge_ops import NextEpisodeEdgeOperations
from graphiti_core.driver.operations.saga_node_ops import SagaNodeOperations
from graphiti_core.driver.operations.search_ops import SearchOperations
from dbx_tools.graphiti.postgraph.graph_operations_interface import PostGraphOperationsInterface
from dbx_tools.graphiti.postgraph.operations.community_edge_ops import (
    PGCommunityEdgeOperations,
)
from dbx_tools.graphiti.postgraph.operations.community_node_ops import (
    PGCommunityNodeOperations,
)
from dbx_tools.graphiti.postgraph.operations.entity_edge_ops import PGEntityEdgeOperations
from dbx_tools.graphiti.postgraph.operations.entity_node_ops import PGEntityNodeOperations
from dbx_tools.graphiti.postgraph.operations.episode_node_ops import PGEpisodeNodeOperations
from dbx_tools.graphiti.postgraph.operations.episodic_edge_ops import PGEpisodicEdgeOperations
from dbx_tools.graphiti.postgraph.operations.graph_ops import PGGraphMaintenanceOperations
from dbx_tools.graphiti.postgraph.operations.has_episode_edge_ops import (
    PGHasEpisodeEdgeOperations,
)
from dbx_tools.graphiti.postgraph.operations.next_episode_edge_ops import (
    PGNextEpisodeEdgeOperations,
)
from dbx_tools.graphiti.postgraph.operations.saga_node_ops import PGSagaNodeOperations
from dbx_tools.graphiti.postgraph.operations.search_ops import PGSearchOperations
from graphiti_core.driver.query_executor import Transaction

logger = logging.getLogger(__name__)

EMBEDDING_DIM = int(os.getenv('EMBEDDING_DIM', '1024'))


class PostGraphDriverSession(GraphDriverSession):
    provider = "postgraph"

    def __init__(self, client: AsyncPostGraph):
        self._client = client
        self._conn = None

    async def __aenter__(self):
        pool = self._client.connection
        self._conn = await pool.acquire()
        return self

    async def __aexit__(self, exc_type, exc, tb):
        if self._conn is not None:
            pool = self._client.connection
            await pool.release(self._conn)
            self._conn = None

    async def run(self, query: str, **kwargs: Any) -> Any:
        conn = self._conn or self._client.connection
        return await _execute_sql(conn, query, kwargs)

    async def close(self):
        if self._conn is not None:
            pool = self._client.connection
            await pool.release(self._conn)
            self._conn = None

    async def execute_write(self, func, *args, **kwargs):
        pool = self._client.connection
        async with pool.acquire() as conn, conn.transaction():
            return await func(conn, *args, **kwargs)


class _PGTransaction(Transaction):
    def __init__(self, conn):
        self._conn = conn

    async def run(self, query: str, **kwargs: Any) -> Any:
        return await _execute_sql(self._conn, query, kwargs)


async def _execute_sql(conn, query: str, params: dict[str, Any]):
    clean_params = {k: v for k, v in params.items() if k not in ('routing_', 'database_')}

    param_names: list[str] = []
    converted = query
    for key in sorted(clean_params.keys(), key=len, reverse=True):
        placeholder = f'${key}'
        if placeholder in converted:
            param_names.append(key)
            converted = converted.replace(placeholder, f'__PG_PARAM_{len(param_names)}__')

    for i, _ in enumerate(param_names):
        converted = converted.replace(f'__PG_PARAM_{i + 1}__', f'${i + 1}')

    param_values = [_serialize_param(clean_params[name]) for name in param_names]

    rows = await conn.fetch(converted, *param_values)
    records = [dict(r) for r in rows]
    return (records, None, None)


def _serialize_param(value: Any) -> Any:
    if isinstance(value, dict):
        return json.dumps(value)
    if isinstance(value, list) and value and isinstance(value[0], float):
        return str(value)
    return value


class PostGraphDriver(GraphDriver):
    provider = "postgraph"
    default_group_id: str = ''

    def __init__(
        self,
        dsn: str | None = None,
        *,
        host: str = 'localhost',
        port: int = 5432,
        user: str = 'postgres',
        password: str = '',
        database: str = 'graphiti',
        embedding_dim: int | None = None,
        connection_options: dict[str, Any] | None = None,
    ):
        super().__init__()
        self._dsn = dsn or f'postgresql://{user}:{password}@{host}:{port}/{database}'
        self._database = database
        self._embedding_dim = embedding_dim or EMBEDDING_DIM
        self._connection_options = connection_options or {}
        # Without this, search_utils falls back to raw Cypher, which PostgreSQL
        # rejects at the first query. The implementations already exist in
        # operations/search_ops.py; this is what makes them reachable.
        from dbx_tools.graphiti.postgraph.search_interface import (
            PostGraphSearchInterface,
        )

        self.search_interface = PostGraphSearchInterface()

        self._client: AsyncPostGraph | None = None
        self._client_lock = Lock()
        self._transaction_client: ContextVar[AsyncPostGraph | None] = ContextVar(
            'postgraph_transaction_client', default=None
        )

        self._entity_node_ops = PGEntityNodeOperations()
        self._episode_node_ops = PGEpisodeNodeOperations()
        self._community_node_ops = PGCommunityNodeOperations()
        self._saga_node_ops = PGSagaNodeOperations()
        self._entity_edge_ops = PGEntityEdgeOperations()
        self._episodic_edge_ops = PGEpisodicEdgeOperations()
        self._community_edge_ops = PGCommunityEdgeOperations()
        self._has_episode_edge_ops = PGHasEpisodeEdgeOperations()
        self._next_episode_edge_ops = PGNextEpisodeEdgeOperations()
        self._search_ops = PGSearchOperations()
        self._graph_ops = PGGraphMaintenanceOperations(self._embedding_dim)

        self.graph_operations_interface = PostGraphOperationsInterface(self)

    async def initialize(self) -> None:
        """Connect using supplied options, without schema changes or model calls.

        Repeated calls reuse the pool. Use build_indices_and_constraints()
        separately when explicitly authorized to create graph tables and indices.
        """
        await self._ensure_client()

    async def _ensure_client(self) -> AsyncPostGraph:
        scoped = self._transaction_client.get()
        if scoped is not None:
            return scoped
        async with self._client_lock:
            if self._client is None:
                client = AsyncPostGraph(dsn=self._dsn, **self._connection_options)
                await client.connect()
                self._client = client
        return self._client

    @property
    def client(self) -> AsyncPostGraph:
        scoped = self._transaction_client.get()
        if scoped is not None:
            return scoped
        if self._client is None:
            raise RuntimeError('PostGraphDriver not initialized. Await initialize() first.')
        return self._client

    @property
    def entity_node_ops(self) -> EntityNodeOperations:
        return self._entity_node_ops

    @property
    def episode_node_ops(self) -> EpisodeNodeOperations:
        return self._episode_node_ops

    @property
    def community_node_ops(self) -> CommunityNodeOperations:
        return self._community_node_ops

    @property
    def saga_node_ops(self) -> SagaNodeOperations:
        return self._saga_node_ops

    @property
    def entity_edge_ops(self) -> EntityEdgeOperations:
        return self._entity_edge_ops

    @property
    def episodic_edge_ops(self) -> EpisodicEdgeOperations:
        return self._episodic_edge_ops

    @property
    def community_edge_ops(self) -> CommunityEdgeOperations:
        return self._community_edge_ops

    @property
    def has_episode_edge_ops(self) -> HasEpisodeEdgeOperations:
        return self._has_episode_edge_ops

    @property
    def next_episode_edge_ops(self) -> NextEpisodeEdgeOperations:
        return self._next_episode_edge_ops

    @property
    def search_ops(self) -> SearchOperations:
        return self._search_ops

    @property
    def graph_ops(self) -> GraphMaintenanceOperations:
        return self._graph_ops

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[Transaction]:
        """Bind model saves and reads to one connection until commit or rollback.

        Operations must be awaited sequentially within this scope; do not spawn
        tasks using this driver's inherited transaction context.
        """
        if self._transaction_client.get() is not None:
            raise RuntimeError('Nested PostGraph driver transactions are not supported')
        client = await self._ensure_client()
        pool = client.connection
        async with pool.acquire() as conn, conn.transaction(isolation='read_committed'):
            scoped = AsyncPostGraph(connection_or_pool=conn)
            token = self._transaction_client.set(scoped)
            try:
                yield _PGTransaction(conn)
            finally:
                self._transaction_client.reset(token)

    async def execute_query(self, cypher_query_: str, **kwargs: Any) -> Coroutine:
        client = await self._ensure_client()
        return await _execute_sql(client.connection, cypher_query_, kwargs)

    def session(self, database: str | None = None) -> GraphDriverSession:
        if self._client is None:
            raise RuntimeError('PostGraphDriver not initialized. Await initialize() first.')
        return PostGraphDriverSession(self._client)

    async def close(self) -> None:
        if self._client is not None:
            await self._client.close()
            self._client = None

    def delete_all_indexes(self) -> Coroutine:
        return self.execute_query('SELECT 1')

    async def build_indices_and_constraints(self, delete_existing: bool = False):
        """Connect and create graph tables and indices in the configured search path."""
        client = await self._ensure_client()
        await self._graph_ops.build_indices_and_constraints_pg(client, self._embedding_dim)

    def build_fulltext_query(
        self, query: str, group_ids: list[str] | None = None, max_query_length: int = 128
    ) -> str:
        words = query.strip().split()[:max_query_length]
        ts_query = ' '.join(w for w in words if w)
        return ts_query or ''

    async def _resolve_vertex_id(
        self,
        table_name: str,
        realm: str,
        graphiti_uuid: str,
    ) -> int | None:
        """Get post-graph's integer id from a Graphiti UUID stored in payload."""
        rows = await self.client._fetch(
            f'SELECT id FROM "{table_name}" WHERE realm = $1 AND payload @> $2::jsonb',
            realm,
            json.dumps({'uuid': graphiti_uuid}),
        )
        return rows[0]['id'] if rows else None

    async def _resolve_edge_id(
        self,
        table_name: str,
        realm: str,
        graphiti_uuid: str,
    ) -> int | None:
        """Get post-graph's integer edge id from a Graphiti UUID stored in payload."""
        rows = await self.client._fetch(
            f'SELECT id FROM "{table_name}" WHERE realm = $1 AND payload @> $2::jsonb',
            realm,
            json.dumps({'uuid': graphiti_uuid}),
        )
        return rows[0]['id'] if rows else None
