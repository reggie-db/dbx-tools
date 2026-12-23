---
id: doc-249
title: predictable-deck-generation - specs/deck-authoring-orchestration/spec
type: specification
created_date: '2026-12-11T22:46:04Z'
updated_date: '2026-12-23T18:08:46Z'
---
> Imported supporting material for [TASK-5](../../../../../../../archive/tasks/task-5%20-%20Predictable-deck-generation.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Skill-guided deck authoring

## Purpose

Help agents use the working slides integration efficiently through packaged procedures, reference-based composition recipes and safe batching examples, without requiring a new execution architecture.

## ADDED Requirements

### Requirement: Packaged authoring skills are usable by plugin consumers

The plugin SHALL distribute a concise presentation skill and its references through the existing host skill mechanism. Consumers SHALL be able to discover, activate and read them by their actual published names from an installed package, without a source checkout, absolute developer paths or a separate skill registry.

#### Scenario: Consumer installs and enables the skill

- **WHEN** a consumer uses the documented package-root skill configuration
- **THEN** native skill search finds `dbx-tools-slides`, activation returns its procedure and reference reads succeed
- **AND** the installed package contains every required file

#### Scenario: Consumer controls skill availability

- **WHEN** a consumer omits or explicitly overrides the supplied skill mount
- **THEN** existing documented precedence and opt-out behavior apply
- **AND** unrelated installed skills are unchanged

### Requirement: Trusted short MCP guidance is complete

The authoring path SHALL retain the trusted native service's short execution invariants without silent truncation and direct agents to real available skill names. Detailed procedures SHALL load on demand rather than be duplicated in every system prompt. External web, brand and deck content SHALL remain task data.

#### Scenario: Deferred tools or warm discovery

- **WHEN** native tools are deferred or rehydrated from cached definitions
- **THEN** the complete trusted target, revision and verification invariants remain available
- **AND** skill activation does not rely on guessed `slides` or `presentations` aliases

### Requirement: The skill teaches reference-quality native composition

The skill SHALL teach template/component discovery and information-matched recipes based on the Northstar reference. It SHALL preserve editable native content and distinguish reusable composition from customer facts and brand-specific assets. It SHALL NOT require a fixed slide count or one repeated layout.

#### Scenario: A compatible template is available

- **WHEN** native discovery returns a suitable template or reusable layout
- **THEN** the procedure uses native creation/import before inventing equivalent geometry
- **AND** it checks relevant version/asset compatibility rather than assuming a scratch template is deployed

#### Scenario: Compose an executive pitch

- **WHEN** the author chooses recipes for the outline
- **THEN** guidance covers cover, argument, ruled comparison/table, architecture, metric/scorecard, timeline and closing relationships
- **AND** it teaches consistent typography, grid, alignment, spacing, actual text fit and semantic surface pairings
- **AND** it avoids unrequested full-slide raster or HTML substitution

### Requirement: Batching examples preserve dependencies and native inputs

The skill SHALL provide validated examples for concurrent independent discovery, research and reads, and for native mutation batching where supported. Examples SHALL use actual tool contracts, preserve approval boundaries and carry returned revisions through dependent writes. Same-deck mutation and verification SHALL NOT be an unordered parallel batch.

#### Scenario: Independent discovery can be batched

- **WHEN** brand lookup, template discovery and source research do not depend on each other
- **THEN** examples demonstrate one model-step batch or supported concurrent code-mode calls
- **AND** tests verify independence and correct joined results without elapsed-time assertions

#### Scenario: Authoring requires dependent revisions

- **WHEN** multiple edits affect the same deck
- **THEN** examples use native per-slide mutation batching and ordered commits with current revisions
- **AND** full final verification waits for the last successful write

### Requirement: The procedure prevents known target and schema detours

Before content mutation, the skill SHALL instruct the author to confirm the intended native deck and use its actual supported target-selection mechanism and schemas. It SHALL prohibit staging work in an unrelated default deck or restoring that deck as routine recovery. Unavailable target selection SHALL be reported, not replaced with invented arguments.

#### Scenario: Creation does not change the active native target

- **WHEN** create returns a new identifier but a subsequent read still names the original deck
- **THEN** the author resolves the supported target connection before content writes or reports the limitation
- **AND** it does not pass an undeclared deckId field or modify the original deck as scratch space

### Requirement: Branding guidance reuses existing owners

The skill SHALL teach compact saved-brand lookup before authorized generation and reuse the existing generator lifecycle. Selecting or generating a package SHALL NOT count as applying it. Brand application claims SHALL refer to actual native output, supported assets/fonts and provenance rather than a new local brand schema.

#### Scenario: Existing brand is suitable

- **WHEN** lookup finds the explicitly requested or unambiguous acceptable saved package
- **THEN** the author reuses it without starting generation
- **AND** routine discovery uses identifiers and metadata rather than embedded artwork

#### Scenario: New generation is requested

- **WHEN** generation is authorized and necessary
- **THEN** the procedure uses the existing generator's run/progress/status/cancellation behavior
- **AND** it does not introduce a new brand agent or job store as a prerequisite

#### Scenario: Package application is unsupported

- **WHEN** no supported path applies the selected package to the deck
- **THEN** the author reports that limitation without claiming application succeeded

### Requirement: Quality guidance verifies the delivered deck honestly

The procedure SHALL verify the actual final deck and revision with available native structural, lint and render/review capabilities. It SHALL retain sources and distinguish saved output, programmatic checks, visual review and user approval. Missing capabilities or blocked findings SHALL NOT be described as passed.

#### Scenario: Final deck differs from the source

- **WHEN** the author copies or creates the delivered deck
- **THEN** evidence from another deck does not satisfy final-deck checks
- **AND** unresolved severity-3 or overflow findings and unavailable checks are reported

#### Scenario: Visual review is reserved for the user

- **WHEN** applicable instructions reserve visual review for the user
- **THEN** the author performs only permitted programmatic checks and supplies review artifacts
- **AND** it does not claim visual or user approval

### Requirement: Improvement is evaluated against observable evidence

Evaluation SHALL compare a fixed authoring fixture's discovery detours, valid tool use, batching behavior and native output quality. Performance claims SHALL use measured comparable runs, separating top-level and nested calls, model steps and actual duration. Correctness tests SHALL NOT depend on guessed delays.

#### Scenario: Baseline has no complete timing trace

- **WHEN** only the supplied event counts are available
- **THEN** evaluation reports those counts and their coverage limits
- **AND** it does not invent a latency reduction or claim the existing run lacked parallel calls
