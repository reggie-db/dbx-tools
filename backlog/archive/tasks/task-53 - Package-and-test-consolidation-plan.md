---
id: TASK-53
title: Package and test consolidation plan
status: Done
assignee: []
created_date: '2026-12-11T22:46:50Z'
updated_date: '2026-12-11T22:55:44Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-35 -
    Package-and-test-consolidation-plan.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Generate a machine-readable package and reverse-dependency graph from the Projen workspace owner.
- [x] #2 Add informational timing output for each root test runner group and record the remaining validation command timings in this result.
- [x] #3 Add `test:unit`, `test:integration`, `test:changed`, and `test:all`.
- [x] #4 Classify the current Projen, core, Postgres, service, and remote-skill tests without changing assertions.
- [x] #5 Stop spawning test processes for packages with no tests.
- [x] #6 Record the Node owner and browser or UI consumers for every shared package.
- [x] #7 Add dependency-direction checks that reject Node and UI imports from shared packages.
- [x] #8 Keep Node-only implementation helpers outside shared packages without merging the shared contract packages.
- [x] #9 Verify that each wire shape has one Zod schema owner.
- [x] #10 Validate browser import safety, generated Python bindings, docs, and packed consumers.
- [x] #11 Move argument generation and command builders under `@dbx-tools/cli`.
- [x] #12 Preserve dynamic imports and all existing bin names.
- [x] #13 Generate command documentation from the consolidated parser tree.
- [x] #14 Remove seven command packages after packed-bin tests pass.
- [x] #15 Merge UI foundation, branding, auth, email, and search into `@dbx-tools/ui` subpaths.
- [x] #16 Keep Mastra and Teams UI packages separate.
- [x] #17 Add auth-only, email-only, and search-only bundle-size probes.
- [x] #18 Validate CSS export ordering and demo builds.
- [x] #19 Move the AppKit plugin into `@dbx-tools/graphiti/appkit`.
- [x] #20 Move Graphiti CLI wiring into `@dbx-tools/cli/graphiti`.
- [x] #21 Retain the Python distribution and generated Node bindings.
- [x] #22 Verify embedded PostgreSQL, external PostgreSQL, Lakebase, configured role, and shutdown behavior.
- [x] #23 Run Projen twice and require an identical second synthesis.
- [x] #24 Run `test:all`, compile, docs checks, version checks, and packed-consumer validation.
- [x] #25 Review dependency and installation reach, record current CLI startup and UI bundle sizes, and compare total test duration with the baseline.
- [x] #26 Update `AGENTS.md`, root/package READMEs, generated API docs, and the package catalog.
- [x] #27 Archive this plan with final counts and measured results.
<!-- AC:END -->
