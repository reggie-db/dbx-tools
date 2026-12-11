---
id: doc-129
title: >-
  2026-12-03-faster-builds-and-modular-projenrc -
  specs/projen-configuration/spec
type: specification
created_date: '2026-12-11T22:44:37Z'
updated_date: '2026-12-11T22:58:35Z'
---
> Imported supporting material for [TASK-7](../../../../../../tasks/task-7%20-%202026-12-03-faster-builds-and-modular-projenrc.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines how the root Projen definition is organized, validated, and divided
between repository-specific configuration and the reusable `@dbx-tools/projen`
generator, so that contributors can review and extend it safely.

## ADDED Requirements

### Requirement: Single native entry point with modular sources
The repository SHALL keep `.projenrc.ts` as its only Projen entry point, and that entry point SHALL be what the default task executes. Repository-specific configuration SHALL live in modules under Projen's native `projenrc/` code directory, grouped by concern.

#### Scenario: Default task still synthesizes
- **WHEN** a developer runs `bunx projen`
- **THEN** synthesis starts from `.projenrc.ts`, and the modules under `projenrc/` contribute their configuration

#### Scenario: No per-package rc files
- **WHEN** the repository is inspected after the split
- **THEN** no workspace package contains its own `.projenrc.*` file

### Requirement: Restructuring preserves generated output
Reorganizing the Projen definition SHALL produce no diff in any generated file when compared with synthesis from the previous structure.

#### Scenario: Byte-identical synthesis
- **GIVEN** a checkout synthesized from the monolithic `.projenrc.ts`
- **WHEN** the modular definition is synthesized
- **THEN** `git diff` over generated files is empty

### Requirement: Package declarations are typed data
Workspace package declarations SHALL be expressed as typed records. These records state description, workspace dependencies, catalog dependencies, development dependencies, and optional peers by logical identifier. Imperative customization SHALL be limited to packages with genuinely unique behavior.

#### Scenario: Unknown workspace dependency
- **WHEN** a package declaration references a workspace identifier that no declared package defines
- **THEN** synthesis fails with an error that names the declaration and the unknown identifier

### Requirement: Configuration sources are type-checked and linted
Every TypeScript file under `projenrc/` SHALL be included in the type-check and ESLint lanes on the same terms as `.projenrc.ts`.

#### Scenario: Type error in a module
- **WHEN** a `projenrc/` module contains a type error
- **THEN** the type-check lane fails and names that module

### Requirement: Configuration is documented
Each `projenrc/` module SHALL begin with a JSDoc block stating what it owns. Exported declarations, types, and non-obvious constants SHALL carry JSDoc. Comments SHALL explain rationale rather than restate configured values.

#### Scenario: Module ownership is discoverable
- **WHEN** a contributor opens any `projenrc/` module
- **THEN** its leading JSDoc names the concern it owns and the packages or tasks it configures

### Requirement: Generic behavior lives in the generator
Behavior that is not specific to this repository SHALL be implemented in `@dbx-tools/projen` and configured from `projenrc/`. This covers mirroring ignore rules into the AI-SLOP Detector configuration, pairing Vitest file lists with Bun test exclusions, and indentation helpers for embedded templates.

#### Scenario: Slop config mirror
- **WHEN** a generated workspace enables the AI-SLOP Detector configuration
- **THEN** its ignore list mirrors the generated `.gitignore` without repository-local helper code

### Requirement: Generated scripts have one owner
Each root `package.json` script SHALL have exactly one owner: a Projen task, or an explicit direct script. The same name MUST NOT be both a Projen task and a separately set script.

#### Scenario: Direct script without duplicate task
- **WHEN** the Projen definition declares a direct `package.json` script such as `dbx` or `slop:review`
- **THEN** no Projen task with the same name exists
