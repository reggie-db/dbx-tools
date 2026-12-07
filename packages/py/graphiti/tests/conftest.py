"""Disposable local PostgreSQL; never connect these fixtures to a caller database."""

from uuid import uuid4

import asyncpg
import pytest
from dbx_tools.graphiti.postgraph import PostGraphDriver


@pytest.fixture(scope="session")
def postgres_dsn(tmp_path_factory):
    embedded_postgres = pytest.importorskip("embedded_postgres")
    with embedded_postgres.get_server(
        tmp_path_factory.mktemp("graphiti-postgres"), cleanup_mode="delete"
    ) as server:
        server.psql("CREATE EXTENSION IF NOT EXISTS vector")
        yield server.get_uri("postgres")


@pytest.fixture
async def graph_driver(postgres_dsn):
    schema = f"fixture_{uuid4().hex}"
    connection = await asyncpg.connect(postgres_dsn)
    await connection.execute(f'CREATE SCHEMA "{schema}"')
    driver = PostGraphDriver(
        dsn=postgres_dsn,
        embedding_dim=2,
        connection_options={
            "min_size": 1,
            "max_size": 4,
            "server_settings": {"search_path": f'"{schema}", public'},
        },
    )
    try:
        await driver.build_indices_and_constraints()
        yield driver
    finally:
        await driver.close()
        await connection.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await connection.close()
