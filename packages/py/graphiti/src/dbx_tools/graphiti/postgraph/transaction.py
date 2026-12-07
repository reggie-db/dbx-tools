"""One pinned asyncpg transaction for graph writes and schema provisioning."""

from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager

from post_graph import AsyncPostGraph


@asynccontextmanager
async def transaction_client(client: AsyncPostGraph) -> AsyncIterator[AsyncPostGraph]:
    """Compose native connection binding and asyncpg's cancellation-safe transaction.

    PostGraph 1.16's transaction generator releases a pooled connection before
    rolling back an exceptional body. Keep the driver's existing asyncpg boundary
    as the single owner until the native transaction supports that exit path.
    """
    async with AsyncExitStack() as stack:
        connection = client.connection
        if hasattr(connection, "acquire"):
            connection = await stack.enter_async_context(connection.acquire())
        await stack.enter_async_context(connection.transaction(isolation="read_committed"))
        yield AsyncPostGraph(
            connection_or_pool=connection, schema_per_realm=client.schema_per_realm
        )
