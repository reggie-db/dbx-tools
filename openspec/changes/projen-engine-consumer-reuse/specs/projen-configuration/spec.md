# Spec Delta

## MODIFIED Requirements

### Requirement: Package declarations are typed data
Workspace package declarations SHALL be expressed as typed records supplied to the generator's package declaration option, selected by member path. The repository SHALL NOT keep its own declaration type, applier, or path-branching name resolution. Imperative customization SHALL be limited to packages with genuinely unique behavior that the typed fields cannot express.

#### Scenario: Unknown workspace dependency
- **WHEN** a package declaration references a workspace identifier that no declared package defines
- **THEN** synthesis fails with an error that names the declaration and the unknown identifier

#### Scenario: No repository-local applier
- **WHEN** the repository's Projen sources are inspected
- **THEN** no module defines a package declaration type or applies declarations to subprojects

### Requirement: Generic behavior lives in the generator
Behavior that is not specific to this repository SHALL be implemented in `@dbx-tools/projen` and configured from `projenrc/`. This covers mirroring ignore rules into the AI-SLOP Detector configuration, pairing Vitest file lists with Bun test exclusions, indentation helpers for embedded templates, the format and format-check task pair, linting of Projen sources, release docs defaults, and pinned Python upstream verification.

#### Scenario: Slop config mirror
- **WHEN** a generated workspace enables the AI-SLOP Detector configuration
- **THEN** its ignore list mirrors the generated `.gitignore` without repository-local helper code

## ADDED Requirements

### Requirement: Shared helpers come from their owning package
Generic helpers used by the generator and `projenrc/` SHALL be imported from their owning package and SHALL NOT be re-declared: `@dbx-tools/core` for host filesystem, process, git, digest, and registry concerns; `@dbx-tools/shared-core` for dependency-free string and package-name utilities; `@dbx-tools/shared-fs` for POSIX path conversion. Moving a helper SHALL update every caller without leaving a re-export.

#### Scenario: Single registry constant
- **WHEN** the generator, its tasks, and `@dbx-tools/core` need the public npm registry URL
- **THEN** each imports the one constant exported by `@dbx-tools/core`

#### Scenario: Repository modules use core subprocess helpers
- **WHEN** a `projenrc/` component runs a command during synthesis
- **THEN** it uses the `@dbx-tools/core` process helpers rather than raw `node:child_process` calls

### Requirement: Consumer modules do not mutate engine-created tasks
`projenrc/` modules SHALL configure engine-created tasks and components (such as `format`, `bump`, ESLint, the root tsconfig, and the pnpm workspace) through generator options. They SHALL NOT reset them or append to them through task lookups. Tasks that the repository defines itself remain native Projen tasks.

#### Scenario: No task lookups on engine tasks
- **WHEN** the repository's Projen sources are inspected
- **THEN** no module calls `tasks.tryFind` for, or resets, a task that the generator creates
