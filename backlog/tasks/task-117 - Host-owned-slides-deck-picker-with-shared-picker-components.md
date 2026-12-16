---
id: TASK-117
title: Host-owned slides deck picker with shared picker components
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-16T05:44:52Z'
updated_date: '2026-12-16T06:27:53Z'
labels:
  - ui
  - slides
dependencies: []
priority: medium
ordinal: 66000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
dbx-slides 0.1.4 can hide its own file actions (disableFileActions), so the embedding page can own presentation selection, naming, deleting and creation. The iframe host currently shows only a plain Select on mobile and relies on the editor's File > Open on desktop. The host needs one minimal picker for list, rename, delete (trash with undo), create and copy, and the reusable parts should live in @dbx-tools/ui so BrandPicker and ThreadSidebar share them instead of duplicating inline rename, two-step destructive confirmation and form field markup.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 SlidesDeckPicker lists, searches, selects, creates, renames, copies, trashes, restores and permanently removes decks through the native deck.* actions
- [x] #2 The plugin forwards only the allowlisted deck.* actions with the managed identity and publishes whether file actions are owned by the host
- [x] #3 Switching decks asks the editor to flush through the version 1 bridge and never discards unsaved edits
- [x] #4 Reusable inline rename, two-step destructive menu item, responsive popover, item picker and form field components live in @dbx-tools/ui and are consumed by BrandPicker, ThreadSidebar and the slides picker
- [x] #5 Focused tests cover shared components, schemas, plugin route allowlist, bridge and picker behavior; docs and READMEs are updated
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Shared components in @dbx-tools/ui (src/react): inline-rename, two-step menu item, responsive-popover, item-picker, form-fields, save-status; refactor BrandPicker and ThreadSidebar onto them. 2. shared-slides: widen deck schema, action ids/URLs, bridge schemas, fileActions client config. 3. appkit-slides: allowlisted POST /actions/:action replacing /decks, fileActions config, disableFileActions default for managed runtime, bump @dbx-tools/slides to 0.1.4. 4. ui-slides: provider, bridge hook, decks controller, SlidesDeckPicker, SlidesFrame, SlidesHost composition. 5. Tests, docs, projen synthesis, validate, commit and push.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified with 548 passing tests across ui-slides, shared-slides, appkit-slides, ui, ui-mastra, and opencode-ai-decide; format:check, docs:check-source, docs:check-readmes, version:check, and slop:review passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added SlidesDeckPicker, SlidesProvider, SlidesFrame, and SlidesSaveStatus in @dbx-tools/ui-slides backed by allowlisted native deck.* actions in @dbx-tools/appkit-slides and @dbx-tools/shared-slides (with @dbx-tools/slides 0.1.4 and disableFileActions enabled for managed runtimes). Extracted InlineRenameInput, ConfirmMenuItem, ResponsivePopover, ItemList, FormSection, TextField, and ColorField into @dbx-tools/ui/react and moved BrandPicker and ThreadSidebar onto them.
<!-- SECTION:FINAL_SUMMARY:END -->
