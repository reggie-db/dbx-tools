---
id: doc-244
title: improve-portable-brand-application - specs/portable-brand-context/spec
type: specification
created_date: '2026-12-11T22:46:01Z'
updated_date: '2026-12-11T22:59:07Z'
---
# Spec Delta

## Purpose

Defines portable brand identity and semantic styling that remain readable across application appearances without taking ownership of product layouts or renderers.

## ADDED Requirements

### Requirement: Existing packages remain compatible

The system SHALL accept existing version-1 brand contexts and preserve their defaults and fallback behavior when new optional branding fields are absent.

#### Scenario: Apply a legacy context

- **WHEN** a consumer parses and applies a previously valid context with the legacy colors, one optional web font, and light artwork
- **THEN** parsing succeeds and the existing identity, asset, font-stack, and AppKit theme fallback behavior remains available

#### Scenario: Replace a richer context with a legacy context

- **WHEN** a UI replaces a context that supplied new optional appearance, chart, or font values with one that omits them
- **THEN** values from the previous context are removed
- **AND** the consumer falls back to the legacy context and its native theme defaults

### Requirement: Appearance values are complete semantic pairs

The context SHALL represent optional light and dark surface, foreground, muted-foreground, and separator values as complete appearance-specific sets. A consumer SHALL apply a set atomically or retain its native theme values.

#### Scenario: Apply both appearances

- **WHEN** a valid context supplies complete light and dark appearance sets
- **THEN** page, secondary surface, text, muted text, and separators use the matching set in each appearance
- **AND** changing appearance does not leave values from the other set active

#### Scenario: Omit appearance sets

- **WHEN** a valid legacy context supplies only its existing color fields
- **THEN** the UI does not infer a new dark palette from those fields
- **AND** native light and dark surface, foreground, muted, and separator pairs remain intact

#### Scenario: Reject a partial pair

- **WHEN** serialized input supplies a new surface without its required readable foreground or separator information
- **THEN** validation rejects the incomplete appearance set instead of applying a partial override

### Requirement: Filled roles carry readable content colors

Portable styling SHALL carry explicit foregrounds for brand-filled roles used by text, labels, and controls. Consumers SHALL use those pairings and SHALL NOT assume that the general page background is readable on a brand fill.

#### Scenario: Render a filled control

- **WHEN** a branded primary or accent fill is used by a control or label
- **THEN** its text and icon content use the paired foreground
- **AND** focus remains distinguishable from the fill and adjacent surface

#### Scenario: Render an asset on a filled surface

- **WHEN** an asset is marked for direct use or for use with its brand backing
- **THEN** the consumer follows that placement mode
- **AND** it does not recolor the asset or substitute a page color as an unverified backing

### Requirement: Chart semantics do not imply status from brand hue

The context SHALL extend the existing baseline, expected, and range roles with optional categorical, diverging, and explicit status roles. Label-on-fill colors and non-color distinctions SHALL accompany filled or confusable roles.

#### Scenario: Render categorical series

- **WHEN** a chart renders multiple unordered categories from the portable palette
- **THEN** categories use the supplied cycle and readable label-on-fill values where labels occupy a fill
- **AND** series remain distinguishable using a non-color encoding such as shape, line pattern, marker, or direct label

#### Scenario: Render a diverging scale

- **WHEN** a chart visualizes values on both sides of a neutral point
- **THEN** it uses explicit negative, neutral, and positive diverging roles
- **AND** the role names do not reinterpret the brand primary or accent hue as success or failure

#### Scenario: Render operational status

- **WHEN** a consumer needs success, warning, error, or informational status
- **THEN** it uses an explicit status role or the product UI's native semantic status tokens
- **AND** it does not derive status from ordinary identity or categorical colors

### Requirement: Typography supports verified faces

Portable typography SHALL support multiple font faces with explicit family, weight, style, format, verified location, integrity, and embedding-policy metadata while preserving opt-in embedding and stack fallback.

#### Scenario: Load a verified family

- **WHEN** a package includes regular, italic, or weighted faces whose metadata and bytes pass validation
- **THEN** the UI registers each face with its declared descriptors
- **AND** the declared typography stack resolves to the loaded family where supported

#### Scenario: Embedding is not authorized

- **WHEN** a verified face is remote-only, unlicensed for redistribution, or embedding was not requested
- **THEN** the package retains the allowed reference and policy evidence without embedding bytes
- **AND** consumers fall back to the declared stack if the asset cannot be loaded

#### Scenario: A face fails verification or loading

- **WHEN** a font location, hash, format, or loaded face does not match the declared metadata
- **THEN** the invalid face is not presented as loaded
- **AND** other valid faces and fallback fonts remain usable

### Requirement: Shared branding excludes presentation structure

The portable context SHALL contain identity and semantic styling only. It SHALL NOT define presentation coordinates, slide geometry, title or background shapes, templates, component registries, rendering, or mutation behavior.

#### Scenario: A deck consumer uses a portable brand

- **WHEN** a presentation service receives identity or semantic styling from a portable context
- **THEN** that service retains ownership of theme structure, layout, components, templates, rendering, and mutations
- **AND** no second presentation renderer or template registry is required by shared branding
