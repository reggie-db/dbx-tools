---
id: doc-192
title: 2026-12-07-add-embedded-presentations - specs/presentation-branding/spec
type: specification
created_date: '2026-12-11T22:45:23Z'
updated_date: '2026-12-11T22:58:53Z'
---
> Imported supporting material for [TASK-15](../../../../../../tasks/task-15%20-%202026-12-07-add-embedded-presentations.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Make presentation identity portable across companies while preserving layout quality, editable content, and the existing dbx-tools brand contract.

## ADDED Requirements

### Requirement: Existing portable brands are valid presentation inputs

The system SHALL consume the existing portable brand contract and a typed, versioned optional presentation extension. A brand without that extension SHALL resolve deterministic presentation defaults from its own identity, colors, and font roles without requiring new core fields or changing unrelated brand consumers.

#### Scenario: Use a brand-generator result
- **WHEN** a caller supplies the brand from an existing generated brand package
- **THEN** presentation generation uses that brand without a second brand-research step
- **AND** omission of the presentation extension does not invalidate the package

#### Scenario: Unsupported presentation extension
- **WHEN** the presentation extension has an unsupported version or a reference to an undefined token
- **THEN** resolution returns a field-specific error before publishing a deck
- **AND** unrelated extension namespaces remain intact

### Requirement: Color application is semantic and brand-scoped

The system SHALL resolve colors through brand token bindings and explicit surface/foreground policies. It SHALL NOT invent company colors, globally replace matching hex strings, or carry the source brand's special cases into another brand. Rebinding SHALL preserve native text, chart data, diagram meaning, and non-identity product artwork.

#### Scenario: Change brands on a dark editorial panel
- **WHEN** a brand swap changes an editorial surface to the destination brand's accent color
- **THEN** text and rules use that destination surface's configured contrast pairings
- **AND** product logos and business content are not recolored or renamed

#### Scenario: Preserve an intentional bold panel
- **WHEN** a layout uses a large accent panel permitted by the selected brand
- **THEN** the panel retains its intended visual prominence
- **AND** a named brand-specific text exception is accepted only if its actual contrast still passes

### Requirement: Brand swaps are reversible and revision-safe

The system SHALL retain semantic bindings and base typography separately from resolved paint values. Applying the same brand twice SHALL be idempotent, and swapping back SHALL restore authored brand intent without accumulating font or geometry changes. Persisted swaps SHALL use the ordinary revision-checked mutation path.

#### Scenario: Round-trip between two brands
- **WHEN** a deck is branded A, then B, then A again
- **THEN** its resolved identity and typography match the first A result
- **AND** its text, data, native object identities, and layout geometry are preserved

### Requirement: Font handling is explicit across editing and export

The system SHALL resolve display, body, and code roles against available font assets. Missing or export-ineligible fonts SHALL produce actionable findings; substitution SHALL require an explicit configured choice. Preview and export SHALL use the same chosen faces and metrics, subject to reported format limits.

#### Scenario: Proprietary font is absent
- **WHEN** a brand names AmericanSans but no authorized usable font asset is available
- **THEN** the system identifies the unavailable family and requests a configured substitute or asset
- **AND** it does not silently claim to render AmericanSans using another face

#### Scenario: Explicit substitute fits differently
- **WHEN** the caller explicitly selects an available substitute font
- **THEN** the saved resolution records that choice
- **AND** text-fit validation runs again before the changed deck is accepted

### Requirement: Brand assets remain authentic and portable

The system SHALL preserve identity-artwork bytes and aspect ratios, choose only supplied light/dark variants, and resolve allowed brand asset references through the host's asset boundary. A persisted deck SHALL retain the assets it needs rather than depending on a developer path or an expiring source URL.

#### Scenario: Only a light logo exists
- **WHEN** a dark layout has no usable supplied logo variant
- **THEN** the system uses a permitted neutral placement or reports the missing variant
- **AND** it does not recolor, invert, stretch, or fabricate an official mark

### Requirement: Layout packs separate composition from identity

The system SHALL store canvas geometry, grids, spacing, type scales, component slots, and footer/logo frames in versioned layout packs independently of brand values. Components SHALL retain their native editability, and agents SHALL be able to inspect the same definitions used by the browser.

#### Scenario: Rebrand a footer component
- **WHEN** a deck switches to a differently proportioned logo
- **THEN** the logo fits its reserved frame without crossing the footer rule or moving the slide counter
- **AND** the footer remains aligned with the pack's grid

### Requirement: Quality findings are actionable and content-preserving

The system SHALL check token resolution, foreground contrast, font availability, text fit, bounds, alignment constraints, unintended overlaps, and identity placement before generation, brand application, or export succeeds. Findings SHALL identify affected slides or objects. Intentional layout overlaps SHALL be distinguishable from errors.

#### Scenario: Metric cards do not share a baseline
- **WHEN** a component violates its declared card or text alignment constraints
- **THEN** validation identifies the mismatched elements and violated constraint
- **AND** it does not hide the finding by dropping content or silently reducing type size

### Requirement: Deck branding does not restyle the host application

The system SHALL scope deck-brand values to presentation content and its previews. Application controls, assistant chrome, focus indicators, and dialogs SHALL continue to use the host's UI theme and accessibility rules.

#### Scenario: Open a red-branded presentation
- **WHEN** a presentation with a bold red brand is opened inside a differently branded host
- **THEN** its slides use the presentation brand
- **AND** host navigation and editing controls retain the host theme
