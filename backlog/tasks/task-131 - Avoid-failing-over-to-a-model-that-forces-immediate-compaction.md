---
id: TASK-131
title: Avoid failing over to a model that forces immediate compaction
status: Backlog
assignee: []
created_date: '2026-12-23T18:10:17Z'
labels:
  - backend
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/plugin.ts
priority: medium
type: bug
ordinal: 79000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the December 23, 2026 recovery failure the session held about 786K tokens on Claude Opus 5.6 (1M context, compaction near 850K). Failover picked GPT-6.3 Astra (922K input limit, compaction near 784K), which triggered compaction immediately.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Failover skips, or ranks last, a model whose compaction threshold is below the current session size
- [ ] #2 A test covers failover from a large session to a smaller-context candidate
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
