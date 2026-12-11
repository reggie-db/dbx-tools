---
id: doc-194
title: 2026-12-07-add-embedded-presentations - specs/presentation-storage/spec
type: specification
created_date: '2026-12-11T22:45:24Z'
updated_date: '2026-12-11T22:58:54Z'
---
> Imported supporting material for [TASK-15](../../../../../../tasks/task-15%20-%202026-12-07-add-embedded-presentations.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Persist presentation content through host-provided filesystems with caller isolation, safe concurrent edits, and recovery, without introducing a presentation-specific account or sharing service.

## ADDED Requirements

### Requirement: Use the host filesystem as the persistence boundary

The system SHALL persist presentation documents, brand snapshots, layout/component packs, asset bytes, and export artifacts through the existing rooted filesystem abstraction. Filesystem selection and root authorization SHALL be host-owned, with no required working directory, local deck tree, or implicit local-disk fallback.

#### Scenario: Change the configured backend
- **WHEN** equivalent filesystem roots are provided by memory, local disk, or a supported remote adapter
- **THEN** create, reopen, edit, asset access, and export-artifact persistence use the same presentation API
- **AND** presentation content is not additionally written to an unconfigured local deck folder

#### Scenario: Missing or read-only storage
- **WHEN** a mutation is requested without a writable authorized filesystem
- **THEN** it fails explicitly before publication
- **AND** the system does not silently create another storage location

### Requirement: Authorize all presentation resources through the host

The system SHALL derive caller identity and authorized resource scope from the host request context, not tool arguments or client-supplied user identifiers. Every document, thumbnail, asset, preview, workflow-status, and download request SHALL enforce that scope, including requests made through MCP Apps.

#### Scenario: Another caller guesses an identifier
- **WHEN** a caller requests a deck, asset, or export outside their authorized scope
- **THEN** access is denied without returning the other caller's content or storage path

#### Scenario: Attempted path escape
- **WHEN** input includes parent traversal, a symlink escape, or a host-local asset path outside the configured root
- **THEN** the operation is rejected before the unauthorized read or write

### Requirement: Writes are revision-checked and retry-safe

The system SHALL require a current base revision for mutations and SHALL serialize acceptance against the same document across browser and agent callers. A stale write SHALL return a conflict, not silently replace newer content. Retrying an accepted request with the same idempotency identifier and payload SHALL return the original outcome without duplicating changes.

#### Scenario: Two tabs edit the same base
- **WHEN** two tabs submit different mutations against the same revision
- **THEN** only one is accepted against that base
- **AND** the other tab receives the current revision and preserves its unsaved edit for explicit reconciliation

#### Scenario: Response is lost after commit
- **WHEN** a caller retries an already committed request with the same identifier and payload
- **THEN** the saved revision and original result are returned without creating another revision

#### Scenario: Reuse an identifier with different content
- **WHEN** the same idempotency identifier is sent with a different payload
- **THEN** the request is rejected rather than treated as the previous accepted edit

### Requirement: Writer topology is explicit

The system SHALL support a declared single-writer host or configured shared write coordination. It SHALL NOT claim cross-instance safety from process-local locks or generic filesystem moves. A multi-writer deployment without supported shared coordination SHALL fail configuration validation.

#### Scenario: Multiple application instances share one root
- **WHEN** two configured writer instances target the same presentation scope using shared coordination
- **THEN** their conflicting mutations cannot both commit against the same base revision

#### Scenario: Unsupported deployment mode
- **WHEN** a host declares multiple writers but provides only process-local coordination
- **THEN** startup rejects the write configuration with an actionable error

### Requirement: Durable metadata uses host-provided transactional coordination

The system SHALL use host-provided Postgres for durable revision heads, idempotency outcomes, and publication coordination while retaining content bytes in the configured filesystem. Volatile test or demo mode SHALL be explicit and SHALL NOT claim restart durability. Missing durable coordination SHALL NOT cause an implicit disk or memory fallback.

#### Scenario: Commit through two host instances
- **WHEN** two application instances submit the same accepted request using the same authorized scope and Postgres database
- **THEN** both resolve to one committed revision and original outcome
- **AND** neither must run a Turboslide storage server

### Requirement: Interrupted persistence preserves the last accepted revision

The system SHALL publish a revision only after all referenced document and asset content is complete and validated. Failure or interruption SHALL leave the preceding accepted revision readable. Reopening SHALL ignore incomplete candidates and recover a completed commit without requiring local file watchers.

#### Scenario: Storage fails during publication
- **WHEN** asset or document publication fails before the candidate commit is complete
- **THEN** reads still resolve the preceding accepted revision
- **AND** the failed candidate is not reported as saved or exportable

#### Scenario: Restart after a completed commit
- **WHEN** the host restarts after persisting a complete commit but before acknowledging the caller
- **THEN** reopening finds that commit and a retry resolves to its original outcome

### Requirement: Browser state is document and instance scoped

The system SHALL isolate selection, undo history, pending writes, and save state by presentation and editor instance. Reopening, returning focus, or detecting a newer revision SHALL refresh persisted state without allowing another tab's selection, pending autosave, or history to overwrite it.

#### Scenario: Two different decks are open
- **WHEN** a user switches between two decks in separate tabs
- **THEN** each tab retains only its own selection and pending edits
- **AND** background save responses cannot change the other deck

#### Scenario: Browser duplicates a tab with copied storage
- **WHEN** two live editor instances start with identical session storage
- **THEN** each receives a fresh live instance identity independent of that storage
- **AND** opening or reconnecting either instance cannot retire the other or replay its pending writes

### Requirement: Editing does not depend on room streams

The system SHALL support document reads, revision-checked saves, and exports without Turboslide room or presence streams. Any optional host notification subscription SHALL have bounded reconnects and explicit unavailable state; its failure SHALL NOT disable authorized request-based editing or export-status reads.

#### Scenario: Notifications are unavailable across multiple tabs
- **WHEN** several tabs are open and notification admission fails or its connection drops
- **THEN** each tab can still read, save with revision checks, and inspect exports through authorized requests
- **AND** no unlimited reconnect loop or shared-tab retirement runs

### Requirement: No presentation sharing subsystem is exposed

The portable operation catalog SHALL NOT register presentation-specific public links, invitation/access-request flows, ACL management, accounts, comments, presence, publishing, or realtime collaboration endpoints. Presentation authorization SHALL remain host-owned even when those features are absent. An explicitly configured native-host mode MAY expose the upstream native action catalog under that host's authenticated collection boundary without adding equivalent custom AppKit endpoints.

#### Scenario: Attempt an excluded operation
- **WHEN** a client tries to invoke a sharing, account, presence, or publishing action through the portable operation catalog
- **THEN** it is absent from tool discovery and rejected by direct invocation
- **AND** no public access is enabled as a fallback

### Requirement: Scratch resources are disposable rather than authoritative

The system SHALL restrict local render scratch space to transient materialization, clean it on completion or failure, and keep authoritative documents and final artifacts in the configured filesystem. Unsupported scratch or rendering capabilities SHALL fail explicitly without blocking ordinary document reads and edits.

#### Scenario: Export renderer needs temporary files
- **WHEN** an export materializes an immutable document snapshot into temporary files
- **THEN** the final authorized artifact is persisted through the configured filesystem
- **AND** local temporary paths are not returned as durable presentation references
