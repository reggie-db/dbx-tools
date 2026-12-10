# Active bugs

Keep reproducible, unresolved defect notes here. Move resolved or abandoned
investigations to `docs/archived/bugs`.

- [Idle Lakebase endpoint connection timeout](2026-12-04-lakebase-idle-endpoint-connection-timeout.md): investigating connection establishment during AppKit startup.

- [Missing tool input in Mastra UI streams](2026-12-08-mastra-tool-input-stream.md): bridge fix and deterministic regression complete; awaiting user replay.

- [Bun test worker orphaned after runner exit](2026-12-08-bun-test-worker-orphaned-after-runner-exit.md): native guard and Bun lifecycle tests complete; the original CPU-spin trigger and unguarded-descendant signal cleanup remain open.

- [Created slide deck receives no content writes](2026-12-09-created-slides-deck-not-targeted.md): native per-call targeting and host guidance pass local checks; publication and approved model verification remain pending.

- [Chat event stream differs from the reference](2026-12-09-chat-event-stream-parity/README.md): source corrections and focused/native application checks complete; broader stable-checkpoint browser acceptance remains open.

- [Slides MCP startup and browser proxy](2026-12-09-slides-mcp-empty-catalog.md): deployed chat/MCP startup and replay export verified; browser deck-list requests still fail the same-origin check.

See [archived bugs](../archived/bugs/README.md) for resolved, abandoned, and
obsolete reports.
