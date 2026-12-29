---
id: TASK-152
title: Update lfp-common packages to 1.1.1
status: Done
assignee:
  - '@claude'
created_date: '2026-12-29T19:26:06Z'
updated_date: '2026-12-29T20:19:09Z'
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
- [x] #1 loqkit and pynect resolve at 1.1.1 where this repository declares them, with the chanx client pynect requires
- [x] #2 The generated Python Node runtime is regenerated from the upgraded packages
- [x] #3 Package discovery refreshes started from different working directories share one lock
- [x] #4 @dbx-tools/core cross-process locks are provided by loqkit and Bun and Node processes still exclude each other
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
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

Update to 1.1.1: pyfig 1.1.1 accepts tar ^8.1.12, which the registry serves. core withFileLock uses only the loqkit polling layer; acquireFileLock, backends, onAcquire, onWait and timeoutMs are removed. The Python bindings generator leaves fs-ext external.
Validation: compile passed. 42 focused tests passed, including Bun and Node lock holders started from another directory. A ws:// catalog source loaded through pynect 1.1.1 and @chanx-js/client 201.0.0 against a local stub server. bun run test has one failure that is also on main: packages/js/node/appkit-mastra/AGENTS.md is 8194 bytes against a limit of 8192.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
loqkit and pynect are at 1.1.1 and @chanx-js/client is at 201.0.0. @dbx-tools/core file locks and package discovery use loqkit. Releases through 0.11.106 use a different lock file, so their processes must stop before a newer release runs against the same state. @dbx-tools/dbx-model-catalog 0.6.0 still declares pynect 1.0.0 and @chanx-js/client 2.3.2 as exact optional peers; a catalog release with wider ranges removes that mismatch. @dbx-tools/slides 0.1.9 still brings loqkit 1.0.0.
<!-- SECTION:FINAL_SUMMARY:END -->
