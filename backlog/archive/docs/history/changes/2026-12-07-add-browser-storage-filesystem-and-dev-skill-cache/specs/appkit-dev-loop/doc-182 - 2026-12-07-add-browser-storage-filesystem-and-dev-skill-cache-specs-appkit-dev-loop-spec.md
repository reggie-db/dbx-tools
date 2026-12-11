---
id: doc-182
title: >-
  2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache -
  specs/appkit-dev-loop/spec
type: specification
created_date: '2026-12-11T22:45:16Z'
updated_date: '2026-12-11T22:58:50Z'
---
> Imported supporting material for [TASK-14](../../../../../../tasks/task-14%20-%202026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## ADDED Requirements

### Requirement: Development skill file caches survive backend restarts

During local development, workspace-skill path lists and cacheable filesystem read values SHALL be recoverable from project-scoped disk persistence after a backend restart, subject to the existing freshness and invalidation policy.

#### Scenario: Restart with a warm skill cache

- **GIVEN** a development app previously cached a valid skill path list and the filesystem reads needed to load those skills
- **WHEN** the backend restarts before those entries expire
- **THEN** the next request restores those values from local project cache without repeating the corresponding remote filesystem reads

#### Scenario: In-process search index after restart

- **GIVEN** skill file values are restored after a development restart
- **WHEN** the installed skill processor performs its first search in the new process
- **THEN** it may rebuild its process-local search index from the restored file values without claiming that the index itself was persisted

#### Scenario: Persisted entry is stale or missing

- **WHEN** a development skill cache entry is expired, invalidated, or absent
- **THEN** the owning loader reads the current source, returns a fresh value, and updates both the in-process and disk-backed cache levels

### Requirement: Development skill persistence preserves cache value types

Filesystem cache values written to disk SHALL use a validated versioned representation that restores binary file content, timestamps, directory entries, strings, and booleans to their portable filesystem types.

#### Scenario: Binary skill file survives restart

- **WHEN** a cached binary file value is written before a restart and restored afterward
- **THEN** the restored value is a byte array with the original bytes rather than a plain JSON object

#### Scenario: File stat survives restart

- **WHEN** cached file metadata containing timestamps is written before a restart and restored afterward
- **THEN** the restored timestamps are date values with the original instants rather than strings

#### Scenario: Persisted value is malformed

- **WHEN** a disk cache entry fails the persisted cache-value schema or version check
- **THEN** the entry is discarded and the owning loader retrieves the value from the source

### Requirement: Skill disk persistence is development-only and isolated

Skill filesystem values SHALL remain memory-only outside development, and development disk keys SHALL isolate projects and authorization scopes without storing credentials or reusable filesystem client objects.

#### Scenario: Production app starts

- **WHEN** an AppKit app starts outside development mode with the default files-cache configuration
- **THEN** workspace-skill cache values are retained only in process memory and no development skill cache is written to local disk

#### Scenario: Two authorization scopes share a development machine

- **WHEN** two users or workspaces resolve the same logical skill cache key
- **THEN** each scope reads only its own persisted value

#### Scenario: Backend source is retained

- **WHEN** the development cache persists skill filesystem values
- **THEN** it does not serialize access tokens, workspace clients, filesystem adapter instances, request context, or other live authorization objects

#### Scenario: Development cache persistence fails

- **WHEN** the local disk cache is unavailable or cannot serialize a value
- **THEN** skill discovery continues through the existing in-memory cache and source loader, and shutdown reports but does not hide a persistence flush failure
