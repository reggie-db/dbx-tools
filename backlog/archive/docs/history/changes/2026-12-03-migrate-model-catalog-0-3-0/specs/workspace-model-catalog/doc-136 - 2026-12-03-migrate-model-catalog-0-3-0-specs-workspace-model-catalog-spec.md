---
id: doc-136
title: 2026-12-03-migrate-model-catalog-0-3-0 - specs/workspace-model-catalog/spec
type: specification
created_date: '2026-12-11T22:44:42Z'
updated_date: '2026-12-11T22:58:37Z'
---
> Imported supporting material for [TASK-8](../../../../../../tasks/task-8%20-%202026-12-03-migrate-model-catalog-0-3-0.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines how dbx-tools combines published model metadata with the caller's accessible Databricks Serving Endpoints while preserving reliable discovery and dbx-tools-specific selection policy.

## ADDED Requirements

### Requirement: Model discovery uses one effective catalog
The system SHALL obtain published model records and accessible workspace endpoints through one effective catalog whose workspace values override matching public values without discarding public metadata that the workspace omits.

#### Scenario: Accessible public model
- **GIVEN** the workspace lists an endpoint that exactly matches a published model identity
- **WHEN** dbx-tools discovers models for that workspace
- **THEN** the discovered model uses the invocable endpoint name and workspace-provided fields
- **AND** retains published capabilities, limits, pricing, lifecycle, and rankings for fields the workspace did not provide

#### Scenario: Accessible unpublished endpoint
- **GIVEN** the workspace lists an endpoint whose task maps to a supported catalog type but no public identity matches
- **WHEN** dbx-tools discovers models
- **THEN** the endpoint is available as a sparse model record without invented provider, lifecycle, limit, or pricing facts

#### Scenario: Unmapped custom endpoint
- **GIVEN** the workspace lists an endpoint with no task or an unsupported task
- **WHEN** dbx-tools discovers models
- **THEN** the endpoint remains identifiable as accessible workspace state
- **AND** is not presented as a searchable chat or embedding record with an invented type

### Requirement: Catalog matching preserves unknown capability state
The system SHALL use exact catalog identity matching for public enrichment and SHALL preserve an absent workspace or published capability as unknown rather than converting it to false.

#### Scenario: Workspace omits function-calling metadata
- **GIVEN** an endpoint does not report function-calling support and its matched public record does not document tool support
- **WHEN** the endpoint summary is produced
- **THEN** tool support remains unspecified
- **AND** any dbx-tools family fallback is applied only as explicit selection policy, not as catalog fact

#### Scenario: Alias matches a published identity
- **GIVEN** an endpoint name, served entity, foundation model, external model, or model-service identity exactly matches a published identity after catalog normalization
- **WHEN** the effective catalog is built
- **THEN** the endpoint is enriched from that public record without fuzzy matching

### Requirement: Workspace catalog refresh is principal-safe and resilient
The system SHALL scope persisted workspace overlays by workspace and principal, coalesce concurrent refreshes, and serve a safe fallback when a refresh fails.

#### Scenario: Successful repeated reads
- **GIVEN** a workspace and principal have a current cached overlay
- **WHEN** multiple callers read the catalog before its refresh interval expires
- **THEN** they receive the cached effective catalog without duplicate workspace listings

#### Scenario: Refresh fails after a successful load
- **GIVEN** a last known-good overlay remains within its stale retention period
- **WHEN** a workspace refresh fails
- **THEN** callers receive the stale overlay with failure status instead of a thrown discovery error

#### Scenario: Initial workspace refresh fails
- **GIVEN** no cached workspace overlay exists
- **WHEN** the initial workspace refresh fails
- **THEN** callers can still use the published catalog
- **AND** no model is claimed accessible without workspace evidence

### Requirement: dbx-tools selection policy remains distinct from catalog ownership
The system SHALL apply fuzzy search, model classes, optimization preferences, protocol routing, learned reasoning, and embedding-dimension probes after catalog discovery without recreating catalog transport, normalization, joining, or cache policy.

#### Scenario: Human model query
- **GIVEN** an effective catalog contains several accessible chat endpoints
- **WHEN** a caller searches using a loose human name or model class
- **THEN** dbx-tools ranks the eligible endpoints using its fuzzy and class-selection policy
- **AND** returns an invocable workspace endpoint

#### Scenario: Embedding dimension requested
- **GIVEN** the effective catalog includes embedding endpoints and the caller requests dimension enrichment
- **WHEN** dbx-tools prepares endpoint summaries
- **THEN** dbx-tools may probe the endpoints to measure dimensions
- **AND** a failed probe leaves dimension unspecified without failing catalog discovery

### Requirement: Catalog lifecycle is asynchronous and explicit
The system SHALL complete catalog loading before exposing operations that require catalog records and SHALL provide explicit refresh, eviction, and close behavior for owned catalog clients.

#### Scenario: Consumer requests catalog metadata
- **WHEN** a consumer requests limits, pricing, capabilities, reasoning policy, or a direct catalog record
- **THEN** the required catalog client has completed loading before the metadata is read

#### Scenario: Consumer invalidates workspace discovery
- **WHEN** a caller requests a model-catalog refresh or eviction
- **THEN** the operation affects the catalog-owned workspace overlay for the intended workspace and principal
- **AND** does not clear unrelated principals' overlays unless an all-workspaces eviction is explicitly requested
