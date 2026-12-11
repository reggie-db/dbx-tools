---
id: doc-191
title: 2026-12-07-add-embedded-presentations - specs/presentation-authoring/spec
type: specification
created_date: '2026-12-11T22:45:22Z'
updated_date: '2026-12-11T22:58:53Z'
---
> Imported supporting material for [TASK-15](../../../../../../tasks/task-15%20-%202026-12-07-add-embedded-presentations.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Let agents generate branded presentations and let users refine the same editable documents inside their host application, without operating a separate presentation product.

## ADDED Requirements

### Requirement: Generate from a brief and a selected brand

The system SHALL create a presentation from a brief, a validated brand, and an available layout pack. Generation SHALL use the host's configured agent/model context and return a durable presentation reference, revision, and findings rather than only a screenshot or exported file.

#### Scenario: Agent creates a branded deck
- **WHEN** a user asks the agent to create a presentation using a selected brand
- **THEN** the saved deck contains native editable slide objects and the resolved brand snapshot
- **AND** the result identifies the presentation and saved revision for opening and follow-up edits

#### Scenario: Required input is unavailable
- **WHEN** the selected brand, layout pack, or configured generation model cannot be resolved
- **THEN** generation reports the missing requirement without silently selecting another company's brand or another model provider
- **AND** an existing deck remains unchanged

### Requirement: Reuse discoverable layouts and components

The system SHALL make versioned layout and component definitions discoverable to both agents and the editor. Definitions SHALL describe content slots, supported native elements, and layout constraints separately from a particular company's colors and artwork.

#### Scenario: Reuse a component with another brand
- **WHEN** an agent inserts a saved metric grid or architecture component into a deck using a different brand
- **THEN** its editable geometry and slot semantics are preserved
- **AND** its visual identity resolves from the destination brand rather than retaining source-company hues or logos

### Requirement: Human and agent edits share one document

The system SHALL apply browser and agent edits to the same revisioned native document. The editor SHALL support slide insertion, duplication, removal and reordering; native text, shapes, images, tables, charts and diagrams; alignment and distribution; speaker notes; and undo/redo of the caller's accepted edits.

#### Scenario: Continue after a browser edit
- **WHEN** a user edits a slide in the browser and then asks the agent to revise that slide
- **THEN** the agent reads the accepted browser changes before proposing its mutation
- **AND** the next saved revision includes the requested revision without replacing unrelated slides

#### Scenario: Undo after another caller writes
- **WHEN** undo was computed against a revision older than another caller's accepted edit
- **THEN** the system reports a revision conflict instead of applying an inverse that overwrites the other caller's work

### Requirement: Review a targeted edit before applying it

The system SHALL support a non-mutating validation and change-summary path for agent edits and brand changes. Applying the reviewed change SHALL require the corresponding current base revision; an operation SHALL NOT bypass a conflict or force an overwrite.

#### Scenario: Preview a revision
- **WHEN** an agent validates changes to selected slides without applying them
- **THEN** the result identifies affected slides and validation findings
- **AND** the persisted presentation revision is unchanged

### Requirement: Generation is recoverable and bounded

The system SHALL expose generation progress and cancellation. Generated changes SHALL be validated before publication; failure or cancellation SHALL preserve the last accepted deck. Slide, object, asset, and request-size limits SHALL fail with actionable errors instead of freezing the editor.

#### Scenario: Cancel generation into an existing deck
- **WHEN** the user cancels while a generated replacement is still being composed
- **THEN** the replacement is not committed over the accepted deck
- **AND** the user can continue editing that deck

#### Scenario: Content exceeds a frame
- **WHEN** generated content cannot fit the selected component within its allowed typography range
- **THEN** the system returns a layout finding or chooses another permitted composition
- **AND** it does not silently shrink the text below the pack's minimum size

### Requirement: Presentation tools are embedded capabilities

The portable authoring APIs SHALL provide create, inspect, edit, preview, validate, present, and export actions within the host application without requiring a Turboslide process, separate login, local checkout, standalone CLI, public sharing link, or external presentation-service account. An explicitly configured native-host plugin mode MAY instead connect the upstream full streaming MCP and manage its native sidecar; it SHALL NOT change the portable APIs' dependencies.

#### Scenario: Open the result inside agent chat
- **WHEN** portable generation completes in a compatible browser host
- **THEN** the user can open the editable result in the host's presentation surface and preview it there
- **AND** no separate presentation application is started

### Requirement: Core authoring works without unsafe content execution

The system SHALL support the native presentation object set without executing model-supplied scripts or arbitrary embedded applications. Unsupported document features SHALL be rejected or reported explicitly, not silently discarded during editing.

#### Scenario: Model returns executable markup
- **WHEN** a generation or import payload includes executable HTML or unsupported active content
- **THEN** the payload is rejected with a typed finding before it can execute
- **AND** existing native content remains available
