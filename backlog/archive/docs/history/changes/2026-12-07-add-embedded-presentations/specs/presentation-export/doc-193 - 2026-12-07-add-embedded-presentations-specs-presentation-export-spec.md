---
id: doc-193
title: 2026-12-07-add-embedded-presentations - specs/presentation-export/spec
type: specification
created_date: '2026-12-11T22:45:24Z'
updated_date: '2026-12-11T22:58:53Z'
---
> Imported supporting material for [TASK-15](../../../../../../tasks/task-15%20-%202026-12-07-add-embedded-presentations.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Produce portable presentation artifacts from accepted revisions without freezing editing, misrepresenting editability, or introducing another presentation service.

## ADDED Requirements

### Requirement: Export supported portable formats

The system SHALL export editable PowerPoint, PDF, self-contained HTML, and a portable native bundle. PowerPoint SHALL preserve supported text, shapes, tables, charts, and diagrams as native elements where supported. Rasterization or format limitations SHALL be reported rather than silently turning the entire deck into slide images.

#### Scenario: Download editable PowerPoint
- **WHEN** a deck containing supported native elements is exported to PowerPoint
- **THEN** those elements remain editable in the resulting presentation
- **AND** the export report identifies elements that required rasterization or could not retain their native representation

#### Scenario: Open a portable artifact
- **WHEN** a user opens an exported HTML file offline or reimports a native bundle into an authorized host
- **THEN** required permitted assets and resolved brand information are available without the source developer's filesystem or an expiring URL
- **AND** the native bundle restores the document's editable object structure

### Requirement: Export an immutable accepted revision

The system SHALL bind every export to a specific accepted document revision, resolved brand, assets, and export options. A later browser or agent edit SHALL NOT change an in-progress export's input. Requests for unavailable or unaccepted revisions SHALL fail explicitly.

#### Scenario: Edit while exporting
- **WHEN** a user saves a newer revision while an older accepted revision is exporting
- **THEN** the completed artifact identifies and contains only the requested earlier revision
- **AND** the newer document remains editable and unchanged by export

### Requirement: Long exports do not block editing

The system SHALL expose export progress, status, cancellation, and classified terminal errors through the host. Rendering and packaging SHALL execute outside the editor's main thread and normal request handling, with bounded concurrency and resource limits.

#### Scenario: Larger deck export
- **WHEN** a user starts PowerPoint export on a representative multi-slide deck
- **THEN** the editor continues accepting selection, navigation, and ordinary edits while export runs
- **AND** progress identifies the active stage and completed work until success, failure, or cancellation

#### Scenario: Cancel and retry
- **WHEN** an export is cancelled or interrupted
- **THEN** it does not publish an incomplete artifact as a successful download
- **AND** a retry can target the same saved revision without modifying the deck

### Requirement: Export execution and observation have finite deadlines

The system SHALL enforce overall export and per-stage deadlines with cancellation propagation. Status requests and client retries SHALL also be bounded independently. Lost observation SHALL show a reconnectable unknown state rather than endless exporting; malformed success SHALL be an error. A timed-out or cancelled worker SHALL NOT later publish a successful artifact.

#### Scenario: Renderer never settles
- **WHEN** the configured export deadline expires while rendering is stalled
- **THEN** the operation reaches a classified timeout failure and releases its execution resources
- **AND** editing remains available and late renderer completion cannot publish success

#### Scenario: Observer loses its connection
- **WHEN** export status cannot be obtained within the observer's request and retry limits
- **THEN** the UI stops its active observation indicator and offers an authorized status refresh
- **AND** it does not claim that the server job failed merely because observation failed

#### Scenario: Invalid completion response
- **WHEN** an export reports success without a complete artifact reference and report
- **THEN** the caller receives a protocol error instead of continuing to poll forever

### Requirement: Missing rendering capabilities are explicit

The system SHALL declare format-specific rendering requirements and report unavailable capabilities without breaking authoring. It SHALL NOT install a CLI, browser binary, office suite, or hosted-service account on demand. Optional visual-verification tools SHALL NOT be mandatory for ordinary exports.

#### Scenario: Host has no configured browser renderer
- **WHEN** the caller requests a format requiring browser rendering but that capability is unavailable
- **THEN** the system reports that format's missing prerequisite and available alternatives
- **AND** native bundle/HTML export and document editing remain usable where their requirements are met

### Requirement: Export findings reflect the actual output

The system SHALL return a format-specific report with slide counts, artifact size, source revision, chosen fonts, substitutions, rasterized elements, omitted content, and validation findings. Blocking validation failures SHALL prevent a normal successful export; any explicitly requested diagnostic artifact SHALL remain labeled as such in its technical result.

#### Scenario: Font embedding is not permitted
- **WHEN** a selected font cannot legally or technically be embedded in PowerPoint
- **THEN** the report states whether the artifact references an external font, uses an explicit substitute, or cannot be produced under the requested fidelity policy
- **AND** success does not claim embedded or matching typography that the file lacks

### Requirement: Artifact delivery remains authorized and durable

The system SHALL persist completed artifacts through the configured filesystem and return an authorized artifact reference with filename, media type, size, and source revision. Browser download and MCP delivery SHALL reauthorize access and SHALL NOT expose server-local paths, credentials, or public sharing URLs.

#### Scenario: Return to an old export result
- **WHEN** an authorized user requests a still-retained artifact from conversation history
- **THEN** the host resolves its durable reference into a current authorized download
- **AND** an expired temporary download URL does not require regenerating the presentation

### Requirement: Export state follows the host lifecycle

The system SHALL use host-managed operation state to distinguish pending, running, succeeded, failed, and cancelled work. After restart it SHALL recover completed artifacts and mark or resume incomplete work according to supported execution guarantees, without falsely reporting a still-running or successful export.

#### Scenario: Restart during rendering
- **WHEN** the host restarts during an export that cannot resume mid-render
- **THEN** the operation is reconciled to a retryable terminal state
- **AND** a complete prior artifact remains available and no partial file is presented as the result
