---
id: doc-69
title: Active bugs
type: other
created_date: '2026-12-11T22:43:53Z'
updated_date: '2026-12-23T18:10:15Z'
---
# Active bugs

Keep reproducible, unresolved defect notes here. Move resolved or abandoned
investigations to `backlog/archive/docs/history/documents/bugs`.

- [Idle Lakebase endpoint connection timeout](doc-63%20-%20AppKit-startup-times-out-against-an-idle-Lakebase-endpoint.md): readiness wait shipped; verify startup against an idle endpoint (TASK-80).

- [Missing tool input in Mastra UI streams](doc-65%20-%20Missing-tool-input-in-Mastra-UI-streams.md): bridge fix and deterministic regression complete; awaiting user replay.

- [Bun test worker orphaned after runner exit](../../../archive/docs/work/bugs/doc-64%20-%20Bun-test-worker-orphaned-after-runner-exit.md): guard shipped and TASK-81 closed; the cause of the original CPU spin and cleanup of unguarded or non-Bun descendants remain unexplained or out of scope.

- [Created slide deck receives no content writes](doc-67%20-%20Created-slide-deck-receives-no-content-writes.md): native per-call targeting and host guidance pass local checks; verify an approved model write after resume (TASK-83).

Completed: [Chat event stream differs from the reference](2026-12-09-chat-event-stream-parity/doc-66%20-%20Chat-event-stream-differs-from-the-reference.md). TASK-3 records browser acceptance. TASK-105 tracks the later reasoning and profile-label checks.

See [archived bugs](../../../archive/docs/history/documents/bugs/doc-13%20-%20Archived-bugs.md) for resolved, abandoned, and
obsolete reports.
