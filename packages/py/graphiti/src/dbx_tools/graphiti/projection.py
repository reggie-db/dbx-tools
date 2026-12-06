"""Deterministic known-graph writes, independent of model-based extraction."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Literal, Self
from uuid import NAMESPACE_URL, uuid5

from graphiti_core.edges import EntityEdge
from graphiti_core.nodes import EntityNode, EpisodeType, EpisodicNode
from graphiti_core.search.search_filters import SearchFilters
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, JsonValue, TypeAdapter

from .postgraph import PostGraphDriver
from .postgraph.operations.episode_node_ops import TABLE as EPISODE_TABLE

if TYPE_CHECKING:
    from graphiti_core import Graphiti

_RECEIPT_KIND = "dbx-tools-graphiti/known-graph/v1"
_AWARE_TIME = TypeAdapter(AwareDatetime)
_PROVENANCE = TypeAdapter(dict[str, JsonValue])


class KnownGraphConflictError(ValueError):
    """An idempotency key already identifies a different canonical write."""


class KnownGraphReceipt(BaseModel):
    """Durable acknowledgement committed atomically with one known-graph write."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    kind: Literal["dbx-tools-graphiti/known-graph/v1"] = Field(
        default=_RECEIPT_KIND, description="Versioned deterministic import contract."
    )
    episode_uuid: str = Field(description="UUID of the episode storing this receipt.")
    group_id: str = Field(description="Caller-authorized Graphiti group and PostGraph realm.")
    idempotency_key: str = Field(description="Stable event key within this realm.")
    digest: str = Field(description="SHA-256 of the complete normalized write payload.")
    status: Literal["persisted"] = Field(
        default="persisted", description="The graph write and receipt committed together."
    )
    node_uuids: list[str] = Field(
        description="Exact supplied node UUIDs, including isolated nodes."
    )
    edge_uuids: list[str] = Field(description="Exact supplied edge UUIDs.")
    reference_time: AwareDatetime = Field(
        description="Source observation time supplied by the caller."
    )
    persisted_at: AwareDatetime = Field(description="Receipt creation time, not source fact time.")
    provenance: dict[str, JsonValue] = Field(
        default_factory=dict, description="Source version, run, evidence, and epistemic provenance."
    )


class KnownGraphProjection:
    """Project canonical core models into one explicit realm without model calls.

    Construction does no I/O. The caller owns driver lifecycle, authenticated
    connection options, schema provisioning, authorization, and event ordering.
    """

    def __init__(self, driver: PostGraphDriver, *, group_id: str) -> None:
        if not isinstance(driver, PostGraphDriver):
            raise TypeError("KnownGraphProjection requires a PostGraphDriver")
        self._driver = driver
        self._group_id = _required_text(group_id, "group_id")

    @classmethod
    def from_graphiti(cls, graphiti: Graphiti, *, group_id: str) -> Self:
        """Use a caller-created Graphiti handle without invoking its model clients."""
        return cls(graphiti.driver, group_id=group_id)

    @property
    def group_id(self) -> str:
        """The immutable namespace used for every read and write."""
        return self._group_id

    async def initialize(self) -> None:
        """Connect without provisioning, schema changes, downloads, or model calls.

        Optional: reads and writes also connect lazily. The caller must prepare
        the graph schema separately through the public driver maintenance API.
        """
        await self._driver.initialize()

    async def upsert(
        self,
        *,
        idempotency_key: str,
        reference_time: datetime,
        nodes: Sequence[EntityNode] = (),
        edges: Sequence[EntityEdge] = (),
        provenance: dict[str, JsonValue] | None = None,
    ) -> KnownGraphReceipt:
        """Atomically upsert exact IDs and return a persistent, replayable receipt.

        Replaying identical normalized input returns the original receipt without
        reapplying old values. A changed payload under the same key raises
        KnownGraphConflictError. A missing receipt after an uncertain commit is
        safe to retry with the same input. Supplied timestamps must be stable
        across retries, including core models' created_at fields.
        """
        key = _required_text(idempotency_key, "idempotency_key")
        observed_at = _AWARE_TIME.validate_python(reference_time)
        event_provenance = _PROVENANCE.validate_python(provenance if provenance is not None else {})
        known_nodes = sorted(
            (EntityNode.model_validate(node.model_dump(mode="python")) for node in nodes),
            key=lambda node: node.uuid,
        )
        known_edges = sorted(
            (EntityEdge.model_validate(edge.model_dump(mode="python")) for edge in edges),
            key=lambda edge: edge.uuid,
        )
        for objects in (known_nodes, known_edges):
            identities = set()
            for item in objects:
                _required_text(item.uuid, "uuid")
                if item.group_id != self.group_id:
                    raise ValueError("Every node and edge must belong to the projection group_id")
                if item.uuid in identities:
                    raise ValueError(f"Duplicate UUID in one write: {item.uuid}")
                identities.add(item.uuid)
                _AWARE_TIME.validate_python(item.created_at)
                json.dumps(item.attributes, allow_nan=False)
                embedding = (
                    item.fact_embedding if isinstance(item, EntityEdge) else item.name_embedding
                )
                json.dumps(embedding, allow_nan=False)
                if isinstance(item, EntityEdge):
                    for timestamp in (
                        item.valid_at,
                        item.invalid_at,
                        item.expired_at,
                        item.reference_time,
                    ):
                        if timestamp is not None:
                            _AWARE_TIME.validate_python(timestamp)
        payload = {
            "kind": _RECEIPT_KIND,
            "group_id": self.group_id,
            "reference_time": observed_at.isoformat(),
            "nodes": [node.model_dump(mode="json") for node in known_nodes],
            "edges": [edge.model_dump(mode="json") for edge in known_edges],
            "provenance": event_provenance,
        }
        digest = hashlib.sha256(
            json.dumps(payload, sort_keys=True, ensure_ascii=False, allow_nan=False).encode("utf-8")
        ).hexdigest()
        async with self._driver.transaction():
            await self._driver.client.advisory_xact_lock(EPISODE_TABLE, self.group_id)
            previous = await self.get_receipt(key)
            if previous is not None:
                if previous.digest != digest:
                    raise KnownGraphConflictError(
                        f"Idempotency key {key!r} already has a different payload"
                    )
                return previous
            incoming = {node.uuid for node in known_nodes}
            required = {
                endpoint
                for edge in known_edges
                for endpoint in (edge.source_node_uuid, edge.target_node_uuid)
            } - incoming
            existing = {node.uuid for node in await self.get_nodes(sorted(required))}
            missing = required - existing
            if missing:
                raise ValueError(f"Edge endpoints missing from this group: {sorted(missing)}")
            for node in known_nodes:
                await node.save(self._driver)
            for edge in known_edges:
                await edge.save(self._driver)
            saved_nodes = await self.get_nodes([node.uuid for node in known_nodes])
            saved_edges = await self.get_edges([edge.uuid for edge in known_edges])
            if {node.uuid for node in saved_nodes} != incoming or {
                edge.uuid for edge in saved_edges
            } != {edge.uuid for edge in known_edges}:
                raise RuntimeError("Known-graph persistence did not cover every supplied UUID")
            receipt = KnownGraphReceipt(
                episode_uuid=self._receipt_uuid(key),
                group_id=self.group_id,
                idempotency_key=key,
                digest=digest,
                node_uuids=[node.uuid for node in known_nodes],
                edge_uuids=[edge.uuid for edge in known_edges],
                reference_time=observed_at,
                persisted_at=datetime.now(UTC),
                provenance=event_provenance,
            )
            await EpisodicNode(
                uuid=receipt.episode_uuid,
                group_id=self.group_id,
                name=key,
                source=EpisodeType.json,
                source_description=_RECEIPT_KIND,
                content=receipt.model_dump_json(),
                created_at=receipt.persisted_at,
                valid_at=observed_at,
                entity_edges=receipt.edge_uuids,
            ).save(self._driver)
            if await self.get_receipt(key) != receipt:
                raise RuntimeError("Known-graph receipt was not persisted")
        return receipt

    async def get_receipt(self, idempotency_key: str) -> KnownGraphReceipt | None:
        """Recover the durable acknowledgement in this realm after restart or timeout."""
        key = _required_text(idempotency_key, "idempotency_key")
        episode_uuid = self._receipt_uuid(key)
        await self.initialize()
        episodes = await self._driver.episode_node_ops.get_by_uuids(
            self._driver, [episode_uuid], group_id=self.group_id
        )
        if not episodes:
            return None
        receipt = KnownGraphReceipt.model_validate_json(episodes[0].content)
        if (
            receipt.group_id != self.group_id
            or receipt.idempotency_key != key
            or receipt.episode_uuid != episode_uuid
        ):
            raise ValueError("Stored receipt identity does not match this request")
        return receipt

    async def get_nodes(self, uuids: Sequence[str]) -> list[EntityNode]:
        """Retrieve only the requested exact UUIDs in this realm, retaining metadata."""
        if not uuids:
            return []
        await self.initialize()
        return await self._driver.entity_node_ops.get_by_uuids(
            self._driver, list(uuids), group_id=self.group_id
        )

    async def get_edges(self, uuids: Sequence[str]) -> list[EntityEdge]:
        """Retrieve only the requested exact UUIDs in this realm, retaining metadata."""
        if not uuids:
            return []
        await self.initialize()
        return await self._driver.entity_edge_ops.get_by_uuids(
            self._driver, list(uuids), group_id=self.group_id
        )

    async def search_nodes(self, query: str, *, limit: int = 10) -> list[EntityNode]:
        """Search names and summaries in this realm using PostgreSQL plain-text search.

        The limit must be an integer from 1 through 50. Blank queries return an
        empty list without I/O. No embeddings, extraction, or reranking are used.
        """
        if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 50:
            raise ValueError("limit must be an integer from 1 through 50")
        if not isinstance(query, str):
            raise TypeError("query must be a string")
        if not query.strip():
            return []
        await self.initialize()
        return await self._driver.search_ops.node_fulltext_search(
            self._driver, query, SearchFilters(), group_ids=[self.group_id], limit=limit
        )

    def _receipt_uuid(self, key: str) -> str:
        return str(uuid5(NAMESPACE_URL, json.dumps([_RECEIPT_KIND, self.group_id, key])))


def _required_text(value: str, name: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{name} must be a non-empty string")
    return value
