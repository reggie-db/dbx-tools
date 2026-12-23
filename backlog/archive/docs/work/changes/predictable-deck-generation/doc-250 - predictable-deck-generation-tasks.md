---
id: doc-250
title: predictable-deck-generation - tasks
type: other
created_date: '2026-12-11T22:46:05Z'
updated_date: '2026-12-23T18:08:46Z'
---
> Imported supporting material for [TASK-5](../../../../../archive/tasks/task-5%20-%20Predictable-deck-generation.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

Implementation authorized after release v0.11.50. Implement packaged skills, reference-based composition guidance and tested batching examples through the existing owners.

## 1. Package the authoring skill through existing owners

- [x] 1.1 Update AGENTS.md first with the reviewed packaged-skill, reference ownership and example-validation guidance; verify it directs future authoring work to the owning skill and native contracts.
- [x] 1.2 Add the `dbx-tools-slides` skill and progressive references under `appkit-slides`, using existing native skill conventions; verify frontmatter, actual name and every referenced file.
- [x] 1.3 Configure package assets in the owning Projen declaration and export `slidesSkillMounts()` with the existing mount type, following Lakebox; run one coordinated synthesis and verify generated files without hand-edits.
- [x] 1.4 Add documented consumer/demo `localSkillMounts` wiring; verify native search, activation and reference reads through the published package-root import.
- [x] 1.5 Test a relocated packed consumer offline, mount/name precedence, omission and duplicate skill advertising; verify no source/scratch paths, new registry or unrelated user-skill changes.

## 2. Teach the Northstar composition method

- [x] 2.1 Review the existing editorial template/components and reconcile reference version metadata; deliver a small provenance/compatibility record identifying reusable methods and excluded customer/art/font/sharing content.
- [x] 2.2 Write recipe-selection references for cover, argument, ruled tables, architecture, scorecard, timeline and closer; verify neutral examples retain native editable objects and explain grid/type/spacing/fit rather than copying the Northstar story or fixed slide count.
- [x] 2.3 Document native template/component discovery and existing create/import reuse; test both compatible-template and unavailable-template fixtures without assuming scratch assets are deployed.
- [x] 2.4 Reference the supported versioned native API/create/verify guidance without duplicating action tables; verify owner reference names/digests or supported resource paths and fail clearly on missing files.

## 3. Deliver complete short instructions

- [x] 3.1 Configure native trusted MCP instruction length to preserve the existing mandatory invariants; verify initialization, warm definition hydration and native final model-message composition without a custom instruction parser.
- [x] 3.2 Add concise routing to the real packaged skill and keep detailed references on demand; verify a Mastra fixture activates the actual skill rather than guessing `slides` or `presentations`.
- [x] 3.3 Add target/schema, lookup-first brand and actual-final-deck quality guardrails to the procedure; verify examples reject the observed undeclared deckId/staging/restore workaround and distinguish brand selection from application.
- [x] 3.4 Document existing brand generation/status/cancellation use and compact discovery; verify a saved-brand hit starts no generation and no new agent/workflow/store/schema is introduced.

## 4. Add validated batching examples

- [x] 4.1 Add a multi-tool load/discovery example and one-step independent research/brand/template example; verify actual input schemas and generated names against the native tool fixtures.
- [x] 4.2 Add executable code-mode Promise.all examples for independent catalog/slide/source reads; verify joined results with controlled promises, not sleeps or elapsed-time assertions.
- [x] 4.3 Add native same-slide mutation batching and returned-revision sequencing examples; test multiple edits under one supported batch and ordered subsequent writes using the owner's actual schema.
- [x] 4.4 Include unsafe same-deck-write and restore-plus-validate counterexamples with the correct final-target barrier; verify fixture assertions detect the races without changing global scheduler settings.

## 5. Validate consumer behavior and authoring quality

- [x] 5.1 Replay a minimized version of the supplied failure sequence through the published skill/native Mastra path; verify fewer missing-skill/schema/discovery detours, no unrelated-deck mutation and explicit capability limitations.
- [x] 5.2 Run a controlled neutral Northstar-style authoring smoke and compare information-matched recipes, native editability, typography/grid/spacing, brand/sources and available final verification; distinguish new programmatic checks, pending visual review and user acceptance.
- [x] 5.3 Record comparable model-step/top-level/nested-call counts and any actually measured usage/span latency; verify the report makes no invented speedup or claim that the original run lacked parallel calls.
- [x] 5.4 Run focused affected tests and source/test typechecks, `bun run version:check` after package changes, docs link check and strict OpenSpec validation; record unrelated concurrent failures without fixing other agents' work or starting overlapping builds.

## Workflow follow-up

- User authorized implementation after release v0.11.50. This implementation does not authorize another release or deployment. Visual review and user acceptance remain distinct from programmatic verification.

## Verification record

See [implementation evaluation](../../../../../docs/research/predictable-deck-generation/doc-83%20-%20Implementation-evaluation.md) for native output identity/revision, model/tool counts, packed-consumer evidence, lint findings and limits. Source compilation, focused tests, package-root packed smoke, version/lock checks, documentation links and strict OpenSpec validation passed. Test-source typechecking was run and exposed unrelated stream-type diagnostics in existing Mastra/Genie modules; no remaining diagnostic was in the changed slides tests. The neutral smoke is programmatically validated, not visually approved or accepted as Northstar composition parity. No latency or token reduction is claimed. No second release or deployment was run.
