---
id: doc-243
title: improve-portable-brand-application - specs/brand-package-generation/spec
type: specification
created_date: '2026-12-11T22:46:00Z'
updated_date: '2026-12-11T22:59:07Z'
---
# Spec Delta

## Purpose

Defines evidence-backed generation of portable brand packages so selected artwork and fonts are the verified assets rather than plausible substitutes.

## ADDED Requirements

### Requirement: Asset candidates have an explicit kind and usage

Research SHALL classify candidate artwork by asset kind and intended usage, including logos, application icons, favicons, social artwork, screenshots, and other imagery. Social or promotional artwork SHALL NOT be selected as a logo or icon without direct evidence of that use.

#### Scenario: Social artwork resembles a logo

- **WHEN** a social profile or promotional image contains a mark that could be cropped into an icon
- **THEN** generation retains it as social or promotional evidence
- **AND** it does not publish it as the package icon without verified icon usage

#### Scenario: Official sources disagree

- **WHEN** official page, manifest, and application-store candidates represent different asset kinds or uses
- **THEN** selection retains each candidate's source and usage evidence
- **AND** a logo candidate does not displace a verified application icon solely because it appears on the main website

### Requirement: Selected assets retain placement evidence

Each selected logo or icon SHALL retain its verified source, asset kind, intended usage, observed background or contrast evidence, and selection outcome.

#### Scenario: Select an appearance-specific variant

- **WHEN** separate official assets are verified for light, dark, or brand-filled surfaces
- **THEN** the package associates each selected variant with its source and observed placement
- **AND** the consumer can distinguish an observed variant from a fallback

#### Scenario: Export the generated package

- **WHEN** generation completes successfully
- **THEN** the serialized package retains enough evidence to audit why each logo and icon reference was selected
- **AND** compact package discovery may omit the heavy asset bytes without discarding the stored evidence

### Requirement: Missing asset variants remain missing

Generation SHALL represent an absent or unverified appearance variant explicitly. It SHALL NOT invent, recolor, invert, crop, or otherwise derive a variant unless a separate user-authorized generation or repair operation produces it and records that origin.

#### Scenario: No dark logo is verified

- **WHEN** research finds only a logo verified for light surfaces
- **THEN** the package records that the dark variant is missing
- **AND** consumers follow the declared fallback behavior without claiming that the fallback is a verified dark logo

#### Scenario: User authorizes generated repair

- **WHEN** a user explicitly requests generation or repair of missing artwork
- **THEN** the resulting asset is marked as generated or repaired rather than official source artwork
- **AND** the original missing-variant evidence remains distinguishable

### Requirement: Font discovery verifies every published face

Generation SHALL validate each font face's family, weight, style, format, asset location, content hash, and license or embedding policy before publishing it in a portable package.

#### Scenario: Discover several official faces

- **WHEN** official sources expose regular, italic, or multiple weight files
- **THEN** generation publishes the verified faces with their individual descriptors and hashes
- **AND** it does not collapse them into one unqualified family-name string

#### Scenario: A claimed location is not a font

- **WHEN** the fetched bytes, signature, content type, redirect, or hash do not match the declared font face
- **THEN** generation rejects that face
- **AND** the package does not claim that it is available or embedded

#### Scenario: License evidence is inconclusive

- **WHEN** redistribution or embedding permission cannot be verified
- **THEN** generation does not embed that face
- **AND** the package records the allowed fallback or remote-reference decision without asserting permission

### Requirement: Font embedding remains explicit

Font embedding SHALL remain disabled unless enabled by the existing generator policy. Enabling it SHALL embed only verified, policy-allowed faces within configured limits and preserve their integrity metadata.

#### Scenario: Embedding is disabled

- **WHEN** generation discovers verified font locations but embedding is not enabled
- **THEN** no font bytes are added to the package
- **AND** the verified location, face metadata, and policy decision remain available

#### Scenario: Embedding is enabled

- **WHEN** embedding is enabled and a verified face is allowed and within limits
- **THEN** the actual fetched bytes are embedded and their hash is recorded
- **AND** the package retains enough metadata for the UI to register the face with its correct descriptors

### Requirement: Acceptance validates a real generated package

Acceptance SHALL exercise the production research and generation path with dbx-tools or fictional identity, then parse and apply the resulting serialized package in both appearances.

#### Scenario: Generate and inspect a portable package

- **WHEN** the acceptance fixture completes through the real generation path
- **THEN** tests inspect exported asset and font contents, provenance, hashes, missing variants, and embedding decisions
- **AND** they do not replace generation with a manually assembled package fixture

#### Scenario: Apply the generated package

- **WHEN** the exported package is loaded by the real UI branding path
- **THEN** tests verify computed light and dark semantic styles, selected assets, and loaded font faces
- **AND** family-name strings alone do not count as font-load evidence

### Requirement: Generated examples remain neutral

Generated descriptions, fixtures, and examples SHALL use dbx-tools or fictional identity and describe objectives, outcomes, and business value without customer names, source-material references, or sales terminology.

#### Scenario: Produce test evidence or documentation

- **WHEN** generation output is committed as a fixture, snapshot, example, or validation record
- **THEN** it contains only neutral identity and non-customer content
- **AND** it does not expose research subjects or customer-specific source material
