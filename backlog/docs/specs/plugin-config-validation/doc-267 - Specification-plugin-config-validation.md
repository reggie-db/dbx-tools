---
id: doc-267
title: Specification - plugin-config-validation
type: specification
created_date: '2026-12-11T22:46:17Z'
updated_date: '2026-12-11T22:48:39Z'
---
# plugin-config-validation Specification

## Purpose

Keeps the published email and web-search plugin configuration contracts
consistent with their runtime validation and documented input forms.

## Requirements

### Requirement: Published schemas and runtime validation agree

Email and web-search serializable configuration SHALL have one owning schema
whose input types and published manifest schema reflect the same accepted values.
Runtime clients, callbacks, and compiled policy handles SHALL remain outside that
serialization schema. Existing environment precedence and documented defaults
SHALL remain with their current resolution owners.

#### Scenario: Supported string or list configuration

- **WHEN** allowed email senders, allowed URLs, or fallback models use their supported string or list form
- **THEN** runtime parsing and the published input schema both accept that form
- **AND** email branding accepts fields defined by the shared branding owner

#### Scenario: Invalid URL approval configuration

- **WHEN** URL-specific approval omits its required patterns
- **THEN** validation identifies the invalid configuration before policy compilation
- **AND** it does not fail later with an undefined-spread TypeError

#### Scenario: Bounds and unrelated host configuration

- **WHEN** a web-search numeric cap is nonpositive/noninteger or its fuzzy threshold exceeds its supported range
- **THEN** validation rejects that field
- **AND** unrelated AppKit configuration follows the explicit unknown-key behavior rather than becoming a runtime handle in the schema
