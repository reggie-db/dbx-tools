---
id: TASK-112
title: Drive AI Decide selectors from model catalog tiers
status: Backlog
assignee: []
created_date: '2026-12-15T05:28:43Z'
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
- [ ] #1 The legacy `ModelClassSchema`, `ModelClass`, `chat-thinking`, `chat-balanced`, and `chat-fast` contract and all local chat model classification/bucketing are removed across dbx-tools without compatibility aliases.
- [ ] #2 All affected configuration and consumers use the model catalog tier contract directly; embeddings and other non-chat models are separated by catalog capability or task metadata rather than a dbx-tools model-class bucket.
- [ ] #3 AI Decide owns no independent tier names, ordering, model membership, or objective-to-bucket mapping; these values are read from the model catalog and automatically reflect catalog tier additions, removals, and renames.
- [ ] #4 OpenCode exposes `AI Decide - Auto` plus one `AI Decide - <catalog tier display name>` selector for each eligible catalog tier, using catalog tier identifiers for stable selector IDs.
- [ ] #5 The Prophet, Elite, Jackal, and Grunt selector names, IDs, descriptions, and mappings are removed from runtime code, generated output, tests, and current documentation.
- [ ] #6 `AI Decide - Auto` considers all eligible models across every eligible catalog tier, while a tier-specific selector restricts selection to eligible models in that catalog tier; existing hard compatibility, availability, and authorization constraints still apply.
- [ ] #7 Tests use catalog-owned tier fixtures to prove cross-tier Auto selection, tier-restricted selection, dynamic selector naming, and exclusion of non-chat models without relying on fixed tier names.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
