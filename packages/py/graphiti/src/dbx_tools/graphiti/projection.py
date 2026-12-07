"""Deterministic known-graph writes, independent of model-based extraction."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Literal, Self, TypeAlias, cast
from uuid import NAMESPACE_URL, uuid5

from graphiti_core.edges import EntityEdge
from graphiti_core.nodes import EntityNode, EpisodeType, EpisodicNode
from graphiti_core.search.search_filters import SearchFilters
from pydantic import AwareDatetime, Field, JsonValue, TypeAdapter

from .postgraph import PostGraphDriver
from .postgraph.operations.episode_node_ops import TABLE as EPISODE_TABLE
from .postgraph.operations.graph_ops import ALL_TABLES, EDGE_DEFS, VERTEX_TABLES
from .projection_store import (
    ErasureReceipt,
    HistoryPolicy,
    LifecycleAcknowledgement,
    LifecycleContract,
    ProjectionRecord,
    ProjectionStore,
    ReceiptMetadata,
    RedactedLifecycleReceipt,
)

if TYPE_CHECKING:
    from graphiti_core import Graphiti

_RECEIPT_KIND = "dbx-tools-graphiti/known-graph/v1"
_AWARE_TIME = TypeAdapter(AwareDatetime)
_PROVENANCE = TypeAdapter(dict[str, JsonValue])


class KnownGraphConflictError(ValueError):
    """An idempotency key already identifies a different canonical write."""


class _ProjectionEvent(ProjectionRecord):
    """Shared persisted identity, source time, and provenance of projection events."""

    group_id: str = Field(description="Caller-authorized Graphiti group and PostGraph realm.")
    idempotency_key: str = Field(description="Stable event key within this realm.")
    reference_time: AwareDatetime = Field(
        description="Source observation time supplied by the caller."
    )
    provenance: dict[str, JsonValue] = Field(
        default_factory=dict, description="Source version, run, evidence, and epistemic provenance."
    )


class ProjectionMembership(ProjectionRecord):
    """Exact graph object coverage, used by membership reads and committed receipts."""

    node_uuids: list[str] = Field(description="Exact node UUIDs, including isolated nodes.")
    edge_uuids: list[str] = Field(description="Exact edge UUIDs.")


class KnownGraphReceipt(_ProjectionEvent, ProjectionMembership, ReceiptMetadata):
    """Durable acknowledgement committed atomically with one known-graph write."""

    kind: Literal["dbx-tools-graphiti/known-graph/v1"] = Field(
        default=_RECEIPT_KIND, description="Versioned deterministic import contract."
    )
    episode_uuid: str = Field(description="UUID of the episode storing this receipt.")
    status: Literal["persisted"] = Field(
        default="persisted", description="The graph write and receipt committed together."
    )


class LifecycleIntent(_ProjectionEvent, LifecycleContract):
    """Complete normalized desired state or removal authority used for idempotency."""

    scope: str | None = Field(default=None, description="Explicit authoritative projection scope.")
    nodes: list[EntityNode] = Field(
        default_factory=list, description="Complete desired node models."
    )
    edges: list[EntityEdge] = Field(
        default_factory=list, description="Complete desired edge models."
    )
    node_uuids: list[str] = Field(default_factory=list, description="Exact node removal targets.")
    edge_uuids: list[str] = Field(default_factory=list, description="Exact edge removal targets.")
    dependencies: dict[str, list[str]] = Field(
        default_factory=dict, description="Explicit relation-table/UUID removal authorization."
    )
    allow_unmanaged: bool = Field(default=False, description="Allow exact unmanaged removal.")
    history_policy: HistoryPolicy | None = Field(
        default=None, description="Required erasure history policy; absent for other operations."
    )


class LifecycleReceipt(_ProjectionEvent, LifecycleAcknowledgement, ProjectionMembership):
    """Full acknowledgement; realm erasure removes or redacts its sensitive fields."""

    status: Literal["persisted"] = Field(default="persisted", description="Mutation committed.")
    scope: str = Field(description="Authoritative scope affected by this operation.")
    removed: dict[str, list[str]] = Field(description="Physical deletions by graph table.")


LifecycleResult: TypeAlias = LifecycleReceipt | ErasureReceipt | RedactedLifecycleReceipt
_LIFECYCLE_RECEIPT = TypeAdapter(LifecycleResult)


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
        known_nodes, known_edges = _normalize_graph(self.group_id, nodes, edges)
        payload = {
            "kind": _RECEIPT_KIND,
            "group_id": self.group_id,
            "reference_time": observed_at.isoformat(),
            "nodes": [node.model_dump(mode="json") for node in known_nodes],
            "edges": [edge.model_dump(mode="json") for edge in known_edges],
            "provenance": event_provenance,
        }
        digest = _intent_digest(payload)
        async with self._driver.transaction():
            await self._driver.client.advisory_xact_lock(EPISODE_TABLE, self.group_id)
            previous = await self.get_receipt(key)
            if previous is not None:
                if previous.digest != digest:
                    raise KnownGraphConflictError(
                        f"Idempotency key {key!r} already has a different payload"
                    )
                return previous
            await self._check_endpoints(known_nodes, known_edges)
            await self._save_graph(known_nodes, known_edges)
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

    async def replace(
        self,
        *,
        scope: str,
        idempotency_key: str,
        reference_time: datetime,
        nodes: Sequence[EntityNode] = (),
        edges: Sequence[EntityEdge] = (),
        provenance: dict[str, JsonValue] | None = None,
    ) -> LifecycleReceipt | RedactedLifecycleReceipt:
        """Replace one authoritative set, retaining shared and never-adopted objects."""
        known_nodes, known_edges = _normalize_graph(self.group_id, nodes, edges)
        result = await self._mutate(
            self._intent(
                operation="replace",
                scope=_required_text(scope, "scope"),
                idempotency_key=idempotency_key,
                reference_time=reference_time,
                nodes=known_nodes,
                edges=known_edges,
                provenance=provenance,
            )
        )
        return cast(LifecycleReceipt | RedactedLifecycleReceipt, result)

    async def remove(
        self,
        *,
        scope: str,
        idempotency_key: str,
        reference_time: datetime,
        node_uuids: Sequence[str] = (),
        edge_uuids: Sequence[str] = (),
        dependencies: dict[str, Sequence[str]] | None = None,
        allow_unmanaged: bool = False,
        provenance: dict[str, JsonValue] | None = None,
    ) -> LifecycleReceipt | RedactedLifecycleReceipt:
        """Remove exact ownership; reject unauthorized incident relations before writes.

        Explicit dependencies authorize relation UUIDs outside this scope, but never
        objects still owned by another scope. Unmanaged exact targets require opt-in.
        """
        known_tables = {edge["name"] for edge in EDGE_DEFS}
        if set(dependencies or {}) - known_tables:
            raise ValueError("Unknown dependency relation table")
        result = await self._mutate(
            self._intent(
                operation="remove",
                scope=_required_text(scope, "scope"),
                idempotency_key=idempotency_key,
                reference_time=reference_time,
                node_uuids=_normalize_ids(node_uuids),
                edge_uuids=_normalize_ids(edge_uuids),
                dependencies={
                    table: _normalize_ids(identities)
                    for table, identities in sorted((dependencies or {}).items())
                },
                allow_unmanaged=allow_unmanaged,
                provenance=provenance,
            )
        )
        return cast(LifecycleReceipt | RedactedLifecycleReceipt, result)

    async def erase(
        self,
        *,
        idempotency_key: str,
        reference_time: datetime,
        history_policy: HistoryPolicy,
        provenance: dict[str, JsonValue] | None = None,
    ) -> ErasureReceipt:
        """Erase this authorized realm, including audit/data history and old receipts."""
        result = await self._mutate(
            self._intent(
                operation="erase",
                idempotency_key=idempotency_key,
                reference_time=reference_time,
                history_policy=history_policy,
                provenance=provenance,
            )
        )
        return cast(ErasureReceipt, result)

    async def get_lifecycle_receipt(self, idempotency_key: str) -> LifecycleResult | None:
        """Recover a full receipt, redacted acknowledgement, or minimal erasure tombstone."""
        key = _required_text(idempotency_key, "idempotency_key")
        await self.initialize()
        return await ProjectionStore(self._driver.client, self.group_id).receipt(
            key, _LIFECYCLE_RECEIPT
        )

    async def get_membership(self, scope: str) -> ProjectionMembership:
        """Read exact managed membership without changing graph attributes or calling models."""
        _required_text(scope, "scope")
        await self.initialize()
        members = await ProjectionStore(self._driver.client, self.group_id).membership(scope)
        return ProjectionMembership(
            node_uuids=sorted(uuid for _, kind, uuid in members if kind == "node"),
            edge_uuids=sorted(uuid for _, kind, uuid in members if kind == "edge"),
        )

    def _intent(self, **values) -> LifecycleIntent:
        values["idempotency_key"] = _required_text(values["idempotency_key"], "idempotency_key")
        values["reference_time"] = _AWARE_TIME.validate_python(values["reference_time"])
        provenance = values.get("provenance")
        values["provenance"] = _PROVENANCE.validate_python(
            provenance if provenance is not None else {}
        )
        intent = LifecycleIntent(group_id=self.group_id, **values)
        if intent.operation == "erase" and intent.history_policy is None:
            raise ValueError("Realm erasure requires an explicit history policy")
        return intent

    async def _mutate(self, intent: LifecycleIntent) -> LifecycleResult:
        digest = _intent_digest(intent.model_dump(mode="json"))
        async with self._driver.transaction():
            await self._driver.client.advisory_xact_lock(EPISODE_TABLE, self.group_id)
            store = ProjectionStore(self._driver.client, self.group_id)
            previous = await store.receipt(intent.idempotency_key, _LIFECYCLE_RECEIPT)
            if previous is not None:
                if previous.digest != digest:
                    raise KnownGraphConflictError("Lifecycle idempotency key has different intent")
                return previous
            if intent.operation == "erase":
                assert intent.history_policy is not None
                await self._delete_graph(
                    {table: None for table in [edge["name"] for edge in EDGE_DEFS] + VERTEX_TABLES}
                )
                await self._driver.client.delete_realm(self.group_id)
                await store.erase_history(intent.history_policy)
                receipt: LifecycleReceipt | ErasureReceipt = ErasureReceipt(
                    digest=digest,
                    persisted_at=datetime.now(UTC),
                    history_policy=intent.history_policy,
                )
            else:
                receipt = await self._reconcile(intent, store, digest)
            await store.save_receipt(intent.idempotency_key, receipt)
        return receipt

    async def _reconcile(
        self, intent: LifecycleIntent, store: ProjectionStore, digest: str
    ) -> LifecycleReceipt:
        assert intent.scope is not None
        members = await store.membership()
        owned = {(kind, uuid) for scope, kind, uuid in members if scope == intent.scope}
        elsewhere = {(kind, uuid) for scope, kind, uuid in members if scope != intent.scope}
        if intent.operation == "replace":
            desired = {("node", node.uuid) for node in intent.nodes} | {
                ("edge", edge.uuid) for edge in intent.edges
            }
            targets = owned - desired
        else:
            targets = {("node", uuid) for uuid in intent.node_uuids} | {
                ("edge", uuid) for uuid in intent.edge_uuids
            }
            unmanaged = targets - owned - elsewhere
            if unmanaged and not intent.allow_unmanaged:
                existing_nodes = await self.get_nodes(
                    [uuid for kind, uuid in unmanaged if kind == "node"]
                )
                existing_edges = await self.get_edges(
                    [uuid for kind, uuid in unmanaged if kind == "edge"]
                )
                if existing_nodes or existing_edges:
                    raise ValueError("Exact unmanaged removal requires allow_unmanaged=True")
            desired = owned - targets
            desired -= {("edge", uuid) for uuid in intent.dependencies.get("entity_edges", [])}
        deletable = targets - elsewhere
        nodes = sorted(uuid for kind, uuid in deletable if kind == "node")
        edges = sorted(uuid for kind, uuid in deletable if kind == "edge")
        await self._check_endpoints(intent.nodes, intent.edges, removed_nodes=set(nodes))
        plan = await self._deletion_plan(nodes, edges, intent.dependencies, elsewhere, intent.edges)
        await self._save_graph(intent.nodes, intent.edges)
        removed = await self._delete_graph(plan)
        await store.replace_membership(intent.scope, desired)
        return LifecycleReceipt(
            **{name: getattr(intent, name) for name in _ProjectionEvent.model_fields},
            operation=intent.operation,
            scope=intent.scope,
            digest=digest,
            persisted_at=datetime.now(UTC),
            node_uuids=sorted(uuid for kind, uuid in desired if kind == "node"),
            edge_uuids=sorted(uuid for kind, uuid in desired if kind == "edge"),
            removed=removed,
        )

    async def _delete_graph(self, plan: Mapping[str, Sequence[str] | None]) -> dict[str, list[str]]:
        client = self._driver.client
        removed = {}
        for table, identities in plan.items():
            rows = await client.fetch(
                f"SELECT id, payload->>'uuid' AS uuid FROM \"{table}\" WHERE realm = $1 "
                "AND ($2::text[] IS NULL OR payload->>'uuid' = ANY($2::text[]))",
                self.group_id,
                identities,
            )
            delete = client.delete_vertex if table in VERTEX_TABLES else client.delete_edge
            deleted = []
            for row in rows:
                if not await delete(table, self.group_id, str(row["id"])):
                    raise RuntimeError("Planned graph deletion was not persisted")
                if row["uuid"] is not None:
                    deleted.append(row["uuid"])
            if deleted:
                removed[table] = sorted(deleted)
        return removed

    async def _deletion_plan(
        self,
        nodes: list[str],
        edges: list[str],
        dependencies: dict[str, list[str]],
        elsewhere: set[tuple[str, str]],
        desired_edges: Sequence[EntityEdge],
    ) -> dict[str, list[str]]:
        client = self._driver.client
        plan = {table: set(identities) for table, identities in dependencies.items()}
        plan.setdefault("entity_edges", set()).update(edges)
        if plan["entity_edges"] & {uuid for kind, uuid in elsewhere if kind == "edge"}:
            raise ValueError("A dependent edge is still owned by another projection scope")
        node_rows = await client.fetch(
            "SELECT id FROM entity_nodes WHERE realm = $1 AND payload->>'uuid' = ANY($2::text[])",
            self.group_id,
            nodes,
        )
        node_ids = [row["id"] for row in node_rows]
        changing_edges = {edge.uuid: edge for edge in desired_edges}
        for definition in EDGE_DEFS:
            columns = [
                f"{side}_id" for side in ("from", "to") if definition[side] == "entity_nodes"
            ]
            if not columns or not node_ids:
                continue
            table = definition["name"]
            rows = await client.fetch(
                f"SELECT payload->>'uuid' AS uuid FROM \"{table}\" WHERE realm = $1 AND ("
                + " OR ".join(f"{column} = ANY($2::bigint[])" for column in columns)
                + ")",
                self.group_id,
                node_ids,
            )
            for row in rows:
                uuid = row["uuid"]
                moved = changing_edges.get(uuid) if table == "entity_edges" else None
                if moved and not {moved.source_node_uuid, moved.target_node_uuid} & set(nodes):
                    continue
                if uuid is None or uuid not in plan.get(table, set()):
                    raise ValueError(f"Unauthorized dependent relation in {table}")
        if node_ids:
            unknown = await client.fetch(
                "SELECT conrelid::regclass::text AS relation FROM pg_constraint "
                "WHERE confrelid = 'entity_nodes'::regclass AND contype = 'f' "
                "AND conrelid NOT IN (SELECT oid FROM pg_class WHERE relnamespace = "
                "(SELECT relnamespace FROM pg_class WHERE oid = 'entity_nodes'::regclass) "
                "AND relname = ANY($1::text[]))",
                [edge["name"] for edge in EDGE_DEFS] + ["entity_nodes_data"],
            )
            if unknown:
                raise ValueError("Unknown graph dependency family; refusing node deletion")
        plan["entity_nodes"] = set(nodes)
        return {table: sorted(plan[table]) for table in ALL_TABLES[::-1] if plan.get(table)}

    async def _check_endpoints(
        self,
        nodes: Sequence[EntityNode],
        edges: Sequence[EntityEdge],
        *,
        removed_nodes: set[str] | frozenset[str] = frozenset(),
    ) -> None:
        incoming = {node.uuid for node in nodes}
        required = {
            endpoint
            for edge in edges
            for endpoint in (edge.source_node_uuid, edge.target_node_uuid)
        } - incoming
        existing = {node.uuid for node in await self.get_nodes(sorted(required))} - removed_nodes
        missing = required - existing
        if missing:
            raise ValueError(f"Edge endpoints missing from this group: {sorted(missing)}")

    async def _save_graph(self, nodes: Sequence[EntityNode], edges: Sequence[EntityEdge]) -> None:
        for node in nodes:
            await node.save(self._driver)
        for edge in edges:
            await edge.save(self._driver)
        saved_nodes = await self.get_nodes([node.uuid for node in nodes])
        saved_edges = await self.get_edges([edge.uuid for edge in edges])
        if {node.uuid for node in saved_nodes} != {node.uuid for node in nodes} or {
            edge.uuid for edge in saved_edges
        } != {edge.uuid for edge in edges}:
            raise RuntimeError("Known-graph persistence did not cover every supplied UUID")

    async def get_receipt(self, idempotency_key: str) -> KnownGraphReceipt | None:
        """Recover the durable acknowledgement in this realm after restart or timeout."""
        key = _required_text(idempotency_key, "idempotency_key")
        return (await self.get_receipts([key])).get(key)

    async def get_receipts(self, idempotency_keys: Sequence[str]) -> dict[str, KnownGraphReceipt]:
        """Recover durable acknowledgements with one scoped graph read."""
        keys = list(
            dict.fromkeys(_required_text(key, "idempotency_key") for key in idempotency_keys)
        )
        if not keys:
            return {}
        episode_uuids = {key: self._receipt_uuid(key) for key in keys}
        await self.initialize()
        episodes = await self._driver.episode_node_ops.get_by_uuids(
            self._driver, list(episode_uuids.values()), group_id=self.group_id
        )
        stored = {episode.uuid: episode for episode in episodes}
        receipts: dict[str, KnownGraphReceipt] = {}
        for key, episode_uuid in episode_uuids.items():
            episode = stored.get(episode_uuid)
            if episode is None:
                continue
            receipt = KnownGraphReceipt.model_validate_json(episode.content)
            if (
                receipt.group_id != self.group_id
                or receipt.idempotency_key != key
                or receipt.episode_uuid != episode_uuid
            ):
                raise ValueError("Stored receipt identity does not match this request")
            receipts[key] = receipt
        return receipts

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


def _intent_digest(payload: dict) -> str:
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, ensure_ascii=False, allow_nan=False).encode("utf-8")
    ).hexdigest()


def _normalize_ids(identities: Sequence[str]) -> list[str]:
    values = [_required_text(identity, "uuid") for identity in identities]
    if len(values) != len(set(values)):
        raise ValueError("Duplicate UUID in one write")
    return sorted(values)


def _normalize_graph(
    group_id: str, nodes: Sequence[EntityNode], edges: Sequence[EntityEdge]
) -> tuple[list[EntityNode], list[EntityEdge]]:
    known_nodes = sorted(
        (EntityNode.model_validate(node.model_dump(mode="python")) for node in nodes),
        key=lambda node: node.uuid,
    )
    known_edges = sorted(
        (EntityEdge.model_validate(edge.model_dump(mode="python")) for edge in edges),
        key=lambda edge: edge.uuid,
    )
    for objects in (known_nodes, known_edges):
        _normalize_ids([item.uuid for item in objects])
        for item in objects:
            if item.group_id != group_id:
                raise ValueError("Every node and edge must belong to the projection group_id")
            _AWARE_TIME.validate_python(item.created_at)
            json.dumps(item.attributes, allow_nan=False)
            embedding = item.fact_embedding if isinstance(item, EntityEdge) else item.name_embedding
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
                _required_text(item.source_node_uuid, "source_node_uuid")
                _required_text(item.target_node_uuid, "target_node_uuid")
    return known_nodes, known_edges
