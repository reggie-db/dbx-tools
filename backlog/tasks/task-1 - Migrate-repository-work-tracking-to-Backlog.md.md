---
id: TASK-1
title: Migrate repository work tracking to Backlog.md
status: Done
assignee: []
created_date: '2026-12-11T22:41:21Z'
updated_date: '2026-12-11T23:17:53Z'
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
- [x] #5 Focused migration and documentation validation passes and scoped changes are committed and pushed.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preserve the working-tree baseline and initialize Backlog.md after the requested global setup attempt. 2. Import engineering tasks, specifications, research, and supporting history through native commands. 3. Condense open change checklists and mark recorded completed changes Done. 4. Keep website guides, the site generator, authored consumer skills, and release notes under docs. 5. Validate record integrity, code examples, local links, native workflow guidance, and the scoped diff. 6. Commit and push the migration, then close the migration task with the recorded results.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Imported 87 existing task records plus this migration task, 277 source documents and a migration index, and eight evidence assets through native Backlog.md commands. Archived 197 historical documents. The migration index records original source hashes, destinations, checklist counts, and the global skill installer outcome. TASK-2 and TASK-5 preserve recorded completed work as Done. TASK-3 and TASK-4 have three and seven outcome criteria. Website guides, site tooling, authored consumer skills, and release notes remain under docs after the user clarified their placement.

All eight evidence assets match their original SHA-256 hashes. All 506 migrated local links resolve, and all 144 migrated fenced or indented code blocks match their source. Backlog doctor passes. The focused documentation and repository-policy suite passed 51 tests. docs:link-check passed again after the evidence correction and validated 254 pages generated from 52 package READMEs, 11 guides, and 188 releases. docs:check-readmes reports an existing stale generated CLI reference in packages/js/cli/dbx-tools/README.md, which belongs to separate runtime/CLI documentation work.

The requested global skill command ran and returned No valid skills found. Backlog.md 1.57.4 and a global Backlog skill are available. Repository-local Backlog skill directories contain no installed skills. Seven global OpenSpec skills and the OpenSpec executable were removed. Interpreted the user wording open code skills as OpenSpec, so the separate OpenCode executable remains available.

Committed the migration in 7e09180d1 and the byte-preserving HTML evidence correction in 803691b57. Both commits were pushed successfully to origin/main. Unrelated working-tree changes were excluded.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced OpenSpec and scattered engineering-work folders with native Backlog tasks, supporting documents, decisions, and archived history. Simplified open change acceptance criteria and marked recorded completed work Done. Kept website sources, documentation tooling, authored consumer skills, and release notes under docs. Updated contributor and agent instructions. Verified migrated links, code blocks, original evidence hashes, native record integrity, focused policy tests, and website links. Migration commits 7e09180d1 and 803691b57 are pushed to origin/main. An existing stale CLI-reference check remains recorded for its owning work.
<!-- SECTION:FINAL_SUMMARY:END -->
