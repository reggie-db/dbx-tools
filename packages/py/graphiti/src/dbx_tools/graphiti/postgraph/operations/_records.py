"""Translate PostGraph records to Graphiti values."""

from typing import TYPE_CHECKING, Any, TypeVar

from graphiti_core.driver.query_executor import QueryExecutor
from graphiti_core.edges import EntityEdge
from graphiti_core.nodes import EntityNode

if TYPE_CHECKING:
    from .entity_edge_ops import PGEntityEdgeOperations
    from .entity_node_ops import PGEntityNodeOperations

_Entity = TypeVar("_Entity", EntityNode, EntityEdge)


def bulk_entity(model: type[_Entity], record: _Entity | dict[str, Any]) -> _Entity:
    """Restore the custom attributes Graphiti flattens into bulk query parameters."""
    if not isinstance(record, dict):
        return record
    fields = {key: value for key, value in record.items() if key in model.model_fields}
    extra = {key: value for key, value in record.items() if key not in model.model_fields}
    fields["attributes"] = {**(fields.get("attributes") or {}), **extra}
    return model.model_validate(fields)


async def update_existing(
    operations: "PGEntityNodeOperations | PGEntityEdgeOperations",
    executor: QueryExecutor,
    records: list[_Entity],
) -> None:
    """Graphiti updates may only modify records already present in the same group."""
    by_group: dict[str, list[str]] = {}
    for record in records:
        by_group.setdefault(record.group_id, []).append(record.uuid)
    existing = set()
    for group_id, uuids in by_group.items():
        found = await operations.get_by_uuids(executor, uuids, group_id=group_id)
        existing.update((item.group_id, item.uuid) for item in found)
    for record in records:
        if (record.group_id, record.uuid) in existing:
            await operations.save(executor, record)


def parse_node_embedding(value: Any) -> list[float] | None:
    """Read a node embedding from a native vector or Postgres text."""
    if value is None or isinstance(value, list):
        return value
    if isinstance(value, str):
        cleaned = value.strip("[]")
        return [float(x) for x in cleaned.split(",")] if cleaned else None
    return list(value)
