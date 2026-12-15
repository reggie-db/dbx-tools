---
id: TASK-5
title: Predictable deck generation
status: Done
assignee: []
created_date: '2026-12-11T22:46:27Z'
updated_date: '2026-12-11T22:55:23Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/work/changes/predictable-deck-generation/doc-246 -
    Migration-source-metadata-openspec-changes-predictable-deck-generation.md
  - >-
    backlog/archive/docs/work/changes/predictable-deck-generation/doc-247 -
    predictable-deck-generation-design.md
  - >-
    backlog/archive/docs/work/changes/predictable-deck-generation/doc-248 -
    predictable-deck-generation-proposal.md
  - >-
    backlog/archive/docs/work/changes/predictable-deck-generation/specs/deck-authoring-orchestration/doc-249
    - predictable-deck-generation-specs-deck-authoring-orchestration-spec.md
  - >-
    backlog/archive/docs/work/changes/predictable-deck-generation/doc-250 -
    predictable-deck-generation-tasks.md
type: enhancement
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The original change remained open. Review and acceptance requirements remain recorded in its supporting material.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Update AGENTS.md first with the reviewed packaged-skill, reference ownership and example-validation guidance; verify it directs future authoring work to the owning skill and native contracts.
- [x] #2 1.2 Add the `dbx-tools-slides` skill and progressive references under `appkit-slides`, using existing native skill conventions; verify frontmatter, actual name and every referenced file.
- [x] #3 1.3 Configure package assets in the owning Projen declaration and export `slidesSkillMounts()` with the existing mount type, following Lakebox; run one coordinated synthesis and verify generated files without hand-edits.
- [x] #4 1.4 Add documented consumer/demo `localSkillMounts` wiring; verify native search, activation and reference reads through the published package-root import.
- [x] #5 1.5 Test a relocated packed consumer offline, mount/name precedence, omission and duplicate skill advertising; verify no source/scratch paths, new registry or unrelated user-skill changes.
- [x] #6 2.1 Review the existing editorial template/components and reconcile reference version metadata; deliver a small provenance/compatibility record identifying reusable methods and excluded customer/art/font/sharing content.
- [x] #7 2.2 Write recipe-selection references for cover, argument, ruled tables, architecture, scorecard, timeline and closer; verify neutral examples retain native editable objects and explain grid/type/spacing/fit rather than copying the Northstar story or fixed slide count.
- [x] #8 2.3 Document native template/component discovery and existing create/import reuse; test both compatible-template and unavailable-template fixtures without assuming scratch assets are deployed.
- [x] #9 2.4 Reference the supported versioned native API/create/verify guidance without duplicating action tables; verify owner reference names/digests or supported resource paths and fail clearly on missing files.
- [x] #10 3.1 Configure native trusted MCP instruction length to preserve the existing mandatory invariants; verify initialization, warm definition hydration and native final model-message composition without a custom instruction parser.
- [x] #11 3.2 Add concise routing to the real packaged skill and keep detailed references on demand; verify a Mastra fixture activates the actual skill rather than guessing `slides` or `presentations`.
- [x] #12 3.3 Add target/schema, lookup-first brand and actual-final-deck quality guardrails to the procedure; verify examples reject the observed undeclared deckId/staging/restore workaround and distinguish brand selection from application.
- [x] #13 3.4 Document existing brand generation/status/cancellation use and compact discovery; verify a saved-brand hit starts no generation and no new agent/workflow/store/schema is introduced.
- [x] #14 4.1 Add a multi-tool load/discovery example and one-step independent research/brand/template example; verify actual input schemas and generated names against the native tool fixtures.
- [x] #15 4.2 Add executable code-mode Promise.all examples for independent catalog/slide/source reads; verify joined results with controlled promises, not sleeps or elapsed-time assertions.
- [x] #16 4.3 Add native same-slide mutation batching and returned-revision sequencing examples; test multiple edits under one supported batch and ordered subsequent writes using the owner's actual schema.
- [x] #17 4.4 Include unsafe same-deck-write and restore-plus-validate counterexamples with the correct final-target barrier; verify fixture assertions detect the races without changing global scheduler settings.
- [x] #18 5.1 Replay a minimized version of the supplied failure sequence through the published skill/native Mastra path; verify fewer missing-skill/schema/discovery detours, no unrelated-deck mutation and explicit capability limitations.
- [x] #19 5.2 Run a controlled neutral Northstar-style authoring smoke and compare information-matched recipes, native editability, typography/grid/spacing, brand/sources and available final verification; distinguish new programmatic checks, pending visual review and user acceptance.
- [x] #20 5.3 Record comparable model-step/top-level/nested-call counts and any actually measured usage/span latency; verify the report makes no invented speedup or claim that the original run lacked parallel calls.
- [x] #21 5.4 Run focused affected tests and source/test typechecks, `bun run version:check` after package changes, docs link check and strict OpenSpec validation; record unrelated concurrent failures without fixing other agents' work or starting overlapping builds.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Marked Done during migration at the user's request using the existing 21/21 completed checklist. The source records packaged authoring skills, native instruction delivery, batching examples, packed-consumer tests, and programmatic evaluation. Visual composition approval remains a distinct recorded limit of that evaluation.
<!-- SECTION:FINAL_SUMMARY:END -->
