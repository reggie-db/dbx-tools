"""Transactional storage owned by the known-graph lifecycle, not graph payloads."""

from __future__ import annotations

import hashlib
from typing import Literal, TypeAlias, TypeVar

from post_graph import AsyncPostGraph
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, TypeAdapter

LifecycleOperation: TypeAlias = Literal["replace", "remove", "erase"]
HistoryPolicy: TypeAlias = Literal["purge", "retain-digests"]


class ProjectionRecord(BaseModel):
    """Validation policy shared by persisted projection contracts."""

    model_config = ConfigDict(extra="forbid", frozen=True)


class ReceiptMetadata(ProjectionRecord):
    """Digest and persistence time shared by ingestion and lifecycle acknowledgements."""

    digest: str = Field(description="SHA-256 of the entire normalized intent.")
    persisted_at: AwareDatetime = Field(description="Time the acknowledgement was constructed.")


class LifecycleContract(ProjectionRecord):
    """One version and operation discriminator for lifecycle intents and receipts."""

    kind: Literal["dbx-tools-graphiti/lifecycle/v1"] = Field(
        default="dbx-tools-graphiti/lifecycle/v1", description="Lifecycle contract version."
    )
    operation: LifecycleOperation = Field(description="Requested or committed lifecycle mutation.")


class LifecycleAcknowledgement(LifecycleContract, ReceiptMetadata):
    """Minimal versioned acknowledgement retained after redaction or erasure."""


class RedactedLifecycleReceipt(LifecycleAcknowledgement):
    """Only operation metadata and its digest survive a retain-digests erasure."""

    status: Literal["redacted"] = Field(default="redacted", description="Payload was erased.")


class ErasureReceipt(LifecycleAcknowledgement):
    """Non-sensitive tombstone stored independently of realm-local rows."""

    operation: Literal["erase"] = Field(default="erase", description="Realm erasure.")
    status: Literal["erased"] = Field(default="erased", description="Realm erasure committed.")
    history_policy: HistoryPolicy = Field(
        description="How prior reconciliation history was removed or redacted."
    )


_Receipt = TypeVar("_Receipt", bound=LifecycleAcknowledgement)


def identity_digest(value: str) -> str:
    """Avoid retaining free-form realm names and event keys in tombstones."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


async def provision_projection_control(client: AsyncPostGraph) -> None:
    """Called only inside the coordinated PostGraph provisioning transaction."""
    await client.execute("""
        CREATE TABLE IF NOT EXISTS graphiti_projection_membership (
            realm TEXT NOT NULL,
            scope TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('node', 'edge')),
            object_uuid TEXT NOT NULL,
            PRIMARY KEY (realm, scope, kind, object_uuid)
        )
    """)
    await client.execute("""
        CREATE INDEX IF NOT EXISTS graphiti_projection_membership_object
        ON graphiti_projection_membership (realm, kind, object_uuid)
    """)
    for table in ("graphiti_projection_receipts", "graphiti_erasure_tombstones"):
        await client.execute(f"""
            CREATE TABLE IF NOT EXISTS {table} (
                realm_digest TEXT NOT NULL,
                key_digest TEXT NOT NULL,
                receipt JSONB NOT NULL,
                PRIMARY KEY (realm_digest, key_digest)
            )
        """)


class ProjectionStore:
    """Control persistence on the projection driver's current transaction client."""

    def __init__(self, client: AsyncPostGraph, realm: str) -> None:
        self.client = client
        self.realm = realm
        self.realm_digest = identity_digest(realm)

    async def membership(self, scope: str | None = None) -> set[tuple[str, str, str]]:
        """Return scope/kind/UUID triples; never modify caller attributes."""
        rows = await self.client.fetch(
            "SELECT scope, kind, object_uuid FROM graphiti_projection_membership "
            "WHERE realm = $1 AND ($2::text IS NULL OR scope = $2)",
            self.realm,
            scope,
        )
        return {(row["scope"], row["kind"], row["object_uuid"]) for row in rows}

    async def replace_membership(self, scope: str, desired: set[tuple[str, str]]) -> None:
        """Replace a scope's membership using the caller-owned transaction."""
        await self.client.execute(
            "DELETE FROM graphiti_projection_membership WHERE realm = $1 AND scope = $2",
            self.realm,
            scope,
        )
        for kind, object_uuid in sorted(desired):
            await self.client.execute(
                "INSERT INTO graphiti_projection_membership VALUES ($1, $2, $3, $4)",
                self.realm,
                scope,
                kind,
                object_uuid,
            )

    async def receipt(self, key: str, adapter: TypeAdapter[_Receipt]) -> _Receipt | None:
        """Validate a saved lifecycle receipt or erasure tombstone for the key."""
        rows = await self.client.fetch(
            "SELECT receipt FROM graphiti_projection_receipts "
            "WHERE realm_digest = $1 AND key_digest = $2 UNION ALL "
            "SELECT receipt FROM graphiti_erasure_tombstones "
            "WHERE realm_digest = $1 AND key_digest = $2",
            self.realm_digest,
            identity_digest(key),
        )
        if not rows:
            return None
        value = rows[0]["receipt"]
        return (
            adapter.validate_json(value)
            if isinstance(value, str)
            else adapter.validate_python(value)
        )

    async def save_receipt(self, key: str, receipt: LifecycleAcknowledgement) -> None:
        """Persist an acknowledgement in its lifecycle or erasure receipt table."""
        table = (
            "graphiti_erasure_tombstones"
            if isinstance(receipt, ErasureReceipt)
            else "graphiti_projection_receipts"
        )
        await self.client.execute(
            f"INSERT INTO {table} VALUES ($1, $2, $3::jsonb)",
            self.realm_digest,
            identity_digest(key),
            receipt.model_dump_json(),
        )

    async def erase_history(self, policy: HistoryPolicy) -> None:
        """Purge realm history or retain only the receipt reconciliation digests."""
        for table in ("graphiti_projection_receipts", "graphiti_erasure_tombstones"):
            if policy == "purge":
                await self.client.execute(
                    f"DELETE FROM {table} WHERE realm_digest = $1", self.realm_digest
                )
            elif table == "graphiti_projection_receipts":
                await self.client.execute(
                    f"""UPDATE {table} SET receipt = jsonb_build_object(
                        'kind', receipt->'kind', 'operation', receipt->'operation',
                        'digest', receipt->'digest', 'persisted_at', receipt->'persisted_at',
                        'status', 'redacted'
                    ) WHERE realm_digest = $1""",
                    self.realm_digest,
                )
