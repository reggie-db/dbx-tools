---
id: doc-65
title: Missing tool input in Mastra UI streams
type: other
created_date: '2026-12-11T22:43:50Z'
updated_date: '2026-12-11T22:47:50Z'
---
> Imported supporting material for [TASK-82](../../../tasks/task-82%20-%20Missing-tool-input-in-Mastra-UI-streams.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: fixed-awaiting-user-verification
created: 2026-12-08
---

# Missing tool input in Mastra UI streams

## Report and evidence

The reported AI SDK rejection contains exactly these fields:

```json
{
  "type": "tool-input-available",
  "toolCallId": "call_e8fafd91-0f23-4b04-80e0-e3c7d54067cf",
  "toolName": "presentation__deck_copy"
}
```

This is an AI SDK UI protocol violation, not an MCP action input-schema dialect
failure. No native presentation server change is involved in this fix.
The native sidecar owner also reports that its current 51-tool catalog does not
include `deck_copy`. However, the existing local snapshot
`.tmp/apple-deck-debug/native-definitions.json`, last modified at
2026-12-08 03:20:32 UTC, contains 177 native definitions including `deck_copy`.
That historical definition requires `id`, `name` and `baseRevision`. It is not
the current 51-tool catalog, but proves the tool name existed in an earlier
catalog; do not label it hallucinated just because it is absent now. The
reported chunk alone cannot identify which catalog the request used.

Installed source establishes the failing bridge path:

- `@mastra/core` 1.86.0 `stream/types.d.ts` declares `ToolCallPayload.args`
  optional. Its `stream-DVy0Z-m0.js` tool-call conversion leaves args undefined
  for missing or unparseable raw provider input. This is one possible origin,
  not proof of the provider response in the reported call.
- `@mastra/ai-sdk` 1.12.1 `convertMastraChunkToAISDKv5` assigns
  `chunk.payload.args` to `input`; the v6/v7 conversion delegates to it.
  `convertFullStreamChunkToUIMessageStream` unconditionally maps tool calls to
  `tool-input-available` with that input. JSON serialization omits undefined.
  The installed bridge exposes no invalid-input callback or conversion option;
  its experimental transform runs before UI conversion. Unlike AI SDK 7's
  `toUIMessageChunk`, it has no invalid-tool-call branch.
- `ai` 7.0.183 `uiMessageChunkSchema` requires input on both
  `tool-input-available` and `tool-input-error`. An absent property is not a
  valid empty-object input.
- The regression sends an optional-args native Mastra chunk through the installed
  `toAISdkStream`, SSE response serialization and `parseJsonEventStream` using
  the unchanged `uiMessageChunkSchema`. Without the fix it reproduces the
  reported rejection for both absent args and explicitly undefined args.

Existing Phoenix was queried read-only across `default`, `dbx-tools-js-demo`
and `dbx-tools-appkit-demo` for spans since 2026-12-08 04:10 UTC: all returned
zero spans and no next cursor. Default's latest span was at 04:03:06 UTC.
These queries were performed by the consumer investigation, not the upstream
owner. The reported event has no known timestamp, so this query range is not
an established failure window. The upstream owner confirms that its only
evidence is the user's pasted validator error: no request URL, thread ID,
run ID, trace ID, preceding raw deltas, UI location or exact timestamp was
provided, and it captured no network/SSE/tool deltas.
Thus the bridge contract defect is reproduced, but
whether this particular provider omitted, truncated or otherwise lost the
arguments remains unconfirmed. Do not infer that the model emitted `{}`.

## Fix and ownership

`packages/js/node/appkit-mastra/src/_tool-input.ts` completes the deficient
native UI conversion at the existing shared SSE response boundary in `chat.ts`.
This covers ordinary POST streams and durable GET observation without changing
model execution, MCP schemas, native validators or presentation storage.

- Defined terminal input wins unchanged, including `{}`, null and falsy values.
- Only missing/undefined terminal input can use accumulated, strictly parsed
  complete JSON deltas for the same tool call. No JSON repair or empty-input
  default is performed. Recovery here changes display input only, never tool
  execution or argument validation.
- Malformed/incomplete nonempty deltas become native `tool-input-error` with the
  original raw text and an explicit error. Empty/whitespace/no deltas become a
  native stream `error`, because even `tool-input-error` requires an input.
- Results cannot turn a rejected input into successful execution UI. Native
  execution errors following rejected input remain native stream errors;
  execution errors after valid inputs keep their normal tool-output semantics.
- Streams that end before a terminal tool call report a native stream error.
- State is stream-local and released at step completion. The original absent
  versus undefined distinction is already erased by Mastra's converter; both
  are invalid, neither is treated as `{}`. Direct boundary diagnostics still
  distinguish a missing property from a present undefined property.

## Validation and remaining work

Deterministic tests live in
`packages/js/node/appkit-mastra/test/tool-input.test.ts`. They exercise the
installed producer and real serialized native validation, including the
unfixed rejection, defined inputs, strict delta recovery, malformed/incomplete
JSON, empty arguments and native execution failures.

Validation completed:

- 35 tests pass across the new regression and existing chat route suite using
  `bun test --isolate --timeout 0` (including durable cancellation).
- The owning package source typecheck and strict regression-test typecheck pass.
- Focused ESLint and Prettier checks pass.
- Repository-wide `bun run slop:review` passes its hard gate (1,294 files).
- `bun run docs:link-check` validates all 232 generated Markdown pages.

Release remains held for the user's live replay. No demo, browser, server,
Docker container or service was started, restarted or stopped for this change.
No release, deploy, commit or push was performed.
