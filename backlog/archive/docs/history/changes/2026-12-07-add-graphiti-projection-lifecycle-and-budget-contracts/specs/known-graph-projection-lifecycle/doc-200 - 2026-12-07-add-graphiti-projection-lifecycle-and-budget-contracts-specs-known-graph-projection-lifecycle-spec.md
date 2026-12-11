---
id: doc-200
title: >-
  2026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts -
  specs/known-graph-projection-lifecycle/spec
type: specification
created_date: '2026-12-11T22:45:28Z'
updated_date: '2026-12-11T22:58:55Z'
---
> Imported supporting material for [TASK-16](../../../../../../tasks/task-16%20-%202026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Provide deterministic lifecycle mutations for canonical graph projections so callers can replace, remove, and erase owned graph state without bypassing realm isolation, dependency safety, or durable reconciliation.

## ADDED Requirements

### Requirement: Authoritative replacement has an explicit ownership scope
The system SHALL replace the complete membership of one caller-supplied projection scope within one explicit realm. Objects outside that scope MUST remain unchanged, and omitting an object SHALL remove only that scope's ownership before physical deletion is considered.

#### Scenario: Replace one projected set
- **WHEN** a caller replaces projection scope `inventory/current` with a complete desired node and edge set
- **THEN** the scope's stored membership exactly matches that set and unrelated scopes in the same realm remain unchanged

#### Scenario: Shared object remains owned
- **WHEN** an omitted object is still a member of another projection scope in the realm
- **THEN** the system removes the requesting scope's membership but retains the physical object

### Requirement: Replacement validates the complete desired graph before mutation
The system MUST validate identities, realm membership, timestamps, payloads, duplicate IDs, and edge endpoints before changing stored graph or membership state. An invalid desired set SHALL leave the previous projection state and receipts unchanged.

#### Scenario: Desired edge has a missing endpoint
- **WHEN** a replacement contains an edge whose endpoint is neither in the desired node set nor already retained in the realm
- **THEN** the replacement fails before mutation and the prior projected set remains readable

### Requirement: Removal preserves graph dependency integrity
The system SHALL remove explicitly targeted owned edges before nodes and MUST NOT leave surviving edges that reference deleted nodes. A node removal with a dependent edge outside the authorized mutation scope SHALL fail unless the caller explicitly authorizes that dependent edge's removal.

#### Scenario: Remove an owned node and its owned edges
- **WHEN** a caller removes a node and authorizes every dependent edge owned by the same projection scope
- **THEN** the dependent edges are deleted before the node and no dangling endpoint remains

#### Scenario: Dependent edge belongs outside the mutation scope
- **WHEN** a caller requests node removal but a surviving edge outside the authorized scope references that node
- **THEN** the operation fails without deleting the node or any edge

### Requirement: Lifecycle mutations are atomic and serialized per realm
The system SHALL commit graph changes, projection membership changes, and the lifecycle receipt in one database transaction. Cooperating lifecycle mutations and known-graph upserts for the same realm MUST share one cross-process serialization boundary, while different realms remain independent.

#### Scenario: Replacement races an upsert in the same realm
- **WHEN** independent processes start a replacement and a known-graph upsert for the same realm concurrently
- **THEN** one complete operation commits before the other observes or changes realm state

#### Scenario: Mutation fails after deleting an edge
- **WHEN** a lifecycle mutation fails after an intermediate database statement
- **THEN** graph objects, memberships, and receipts roll back to their pre-operation state

### Requirement: Lifecycle receipts are deterministic and recoverable
Each replacement, removal, and erasure SHALL accept a stable idempotency key and complete normalized intent, then return a durable receipt. Replaying identical intent MUST return the original receipt; changed intent under the same key MUST fail without mutation.

#### Scenario: Acknowledgement is lost after commit
- **WHEN** a connection fails after a lifecycle mutation commits but before the caller receives its acknowledgement
- **THEN** the caller can recover the receipt by key or retry the identical intent without applying the mutation twice

#### Scenario: Idempotency key is reused with changed intent
- **WHEN** a caller reuses a lifecycle idempotency key with different target IDs, desired membership, policy, or provenance
- **THEN** the system reports a conflict and preserves the previously committed state

### Requirement: Realm erasure is explicit, complete, and policy driven
The system SHALL require an explicit authorized realm and receipt-history policy for erasure. Successful erasure MUST remove graph objects, memberships, model-derived graph records, and realm-local receipts in dependency-safe order without affecting another realm.

#### Scenario: Erase one realm
- **WHEN** an authorized caller erases a realm with a valid receipt-history policy
- **THEN** no graph, membership, episode, community, or realm-local receipt record from that realm remains and other realms are unchanged

#### Scenario: Receipt-history policy is omitted
- **WHEN** a caller requests realm erasure without selecting the required history policy
- **THEN** the system rejects the request before deleting data

### Requirement: Erasure retains a non-sensitive reconciliation tombstone
The system SHALL persist the successful erasure operation's minimal tombstone outside the erased realm so ambiguous completion can be reconciled. The tombstone MUST identify the operation and policy but MUST NOT retain erased payloads, evidence content, embeddings, or object attributes.

#### Scenario: Erasure response is lost
- **WHEN** realm erasure commits and the response is lost
- **THEN** the caller can recover the external tombstone and determine that the realm was erased without restoring its deleted content

#### Scenario: Prior receipt history is purged
- **WHEN** the selected policy purges earlier lifecycle and ingestion receipt history
- **THEN** earlier receipts are removed while the current minimal erasure tombstone remains available for reconciliation

### Requirement: Lifecycle operations remain model free
Projection replacement, removal, erasure, receipt recovery, and exact membership reconciliation SHALL NOT discover models or invoke extraction, embeddings, or reranking. Existing model-free upsert and exact/full-text read behavior MUST remain available without a model-request accountant.

#### Scenario: Lifecycle mutation uses a direct driver
- **WHEN** a caller performs a lifecycle mutation through an authenticated direct graph driver with no model profile
- **THEN** the mutation completes without constructing a Graphiti model client or making a paid model request
