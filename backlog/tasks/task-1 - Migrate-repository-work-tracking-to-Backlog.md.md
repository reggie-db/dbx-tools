---
id: TASK-1
title: Migrate repository work tracking to Backlog.md
status: In Progress
assignee: []
created_date: '2026-12-11T22:41:21Z'
updated_date: '2026-12-11T23:10:59Z'
labels:
  - migration
  - documentation
dependencies: []
documentation:
  - backlog/docs/migration/doc-278 - Repository-work-tracking-migration.md
type: migration
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace repository OpenSpec workflows and scattered working-document tracking with Backlog.md while preserving source material, recorded progress, historical dispositions, references, and unrelated work. Configure native agent guidance and document contributor use.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Backlog.md CLI reads the configured project, custom types, statuses, priorities, tasks, documents, and archived records.
- [x] #2 Existing work documents and OpenSpec artifacts have accounted-for destinations, preserved checklist states, and migrated local references.
- [x] #3 Contributor and agent instructions use the native Backlog.md workflow.
- [x] #4 OpenSpec global skills and executable are removed and the requested global Backlog skill installation outcome is recorded accurately.
- [ ] #5 Focused migration and documentation validation passes and scoped changes are committed and pushed.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preserve the working-tree baseline and initialize Backlog.md after the requested global setup attempt. 2. Import engineering tasks, specifications, research, and supporting history through native commands. 3. Condense open change checklists and mark recorded completed changes Done. 4. Keep website guides, the site generator, authored consumer skills, and release notes under docs. 5. Validate record integrity, code examples, local links, native workflow guidance, and the scoped diff. 6. Commit and push the migration, then close the migration task with the recorded results.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Imported source records through native Backlog.md commands. The migration document records source-to-destination mappings, original hashes, imported checklist counts, and the global skill installation failure.

Imported source records through native Backlog.md commands. The migration document records source-to-destination mappings, original hashes, imported checklist counts, and the global skill installation failure.

Imported source records through native Backlog.md commands. The migration document records source-to-destination mappings, original hashes, imported checklist counts, and the global skill installation failure.

Imported source records through native Backlog.md commands. The migration document records source-to-destination mappings, original hashes, imported checklist counts, and the global skill installation failure.

Imported 87 existing task records plus this migration task, 277 source documents and a migration index, and eight evidence assets. Archived 197 historical documents. TASK-2 and TASK-5 preserve recorded completed work as Done. TASK-3 and TASK-4 now have three and seven outcome criteria. Website sources and release notes remain under docs after the user clarified their placement. Source hashes were verified before deleting migrated originals. All 506 local links in imported documents resolve, and all 144 imported fenced/indented code blocks match their source. Backlog doctor passes. The focused documentation and repository-policy suite passes 51 tests, and docs:link-check validates 254 pages generated from 52 package READMEs, 11 guides, and 188 releases. docs:check-readmes reports an existing stale generated CLI reference in packages/js/cli/dbx-tools/README.md. That runtime/CLI documentation work remains outside this migration. Commit and push are the remaining migration acceptance step.
<!-- SECTION:NOTES:END -->
