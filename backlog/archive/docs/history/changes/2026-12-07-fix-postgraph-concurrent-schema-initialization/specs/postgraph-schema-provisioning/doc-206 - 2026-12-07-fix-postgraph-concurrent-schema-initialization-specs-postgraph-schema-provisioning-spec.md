---
id: doc-206
title: >-
  2026-12-07-fix-postgraph-concurrent-schema-initialization -
  specs/postgraph-schema-provisioning/spec
type: specification
created_date: '2026-12-11T22:45:33Z'
updated_date: '2026-12-11T22:58:57Z'
---
> Imported supporting material for [TASK-17](../../../../../../tasks/task-17%20-%202026-12-07-fix-postgraph-concurrent-schema-initialization.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Allow independent Graphiti workers to provision a shared PostGraph schema safely without consumer-owned locks, lost graph data, or incomplete trigger definitions.

## ADDED Requirements

### Requirement: Shared schema provisioning is cross-process safe
The system SHALL coordinate cooperating provisioners targeting the same physical database and effective schema across independent processes. Graph realm or tenant identifiers MUST NOT split this coordination when the underlying schema objects are shared.

#### Scenario: Different realms share one schema
- **WHEN** two independent processes provision different graph realms in the same database schema concurrently
- **THEN** their dependent schema mutations are serialized and both return with valid tables, functions, triggers, and indices

#### Scenario: Separate schemas remain independent
- **WHEN** two provisioners target different effective schemas in the same database
- **THEN** the provisioning coordination does not require either to wait for the other's schema-specific lock

### Requirement: Coordination protects dependent database mutations
The system SHALL retain ownership of its database coordination for every dependent schema mutation and SHALL prevent a successful provisioner from leaving a cascade trigger without its required function. Pooling or search-path configuration MUST NOT move protected mutations outside their coordinated connection scope.

#### Scenario: Trigger creation overlaps another provisioner
- **WHEN** a second provisioner arrives between another provisioner's dependent function and trigger operations
- **THEN** it cannot remove that function before the first provisioner completes its protected mutation sequence

#### Scenario: A pooled connection is used
- **WHEN** provisioning runs through a connection pool with a configured effective schema
- **THEN** lock ownership and protected statements apply to the same target and retain the required physical connection affinity

### Requirement: Provisioning preserves existing graph content
The system SHALL make repeated successful provisioning idempotent for graph data and ingestion receipts. Provisioning MUST NOT clear realms, recreate populated schemas, or invalidate existing graph identities to recover from an initialization failure.

#### Scenario: Provision an existing graph
- **WHEN** provisioning is repeated over a schema containing nodes, edges, and completion receipts
- **THEN** those graph records and receipts retain their original identities and payloads and the resulting trigger definitions remain usable

### Requirement: Failed provisioning releases coordination safely
The system SHALL release coordination after failure, cancellation, timeout, or connection loss. It SHALL report provisioning failure rather than successful readiness when required schema objects are incomplete, and a later authorized attempt SHALL be able to reconcile the schema without deleting graph content.

#### Scenario: Provisioner is cancelled while holding coordination
- **WHEN** a provisioner is cancelled after acquiring coordination but before finishing dependent DDL
- **THEN** it does not report readiness, its protected transaction is rolled back where supported, and another authorized provisioner can acquire coordination and finish

#### Scenario: Provisioner is cancelled while waiting
- **WHEN** a caller cancels while another provisioner holds the target's coordination
- **THEN** the waiting caller exits without claiming readiness or leaving an acquired lock or connection behind

### Requirement: Connection initialization remains separate from provisioning
The system SHALL preserve connection-only initialization and lazy connection behavior without implicit schema provisioning or model discovery. Explicit provisioning SHALL remain the authorized operation that requires schema-changing privileges.

#### Scenario: Initialize a restricted graph reader
- **WHEN** a caller with connection and graph-read privileges initializes a driver or deterministic projection
- **THEN** initialization does not perform schema DDL, discover models, invoke embeddings, or require provisioning privileges
