---
id: TASK-90.6
title: Move brand export into @dbx-tools/appkit-generator
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-12T03:17:39Z'
updated_date: '2026-12-29T00:23:22Z'
labels:
  - cli
  - refactor
  - brand
dependencies: []
references:
  - packages/js/cli/dbx-tools/src/brand/options.ts
  - packages/js/cli/dbx-tools/src/brand/run.ts
  - packages/js/cli/dbx-tools/src/brand/export.ts
  - packages/js/cli/dbx-tools/src/brand/showcase.ts
  - packages/js/node/appkit-generator/src/config.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: medium
type: refactor
ordinal: 28000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The brand launcher (about 700 lines) wires appkit-web-search runtime functions into the generator client, writes the brand package and brand.yaml, and renders a 350-line HTML showcase. BrandExportOptionsSchema hard-codes maxSources 1 to 8 (default 4) and sourceMaxLength 1,000 to 20,000 (default 8,000), while GeneratorConfigSchema in appkit-generator owns the same fields with MAX_SOURCES, DEFAULT_MAX_SOURCES, MAX_SOURCE_MAX_LENGTH, and DEFAULT_SOURCE_MAX_LENGTH. The same generator also runs in-process in the AppKit plugin, so the wiring and writer are not CLI specific. yaml is declared in the CLI only for export.ts. TASK-4 (Ready) AC 6 changes the CLI brand export, so sequence this before or with it to avoid editing the code in two places.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The brand export options schema is derived from the generator-owned field schemas, and no bound, default, or description is duplicated in the CLI
- [x] #2 The web-search wiring, package writer, showcase renderer, and exportBrandFromPrompt are owned by @dbx-tools/appkit-generator or its dedicated entrypoint
- [x] #3 The CLI brand command only binds options, prints progress to stderr, and prints the result JSON
- [x] #4 The existing brand tests run in the owning package, and generated brand.yaml and manifest output is unchanged for the same inputs
- [x] #5 The CLI no longer declares yaml
- [x] #6 Verify that the completed TASK-4 brand export behavior is preserved.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Move the schema and export to appkit-generator/brand-export, preserve generator limits and CLI metadata, move writer tests, and compare outputs and help.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-4 is Done (archived). Its sequencing condition no longer applies. The generated folder is /brand-export. The remaining tunnel store smoke fixture uses Bun.YAML so the CLI can drop yaml entirely.

Evidence (Dec 28, 2026): BrandExportOptionsSchema derives maxSources and sourceMaxLength from GeneratorConfigSchema fields; unwrapping drops the GENERATOR_* names so the CLI keeps MAX_SOURCES and SOURCE_MAX_LENGTH, and the export keeps its 1,000 character minimum, which the generator does not enforce.

Writer and showcase tests moved to appkit-generator/test/brand-export.test.ts with unchanged assertions; the three command tests stay in the CLI because they test Commander binding. A before/after run of writeBrandPackage over two fixtures (basic and extended) produced identical brand.yaml, showcase.html and references, and an identical manifest apart from the generatedAt timestamp.

Passed: synthesis, bun install, frozen install, bun-lockfile --check, version:check, compile, 67 focused tests (including runtime-dependencies and tunnel-store smoke), test-project typechecks, eslint, prettier, docs:cli with no reference changes, and dbx brand --help matching the baseline. No live brand generation was run against a workspace.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved brand export (options, web-search wiring, writer, showcase) to @dbx-tools/appkit-generator/brand-export. dbx brand now only binds options and prints progress and results, and installs one package instead of seven. The CLI no longer declares yaml, appkit-web-search or shared-generator. Output and help are unchanged; live generation was not rerun.
<!-- SECTION:FINAL_SUMMARY:END -->
