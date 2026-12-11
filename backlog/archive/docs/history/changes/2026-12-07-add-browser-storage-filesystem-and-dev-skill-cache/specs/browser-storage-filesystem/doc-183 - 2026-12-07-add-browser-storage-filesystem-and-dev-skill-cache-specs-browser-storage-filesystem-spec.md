---
id: doc-183
title: >-
  2026-12-07-add-browser-storage-filesystem-and-dev-skill-cache -
  specs/browser-storage-filesystem/spec
type: specification
created_date: '2026-12-11T22:45:16Z'
updated_date: '2026-12-11T22:58:50Z'
---
> Imported supporting material for [TASK-14](../../../../../../tasks/task-14%20-%202026-12-07-add-browser-storage-filesystem-and-dev-skill-cache.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Provides the portable dbx-tools filesystem contract over browser Web Storage so local- and session-scoped data can use rooted file and directory semantics without a separate storage interface.

## ADDED Requirements

### Requirement: Web Storage implements the portable filesystem contract

The system SHALL expose local or session Web Storage through the existing portable filesystem operations for text, binary files, directories, metadata, copy, move, append, and removal.

#### Scenario: Persist text and binary files

- **WHEN** a caller writes text and binary content through a Web Storage-backed filesystem and creates a new filesystem instance over the same storage namespace
- **THEN** both files can be read with their original bytes and are listed with file metadata

#### Scenario: Persist empty directories

- **WHEN** a caller creates an empty directory and recreates the filesystem instance over the same storage namespace
- **THEN** the empty directory still exists and is listed as a directory

### Requirement: Storage ownership is injected and isolated

The filesystem SHALL operate on caller-supplied Web Storage and SHALL isolate every entry beneath its configured namespace without reading, changing, or deleting unrelated storage keys.

#### Scenario: Local and session stores remain distinct

- **WHEN** two filesystem instances use the same root and namespace but receive different local- and session-scoped storage objects
- **THEN** files written through one instance are not visible through the other

#### Scenario: Unrelated browser data is preserved

- **GIVEN** the storage object contains keys outside the filesystem namespace
- **WHEN** filesystem directories and files are created, moved, or recursively deleted
- **THEN** every unrelated key and value remains unchanged

#### Scenario: Construct without a browser global

- **WHEN** a caller constructs the filesystem in a server-rendering or test environment and supplies a compatible storage object
- **THEN** construction and file operations do not require `window`, `localStorage`, or `sessionStorage` globals

### Requirement: Browser storage scope is selectable

The browser resolver SHALL accept local, session, or automatic storage selection without making a browser global mandatory.

#### Scenario: Explicit local or session selection

- **WHEN** a caller selects local or session storage and that storage is accessible
- **THEN** the resolver returns a filesystem isolated to the selected storage scope

#### Scenario: Automatic selection falls back to session storage

- **GIVEN** local storage access is unavailable or denied and session storage is accessible
- **WHEN** a caller selects automatic storage
- **THEN** the resolver returns the session-backed filesystem

#### Scenario: Automatic selection prefers local storage

- **GIVEN** both local and session storage are accessible
- **WHEN** a caller selects automatic storage
- **THEN** the resolver returns the local-backed filesystem

#### Scenario: No browser storage exists

- **WHEN** automatic selection runs during server rendering or both browser stores are unavailable
- **THEN** the resolver returns unavailable without throwing

### Requirement: Storage changes are visible across instances

Each filesystem operation SHALL read current storage state so separate instances over the same namespace observe completed writes and removals without process-local synchronization.

#### Scenario: Another tab changes a file

- **GIVEN** two filesystem instances share one storage object and namespace
- **WHEN** one instance writes or removes a file
- **THEN** the next read, stat, existence check, or listing from the other instance reflects that change

### Requirement: Browser storage failures use filesystem errors

Unavailable, denied, malformed, or quota-exhausted storage operations SHALL fail with portable filesystem errors and SHALL not expose raw DOM exceptions as the public contract.

#### Scenario: Storage access is denied

- **WHEN** the supplied storage throws while reading or enumerating entries
- **THEN** the filesystem operation rejects with a normalized I/O or permission filesystem error

#### Scenario: Storage quota is exhausted

- **WHEN** the supplied storage rejects a file write because its quota is full
- **THEN** the write rejects with a normalized filesystem error and previously committed file content remains readable

#### Scenario: Stored entry is malformed

- **WHEN** a namespaced storage entry cannot be decoded as a filesystem record
- **THEN** the affected operation rejects with a normalized filesystem error instead of returning corrupted content
