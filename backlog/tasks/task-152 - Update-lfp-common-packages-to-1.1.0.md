---
id: TASK-152
title: Update lfp-common packages to 1.1.0
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-29T19:26:06Z'
updated_date: '2026-12-29T19:47:55Z'
labels: []
dependencies: []
ordinal: 19000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The repository consumes loqkit and pynect from regbo/lfp-common at 1.0.0 while 1.1.0 is published. Package discovery also leaves the loqkit namespace unset, so it follows the working directory and processes sharing one cache directory do not exclude each other.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 loqkit and pynect resolve at 1.1.0 where this repository declares them, with the chanx client pynect requires
- [ ] #2 The generated Python Node runtime is regenerated from the upgraded packages
- [x] #3 Package discovery refreshes started from different working directories share one lock
- [ ] #4 @dbx-tools/core cross-process locks are provided by loqkit and Bun and Node processes still exclude each other
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Bump loqkit (projenrc/packages/node.ts), pynect and @chanx-js/client (projenrc/catalog.ts); synthesize and install.
2. Give the discovery lock a fixed loqkit namespace and test two working directories against one cache.
3. Regenerate the Python Node runtime, round-trip the WebSocket catalog source, and validate.

4. Back @dbx-tools/core file locks with loqkit, dropping the lease and backend API, and update callers, tests and the README.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
loqkit is at 1.1.0 (no API or behaviour change over 1.0.0). The discovery lock now has a fixed namespace and disables native flock; the new two-directory test ran two scans without the namespace and one with it.
pynect stays at 1.0.0 and @chanx-js/client at 2.3.2: pynect 1.1.0 needs pyfig 1.1.0, which needs tar ^8.2.3, not yet served by the registry (seven-day hold). @dbx-tools/dbx-model-catalog 0.6.0 also pins pynect 1.0.0 and @chanx-js/client 2.3.2 as exact peers, so it needs a release first.
@dbx-tools/slides 0.1.9 and pyfig 1.0.0 still bring loqkit 1.0.0 transitively.
Validation: bun run build passed; package discovery smoke test 12 pass.
<!-- SECTION:NOTES:END -->
