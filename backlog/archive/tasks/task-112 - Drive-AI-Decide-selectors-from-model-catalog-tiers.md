---
id: TASK-112
title: Drive AI Decide selectors from model catalog tiers
status: Done
assignee:
  - '@codex'
created_date: '2026-12-15T05:28:43Z'
updated_date: '2026-12-15T06:30:58Z'
labels: []
dependencies: []
references:
  - packages/js/shared/model/src/contracts.ts
  - packages/js/node/model/src/classify.ts
  - packages/js/node/opencode-model-provider/src/selectors.ts
  - packages/js/node/opencode-ai-decide
  - >-
    backlog/docs/specs/workspace-model-catalog/doc-277 -
    Specification-workspace-model-catalog.md
priority: medium
type: refactor
ordinal: 51000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The model catalog is adding tier metadata, but the tier set, identifiers, and display names are still under active development. dbx-tools currently owns a second drift-prone classification surface through `ModelClassSchema`, the `chat-thinking` / `chat-balanced` / `chat-fast` classes, local classifier buckets, and the character-named AI Decide modes Prophet, Elite, Jackal, and Grunt. Once the catalog tier contract is available, the model catalog must be the sole owner of tier identity, naming, ordering, and model membership. Do not freeze the current provisional tier set in dbx-tools. Keep `AI Decide - Auto` as the cross-tier selector and derive tier-specific AI Decide selectors directly from catalog metadata.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The legacy `ModelClassSchema`, `ModelClass`, `chat-thinking`, `chat-balanced`, and `chat-fast` contract and all local chat model classification/bucketing are removed across dbx-tools without compatibility aliases.
- [x] #2 All affected configuration and consumers use the model catalog tier contract directly; embeddings and other non-chat models are separated by catalog capability or task metadata rather than a dbx-tools model-class bucket.
- [x] #3 AI Decide owns no independent tier names, ordering, model membership, or objective-to-bucket mapping; these values are read from the model catalog and automatically reflect catalog tier additions, removals, and renames.
- [x] #4 OpenCode exposes `AI Decide - Auto` plus one `AI Decide - <catalog tier display name>` selector for each eligible catalog tier, using catalog tier identifiers for stable selector IDs.
- [x] #5 The Prophet, Elite, Jackal, and Grunt selector names, IDs, descriptions, and mappings are removed from runtime code, generated output, tests, and current documentation.
- [x] #6 `AI Decide - Auto` considers all eligible models across every eligible catalog tier, while a tier-specific selector restricts selection to eligible models in that catalog tier; existing hard compatibility, availability, and authorization constraints still apply.
- [x] #7 Tests use catalog-owned tier fixtures to prove cross-tier Auto selection, tier-restricted selection, dynamic selector naming, and exclusion of non-chat models without relying on fixed tier names.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Restore TASK-112 on the active branch and upgrade the Projen-owned catalog dependency to the deployed v0.4 contract once it is available through the configured registry.
2. Replace the shared model-class wire contract with catalog-owned model-group types and memberships; separate non-chat models through catalog type, task, and modality fields.
3. Remove local chat classification, class ceilings, fallback buckets, and class-derived defaults across model resolution, gateway, search, CLI, AppKit configuration, generated exports, and documentation.
4. Rework AI Decide candidates and OpenCode selector registration around the catalog selection feed: Auto spans all eligible groups and one selector is generated per catalog definition using its stable id and guidance.
5. Replace fixed Prophet, Elite, Jackal, and Grunt runtime code and tests with catalog-owned group fixtures and dynamic selector assertions.
6. Run one owner-driven Projen synthesis, refresh the Bun lockfile, validate affected packages and generated artifacts, then record evidence and remaining deployment-dependent checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 15, 2026 start: located TASK-112 on the prior TASK-111 planning branch; it was not included in the TASK-111 implementation merge. Restored the existing task record onto the active branch. Catalog ownership review found dbx-model-catalog v0.4.0 release and check workflows in progress. The v0.4 source exports ModelGroup, TierId, TierDefinition, TierMembership, ModelGroupSchema, group definition/membership schemas, and ModelCatalogClient.selection(); current dbx-tools remains pinned to 0.3.6.

December 15, 2026 implementation: upgraded the Projen-owned catalog dependency to @dbx-tools/dbx-model-catalog ^0.4.0 and replaced dbx-tools ModelClass ownership with catalog ModelGroup definitions, memberships, display metadata, ordering, and guidance. Removed chat-thinking/chat-balanced/chat-fast, class ceilings and buckets, and the Prophet/Elite/Jackal/Grunt selector surface. OpenCode now publishes Auto plus selectors generated from accessible catalog groups; group requests remain group-restricted across selection and retries. Embeddings are separated through catalog type/task metadata, including llm/v1/embeddings. Updated gateway, Mastra, Graphiti, CLI, generated bindings, package docs, and current guides.

Validation: affected JavaScript/TypeScript package suites passed (shared-model 23, model 89 plus focused 44, shared-model-gateway 31, appkit-model-gateway 166, shared-graphiti 8, appkit-memory 23, appkit-mastra 283, opencode-model-provider 16, opencode-ai-decide 22, CLI 125, appkit-generator 79). Graphiti focused Python tests passed 38 with one smoke deselected; the repository Python lane passed 124 with 29 smoke tests deselected. bun install, frozen install, lockfile check, version check, docs link/readme checks, generated binding checks, graphiti sync, TypeScript compile, legacy-reference scans, git diff check, and the hard AI-SLOP review passed. The full build reached and passed compile, Python, integration, and documentation lanes, then remained red only on unchanged origin/main baseline files: appkit-mastra genie.ts ESLint duplicate imports, seven formatter files, and appkit lakebase-readiness.ts findings in projen/test/error-logging.test.ts. None of those files differ from origin/main.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced dbx-tools-owned model classes and fixed AI Decide personalities with the deployed model catalog v0.4 group contract. Runtime selectors, candidate membership, descriptions, routing guidance, gateway headers/events, Graphiti defaults, configuration, tests, generated bindings, and current documentation now follow catalog-owned groups dynamically. Focused and cross-package validation, compile, Python, docs, lockfile, generated-source, and structural review checks passed; repository-wide validation still reports only unchanged baseline lint/format/error-logging failures recorded in the implementation notes.
<!-- SECTION:FINAL_SUMMARY:END -->
