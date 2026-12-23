---
id: doc-73
title: Slides tool payload transforms
type: other
created_date: '2026-12-11T22:43:56Z'
updated_date: '2026-12-11T22:47:53Z'
---
> Imported supporting material for [TASK-88](../../../tasks/task-88%20-%20Slides-tool-payload-transforms.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: active
created: 2026-12-10
specs: none
---

# Slides tool payload transforms

## Scope

Prevent large native dbx-slides MCP tool inputs and outputs from being copied
verbatim into browser streams, approval cards, durable Raw Events, and persisted
chat transcripts. Keep the complete payload available to the active tool call
and the current agent loop so slide reads, writes, validation, and approval
continue to use the native dbx-slides contract.

This is a Slides-owned presentation and transcript policy. The generic Mastra
integration may provide the extension point and native wiring, but it must not
contain a list of Slides tool names or understand slide document schemas.

## Current implementation boundary

The provider extension and Slides projections now use Mastra's native
`ToolPayloadTransform`. They protect the transformed display and transcript
fields, including the approval card, without wrapping tool execution or changing
the model-visible result.

The pinned Mastra durable-agent path does not yet apply the transcript transform
to two framework-owned copies:

- `message.content.metadata.pendingToolApprovals[*].args`
- `providerMetadata.mastra.modelOutput`

Those copies remain outside the current guarantee. The non-durable loop in the
same Mastra release already attaches transform metadata to pending approval
state, but the durable workflow does not. Do not add an AppKit memory wrapper or
patch the installed package to duplicate that framework behavior. Complete the
persisted-metadata portion when the native durable path applies the same
transform, then enable the pending assertions in the end-to-end test.

## Evidence

A captured durable turn replay contains a `slides_deck_insert_slide` call whose
input is approximately 2.9 KB. The same complete slide document appears in the
following events:

1. `tool-input-available`
2. `data-tool-call-approval`
3. the browser approval card arguments
4. the downloaded Raw Events replay

The same turn also contains multi-kilobyte outputs from skill reads and slide
reads. Those outputs are required by the model during the active turn, but the
browser and persisted transcript do not need the complete skill file or slide
document.

The replay ends in a suspended approval state. The generic terminal error in
that replay is not evidence that the native slide write failed.

## Native Mastra capability

The pinned `@mastra/core` 1.86.0 release already owns this behavior through
native tool payload transforms:

- `transform.display` controls tool payloads serialized into browser-facing
  streams.
- `transform.transcript` controls tool payloads written into user-visible
  transcript and memory persistence.
- The supported phases include input, input delta, output, error, approval,
  suspend, and resume.
- The tool still receives the complete validated input and the application still
  receives the complete raw output.
- `toModelOutput` is separate. It controls what the model sees after tool
  execution and must not be used for this change.
- When a transform is configured without an input-delta transform, Mastra
  suppresses raw incremental argument chunks rather than leaking an
  untransformed partial payload.

`ToolCallFilter` does not solve this problem. It changes later provider prompts
only and intentionally keeps the original tool calls in memory and UI history.
An output processor alone is also insufficient because the browser receives
stream chunks before final output persistence.

## Ownership decision

### `@dbx-tools/appkit-slides`

Own the Slides-specific payload projection policy. It knows which native tool
inputs and outputs are large, which identifiers are safe and useful, and which
fields an approval card must retain.

The package must derive behavior from the discovered native definition and
stable schema fields. It must not maintain a second tool catalog, copy native
input schemas, or reimplement tool execution.

### `@dbx-tools/appkit-mastra`

Own one service-agnostic MCP-provider extension point that attaches a native
Mastra `ToolPayloadTransform` to hydrated MCP tools. The host may pass the
provider's discovered `SerializableMCPToolDefinition` to the provider policy.
It must not hard-code Slides tool names, slide fields, or Slides summaries.

Hydration must remain native:

1. discover and cache native MCP definitions;
2. hydrate executable tools through `MCPClient.toolsFromDefinitions`;
3. attach the provider-supplied native transform to the matching hydrated tool;
4. do not wrap `execute`, replace schemas, or alter approval predicates.

Tool-level transforms are preferred over one agent-wide transform. A tool-level
transform applies only to the provider tools that declare it and avoids a global
fallback that could replace unrelated tool payloads with placeholders.

### `dbx-slides`

Keep the native MCP schemas and execution unchanged. A transform is a runtime
function and cannot be transported as an MCP JSON definition. dbx-slides may
continue to expose annotations and metadata that help classify tools, but the
AppKit Slides plugin owns the application-facing projection policy.

### `@dbx-tools/ui-mastra`

Render the transformed payload supplied by Mastra. Do not add a second UI-only
redaction layer. A UI-only layer would leave persisted memory and Raw Events
unchanged.

Approval-button contrast is a separate UI defect and should be fixed and tested
in `@dbx-tools/ui-mastra`, not folded into the payload policy.

## Proposed provider contract

Extend `MastraMcpProvider` with an optional callback that returns a native
Mastra tool transform for one discovered definition. The exact exported name
should follow the package's existing naming conventions, but the contract should
be equivalent to:

```ts
mastraMcpToolTransform?(
  definition: SerializableMCPToolDefinition,
): ToolPayloadTransform | undefined;
```

Requirements:

- The callback runs against the cached native definition and performs no network
  calls.
- Returning `undefined` leaves that tool unchanged.
- The transform is attached after native hydration and before the tool map is
  supplied to the agent.
- Provider callbacks remain referentially stable for a plugin instance.
- The generic package imports `ToolPayloadTransform` from `@mastra/core/tools`;
  it does not redeclare the transform contract.
- Skill-discovery tools created by `appkit-mastra` remain separate unless the
  Slides provider explicitly owns their payload policy through the same native
  tool surface.

If native Mastra exposes a direct transform option on
`toolsFromDefinitions` before implementation begins, use that option instead of
post-hydration assignment. Do not add a wrapper when the pinned API already
provides an equivalent configuration point.

## Slides projection policy

Use the native tool name and discovered schema to select a projection. Unknown
or newly added tools default to no transform until a safe summary is defined.
Do not silently redact every tool from the provider with one generic object
walker.

Every selected tool configures both `display` and `transcript` targets. The two
targets should normally return the same safe shape so live UI, reloaded chat,
memory, and Raw Events agree.

### Common fields to retain

Retain fields when present and type-valid:

- tool name and native title, supplied outside the transformed payload by Mastra;
- `targetDeck`;
- `slideId` or slide `id`;
- slide `title`;
- `sectionId`;
- insertion position such as `after`, `before`, or index;
- `baseRevision` and resulting `revision`;
- operation counts, validation status, and concise native error text;
- skill name and requested relative path;
- a bounded summary such as block count, asset count, or character count when it
  can be computed without interpreting customer content.

Never retain complete slide blocks, notes, evidence text, table rows, asset
bytes, skill file contents, rendered HTML, or another nested document merely
because the field is present.

### Read and skill tools

For skill metadata and skill-file reads:

- input: retain skill name and relative path;
- output: retain skill name, relative path, and bounded size metadata;
- keep the complete skill contents available to the current model step.

For deck and slide reads:

- input: retain deck and requested slide identifiers;
- output: retain deck id, slide id/title, revision, section, and bounded counts;
- omit the complete slide document, notes, assets, render payload, and theme
  details from display and transcript targets;
- keep the complete result available to the current model step.

### Mutation tools

For insert, update, patch, move, and delete operations:

- input: retain the explicit deck target, revision, affected slide identifier and
  title, section, position, and a concise operation summary;
- omit complete slide documents, mutation arrays, block trees, notes, evidence,
  table data, and embedded assets;
- approval: use the same concise mutation summary so the user can identify the
  deck, slide, operation, and revision before approving;
- output: retain the resulting revision, affected identifiers, native status,
  and concise verification summary.

The approval projection must remain decision-useful. A placeholder such as
`payload unavailable` is not sufficient for a write approval.

### Errors and suspension

- Preserve a bounded native error message and identifiers needed to retry or
  diagnose the operation.
- Remove raw request documents and response bodies from error payloads.
- Preserve the tool call id and run metadata owned by Mastra.
- Apply the same safe input summary to approval and suspension metadata so a
  reloaded pending approval does not recover the raw slide document from thread
  metadata.

## Memory and model behavior

The active tool execution and current loop continue to use raw values. The
persisted transcript contains only the transformed values. On a later turn, the
model must re-read the current slide or deck through the native tool instead of
recovering a stale complete slide document from chat history.

This is intentional. The deck service is the source of truth, and writes are
revisioned. Retaining old slide documents in memory increases prompt size and
can encourage stale writes.

Do not use this change to filter raw inputs from the active model step or the
native executor. Do not change `toModelOutput` unless a separate model-context
measurement proves it is needed.

## Raw Events and observability boundary

Raw Events are durable replay of the client-visible run and must contain the
same transformed Slides payloads as the browser stream. Tests must prove this;
do not assume transcript transformation also changes replay.

Mastra tracing and application logs are a separate observability boundary. This
plan does not authorize removing execution inputs from secured traces when they
are required for debugging. Inspect the pinned tracing behavior during
implementation. If traces retain complete slide documents, document that fact
and open a separate observability-redaction item if the trace store is not an
acceptable location for that data.

## Other tools in the captured replay

`search_tools` is the only significant non-Slides filtering candidate in the
captured replay. Its approximately 2.2 KB result repeats tool descriptions that
the active model step needs for selection but the browser and later transcript
do not need. Handle this separately in `@dbx-tools/appkit-mastra`, not through
the Slides provider policy.

For display and transcript targets, retain the search query, result count, tool
names, scores, and any `loaded` array while omitting repeated descriptions. The
`loaded` field must remain when search auto-loading is enabled because it is
part of the persisted tool-availability state.

Do not broadly filter `load_tool`. Its captured output is small, and Mastra's
context-backed tool store reads `loaded` and `alreadyLoaded` from persisted tool
history to reconstruct available tools after reload or approval suspension. Its
display message may be shortened, but those arrays must remain in the
transcript.

Keep `data-tool-progress` and `tool_status` unchanged. They are concise
operational history rather than raw tool documents and help explain the turn's
state.

## Progress

Work happens on branch `feature/slides-tool-payload-transforms`.

### 2026-12-10: native capability confirmed

- `@mastra/core` 1.86.0 reads `tool.transform` in its tool payload pipeline
  (`applyToolPayloadTransformToChunk`). It maps `tool-call`, `tool-result`,
  `tool-error`, `tool-call-approval`, `tool-output-denied` and
  `tool-call-suspended` chunks to the transform phases. `@mastra/ai-sdk`
  1.12.1 emits the transformed `input`, approval `args` and `suspendPayload`
  to the browser.
- The core tool builder copies `originalTool.transform` when it converts tools
  for a run, so a transform set on a hydrated tool before the agent receives
  the tool map takes effect for that run.
- `@mastra/mcp` 2.12.0 has no transform option on `toolsFromDefinitions`,
  `toolFromDefinition` or the server definition. The host therefore assigns
  the provider-supplied transform to the freshly hydrated tool. Tools are
  rebuilt on every resolve, so no state is shared between callers.
- Hydrated MCP tools return `structuredContent` as the output when the tool
  declares an output schema. Otherwise, and for errors, they return the
  `{ content, isError }` envelope. Projections handle both shapes.
- The dbx-slides catalog has 179 tools. Large payloads come from a few stable
  schema properties: inputs `slide`, `mutations` and `block`; outputs `slide`,
  `slides`, `render` and `assets`. The Slides policy selects tools by these
  discovered properties, so it needs no copied tool list.
- Still to verify (Ticket 04): whether durable Raw Events serialize the raw
  Mastra chunk, whose `payload.args` would still carry the original document.

### 2026-12-10: Phase 1 complete

- `MastraMcpProvider.mastraMcpToolTransform(definition)` returns a native
  `ToolPayloadTransform` for one discovered definition, or undefined.
- `registerMCP` hydrates through `toolsFromDefinitions`, then assigns each
  returned transform to the matching tool (`mcpMetadata.serverName` plus the
  native `serverName_toolName` id). Execution, schemas, approval callbacks,
  annotations and MCP metadata are unchanged.
- Test: two providers in one host; only the selecting provider's chosen tools
  receive the transform, the other provider and the MCP skill tools are
  unchanged, execution still receives the raw input, and a later resolve
  reattaches the transform to the rebuilt tool.

## Implementation tasks

### Phase 1: generic provider extension

1. Add the optional transform callback to `MastraMcpProvider` using the native
   Mastra and MCP types.
2. In `registerMCP`, retain the association between each hydrated tool, its
   server/provider, and its cached native definition.
3. Attach the provider transform without wrapping execution or altering native
   schemas, MCP metadata, approval callbacks, titles, or tool ids.
4. Keep tools from providers without the callback byte-for-byte equivalent in
   behavior.
5. Add focused tests for two providers in one agent to prove a transform from
   one provider cannot affect the other.

### Phase 2: Slides transform implementation

1. Add a Slides-owned module for native payload summaries and transform
   selection.
2. Select tools by native name plus discovered schema/metadata. Keep all
   selection in `appkit-slides`.
3. Implement deterministic, bounded projections for skill reads, deck reads,
   slide reads, and revisioned mutations.
4. Configure both display and transcript targets, including approval and
   suspension phases.
5. Document the behavior in the `appkit-slides` README without listing a copied
   native tool catalog.
6. Update the package `AGENTS.md` to state that large Slides payloads use native
   tool transforms and that raw document fields must not be added to approval or
   transcript summaries.

### Phase 3: UI and durable replay verification

1. Add an integration fixture with a large slide document and a
   revisioned approval-gated insert.
2. Capture the live AI SDK stream and durable Raw Events replay.
3. Persist and reload the Mastra thread.
4. Resume the approved tool call and verify the native executor received the
   complete original input.
5. Verify the model can continue after execution and receives the complete
   current-turn result expected by the native tool contract.

## Tests

### `@dbx-tools/appkit-mastra`

- provider callback receives the correct cached definition;
- only matching hydrated tools receive a transform;
- tools from other MCP providers remain unchanged;
- tool ids, titles, annotations, `needsApprovalFn`, execution, and MCP metadata
  survive hydration;
- display input deltas do not leak raw values when only a complete-input
  transform is defined;
- a transform failure uses Mastra's fail-closed placeholder and never falls back
  to the raw payload;
- the native provider path still passes published-plugin registration and
  discovery tests.

### `@dbx-tools/appkit-slides`

- skill-file contents are absent from display and transcript output;
- full slide documents and notes are absent from read output;
- full inserted or updated slide documents are absent from input, approval,
  suspension, and transcript payloads;
- deck, slide, revision, section, and operation identifiers remain visible;
- unknown tools receive no transform;
- malformed or unexpected input produces a bounded safe summary without
  throwing;
- approval summaries remain sufficient to distinguish two writes to different
  decks or slides.

### End-to-end assertions

Use a unique sentinel string inside slide body text, notes, a table cell, and a
skill file. Assert that the sentinel:

- reaches the native tool executor where required;
- is available to the current agent loop where required;
- is absent from browser SSE chunks;
- is absent from approval card arguments;
- is absent from persisted thread messages and pending-approval metadata;
- is absent from durable Raw Events replay;
- remains absent after reload and approval resume.

Do not assert only on payload size. Check forbidden fields and sentinel values.

## Validation

Run focused package validation before broader repository checks:

1. `@dbx-tools/appkit-mastra` typecheck and focused MCP/tool-transform tests.
2. `@dbx-tools/appkit-slides` typecheck and focused projection tests.
3. Published plugin import and native MCP registration/discovery test.
4. Frozen Bun install and generated-source freshness checks if dependency or
   Projen inputs change.
5. Package builds for `appkit-mastra` and `appkit-slides`.
6. Durable replay probe against the local demo.
7. Live browser approval, reload, approve, and resumed completion check.
8. `bun run slop:review`, formatting, and documentation link checks before a
   release.

Do not release, deploy, or update a consuming application until the user
separately authorizes that step.

## Non-goals

- changing dbx-slides MCP execution or revision semantics;
- hiding tool identity, deck target, slide identity, or revision from users;
- replacing native Mastra memory, approval, or replay storage;
- filtering every MCP provider through Slides rules;
- changing model-serving workspace routing;
- fixing the approval button foreground contrast in this change;
- using `ToolCallFilter` as a substitute for display and transcript transforms;
- retaining a parallel unredacted browser event collector.

## Completion criteria

The change is complete when a large approval-gated Slides mutation executes with
its full native input, while the browser, approval UI, persisted transcript,
pending-approval metadata, and durable Raw Events expose only the bounded
Slides-owned summary. Reloading and approving the turn must complete normally,
and unrelated MCP tools must retain their existing payload behavior.
