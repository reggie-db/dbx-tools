# Spec Delta

## Purpose

Defines how a Python workspace package vendors source from a pinned upstream
repository: how the pin is expressed and verified, how local patches apply and
fail, and how Node bindings choose the modules they expose.

## ADDED Requirements

### Requirement: Upstream pins are verified against their tag
A Python source sync SHALL be able to declare its upstream as a repository, a commit, an optional release tag, and an optional subdirectory. The engine SHALL derive the installable source reference from those fields. When a tag is declared, the workspace SHALL provide a task that fails unless the tag resolves to the declared commit, peeling annotated tags to their target commit.

#### Scenario: Lightweight tag matches
- **GIVEN** an upstream declared with tag `v0.32.1` and the commit that tag points to
- **WHEN** the tag verification task runs
- **THEN** it succeeds

#### Scenario: Annotated tag is peeled
- **GIVEN** an annotated upstream tag whose target commit equals the declared commit
- **WHEN** the tag verification task runs
- **THEN** it succeeds, even though the tag object SHA differs from the commit

#### Scenario: Moved tag
- **GIVEN** an upstream tag that now resolves to a different commit
- **WHEN** the tag verification task runs
- **THEN** it fails and prints both the declared and resolved commits

### Requirement: Source patches are typed and validated
Source sync patches SHALL be an ordered list of find and replace entries, each with an optional description and an optional exact expected match count. Synchronization SHALL fail when an entry matches nothing, when an entry with an expected count matches a different number of times, or when two entries share the same find text. Failure messages SHALL identify the entry by its description when present.

#### Scenario: Stale patch
- **GIVEN** a patch whose find text no longer occurs upstream
- **WHEN** the sync runs
- **THEN** it fails, and the message names that patch's description

#### Scenario: Duplicate find text
- **WHEN** two patches declare identical find text
- **THEN** synthesis fails before any sync runs

### Requirement: Node bindings default to a bindings namespace
A Node binding declaration SHALL be expressible as a bare package name. When no modules are listed and the package entrypoint exports a `bindings` namespace, only that namespace SHALL be bound. Otherwise, every namespace that exports functions SHALL be bound.

#### Scenario: Package with a bindings namespace
- **GIVEN** a binding declared as `@dbx-tools/auth`, whose entrypoint exports `bindings` and other namespaces
- **WHEN** bindings are generated
- **THEN** only the `bindings` namespace is exposed to Python

### Requirement: Python tool versions derive from one target
When only a ruff target is configured, the workspace SHALL derive the CI Python version and the default minimum `requires-python` from it. An explicitly configured `requires-python` SHALL take precedence.

#### Scenario: Derived requires-python
- **GIVEN** a Python workspace with ruff target `py311` and no `requires-python`
- **WHEN** it synthesizes
- **THEN** the generated workspace requires Python `>=3.11`, and CI uses Python 3.11
