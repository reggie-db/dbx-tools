---
id: doc-185
title: >-
  2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache -
  specs/structured-browser-persistence/spec
type: specification
created_date: '2026-12-11T22:45:18Z'
updated_date: '2026-12-11T22:58:51Z'
---
> Imported supporting material for [TASK-14](../../../../../../tasks/task-14%20-%202026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines when browser-held application state uses filesystem-backed structured records, how existing values migrate, and when direct scalar Web Storage remains the simpler contract.

## ADDED Requirements

### Requirement: Versioned structured state uses filesystem records

Versioned objects or collections that require schema validation, corruption cleanup, or record lifecycle operations SHALL be stored as files through the browser-storage filesystem rather than through direct key/value reads and writes.

#### Scenario: Structured UI records persist as files

- **WHEN** the application saves data-table state, Mastra active runs, Mastra open-thread tabs, browser transcripts, or demo comparison panes
- **THEN** it writes a versioned structured record to a namespaced filesystem path and validates that record when restoring it

#### Scenario: Structured record is malformed

- **WHEN** a persisted structured record fails its owning schema
- **THEN** the application removes that file, uses the feature's existing safe fallback, and remains interactive

#### Scenario: Structured record becomes empty

- **WHEN** the owning feature has no remaining records to persist
- **THEN** it removes the corresponding file instead of retaining an empty or stale payload unless the feature's schema requires an explicit empty record

### Requirement: Existing structured browser data migrates once

The first read of each migrated structured record SHALL preserve valid data from its previous browser-storage key by validating it, writing the filesystem record, and removing the legacy key only after the new write succeeds.

#### Scenario: Valid legacy value exists

- **GIVEN** no filesystem record exists and the legacy key contains a valid structured value
- **WHEN** the application restores that feature's state
- **THEN** it returns the legacy value, writes the equivalent filesystem record, and removes the legacy key after the file write succeeds

#### Scenario: Legacy value is invalid

- **GIVEN** no filesystem record exists and the legacy key contains malformed or schema-invalid data
- **WHEN** the application restores that feature's state
- **THEN** it removes the invalid legacy value, uses the safe fallback, and does not create an invalid filesystem record

#### Scenario: Filesystem migration write fails

- **GIVEN** the legacy value is valid but the filesystem write cannot complete
- **WHEN** migration runs
- **THEN** the application may use the validated value for the current session but retains the legacy key for a later migration attempt

### Requirement: Simple scalar preferences remain direct

Single scalar values that need synchronous startup access and no record lifecycle SHALL continue using direct best-effort Web Storage when filesystem semantics would add asynchronous state restoration without a corresponding reliability benefit.

#### Scenario: Scalar browser preferences

- **WHEN** the application persists a selected model, active thread identifier, sidebar flag, panel size, debug capture identifier, demo viewer identity, or similar scalar preference
- **THEN** it uses the direct browser-storage helper and does not create a filesystem record

#### Scenario: Generic scalar state hook

- **WHEN** a component uses the generic stored-state hook for a string or caller-serialized scalar value
- **THEN** the hook preserves its direct best-effort storage behavior

### Requirement: Browser persistence remains best effort

Structured filesystem persistence SHALL not make browser storage availability a prerequisite for using the associated UI feature.

#### Scenario: Browser storage is unavailable

- **WHEN** privacy settings, server rendering, or storage failures make the configured filesystem unavailable
- **THEN** the feature continues with its in-memory or default state and does not fail rendering or interaction
