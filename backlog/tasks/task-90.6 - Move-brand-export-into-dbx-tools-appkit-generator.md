---
id: TASK-90.6
title: Move brand export into @dbx-tools/appkit-generator
status: Backlog
assignee: []
created_date: '2026-12-12T03:17:39Z'
updated_date: '2026-12-12T03:18:14Z'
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
- [ ] #1 The brand export options schema is derived from the generator-owned field schemas, and no bound, default, or description is duplicated in the CLI
- [ ] #2 The web-search wiring, package writer, showcase renderer, and exportBrandFromPrompt are owned by @dbx-tools/appkit-generator or its dedicated entrypoint
- [ ] #3 The CLI brand command only binds options, prints progress to stderr, and prints the result JSON
- [ ] #4 The existing brand tests run in the owning package, and generated brand.yaml and manifest output is unchanged for the same inputs
- [ ] #5 The CLI no longer declares yaml
- [ ] #6 Sequencing against TASK-4 acceptance criterion 6 is recorded in this task before work starts
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
