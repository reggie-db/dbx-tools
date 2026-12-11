---
id: doc-12
title: Presentation tool discovery and large input schemas
type: other
created_date: '2026-12-11T22:43:14Z'
updated_date: '2026-12-11T22:58:07Z'
---
> Imported supporting material for [TASK-32](../../../../tasks/task-32%20-%20Presentation-tool-discovery-and-large-input-schemas.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: done
created: 2026-12-07
closed: 2026-12-08
severity: high
specs: [packages/js/node/appkit-presentation/README.md]
decisions: none
---

# Presentation tool discovery and large input schemas

## Outcome

The independently released dbx-slides `v2026.12.8-dbx.1` MCP preserves the
draft-7 marker on input and output schemas and uses Zod's native reference reuse
for repeated input definitions. Mastra hydrates the large presentation
contracts without tuple compilation errors, and the reference-based inputs
remain materially smaller without dropping fields or weakening validation.

The release regression test lazily installs the published archive through
`@dbx-tools/core` `bin.ensure()`, starts its native MCP over stdio, round-trips
the wire definitions through `MCPClient.toolFromDefinition`, validates a
complete `deck_insert_slide`, rejects an extra root key, and executes two
`deck_update_slide` mutations in one revision-safe call. The resulting slide
contains both changes at revision 1. No presentation-specific or shared chat
step budget changed.

## Observed failure

The request `create a deck for apple` searched three times and incorrectly
reported that creation was unavailable. The native catalog includes
`deck_create`; broad searches ranked slide creation, share links, and copying
above it. A top-five result page was mistaken for the complete capability set.

Subsequent live replays reached native deck creation and conversation selection.
They did not complete authoring: automatic schema loading produced requests over
one million input tokens, and further requests encountered workspace
token-per-minute limits. No complete Apple-deck generation is claimed.

## Lossless export experiment

Measured against Turboslide's action schemas at source revision
`61a3e1e6a647ea64f769be2d3fee4210da52fed6`, using installed Zod 4.6.7.
Sizes are compact serialized JSON character counts, including the dialect
marker. The reference sizes remain unchanged through native MCP cached-tool
hydration and Mastra's `standardSchemaToJSONSchema` input conversion.

| Native input         | Default inline export | `reused: "ref"` export |
| -------------------- | --------------------: | ---------------------: |
| `deck_create`        |                   745 |                    810 |
| `deck_insert_slide`  |               392,333 |                138,392 |
| `deck_update_slide`  |               534,430 |                155,057 |
| `deck_insert_block`  |               268,456 |                111,778 |
| `deck_assist_accept` |               535,374 |                155,912 |

The experiment changes only the public `z.toJSONSchema` option
`reused: "ref"`, retaining `target: "draft-7"`, `io: "input"`, and
`unrepresentable: "any"`. It does not delete fields, descriptions, constraints,
defaults, required keys, or union alternatives. Small inputs can grow because
reference definitions have overhead.

Turboslide's `packages/mcp/src/tools.ts` owns this export. Its current output
schema compaction does not compact inputs. No dbx-tools runtime schema
rewriter, canonical validator change, scratch-source modification, or custom
MCP transport was introduced.

The probe JSON-serializes and parses each exported schema before calling native
`MCPClient.toolFromDefinition`, matching an MCP wire round trip. Passing the
in-process Zod export directly is not an equivalent test: it retains metadata
that causes the native client to treat it as a Zod schema instead of wire JSON.
For both explicitly declared draft-7 and 2020-12 exports, all five native action
examples pass the hydrated validator and all five reject an extra root key.
Draft-7 preserves the native export dialect and avoids an unnecessary change.

## Dialect interoperability defect

The saved native `tools/list` definitions omit `$schema`. The installed
`@mastra/mcp` 2.11.0 client assigns JSON Schema 2020-12 when the marker is absent.
Turboslide exports draft-7 tuples using an array-valued `items`; 2020-12 instead
uses `prefixItems`. As a result, the native examples for the four large inputs
in the table fail during schema compilation, before execution. `deck_create`
does not contain those tuples and passes.

Preserving the draft-7 marker in the upstream export resolves these compilation
failures in the native hydration probe. Reference-based deduplication alone,
with the marker still stripped, does not. This is an upstream MCP export fix,
not a reason to relax tool validation or replace the native client.

## Verification

- The published dbx-slides revision changes the native
  `packages/mcp/src/tools.ts` owner; dbx-tools does not rewrite schemas at
  runtime or retain a second server bundle.
- `@dbx-tools/core` package-mode installation preserves the release archive's
  relative dependency symlinks after the temporary extraction directory is
  removed.
- Live `tools/list` input schemas for `deck_insert_slide` and
  `deck_update_slide` declare draft-7 and remain below 180,000 serialized
  characters with reference reuse.
- Mastra's standard-schema conversion returns the same wire schema, including
  its dialect and references.
- Native execution accepts two `slide.set` mutations under one base revision and
  applies both in one `deck_update_slide` call.
- No complete provider-backed authoring replay was used to infer a budget need.
  Provider-specific expansion remains a measurement concern only if a future
  model request shows it.

## Anthropic turn and model-step ceiling

The December 8 screenshot showing 31 activity steps and three issues matches
the saved `create an anthropic slide deck` turn in thread
`5a74c089-4bd1-4564-ac92-fbb65e93e5fe`. Native memory history contains 31 tool
invocations and 24 `step-start` separators after the initial tool-bearing
segment, consistent with the host's 25-model-step ceiling. The final action
creates another slide without a concluding answer. Persisted message history
does not include the native run's stop cause, so the ceiling is a supported
explanation rather than a directly observed `max_steps` termination event.

Phoenix verification queried every listed project (`default`,
`dbx-tools-js-demo`, and `dbx-tools-appkit-demo`) for spans between
2026-12-08 04:14 and 04:30 UTC, covering the saved turn. All three returned
zero spans with no further page. The latest span in `default` starts at
04:03:06 UTC, before the turn. Phoenix therefore cannot establish whether the
25-step default actually terminated this historical run.

The three displayed issues are two `deck_logo_insert` calls and one
`deck_get_slide` call, each failing with
`items value must be ["object","boolean"]`. A later `deck_update_slide`
result also contains `error: true` and a schema-compilation failure for
array-valued tuple `items`. These errors match the dialect defect above;
they are not tool-budget or provider rate-limit errors.

The installed Mastra core 1.86.0 and MCP 2.11.0 expose per-run `maxSteps` and
`stopWhen`, but no per-tool non-counting annotation. The presentation plugin's
streaming metadata excludes tools from Code Mode; it does not change model-step
accounting. Arbitrary MCP `_meta` keys have no budget effect unless a host
implements that behavior.

The upstream schema dialect is now preserved. If complete authoring still needs
more model iterations, use the existing bounded `agentMaxSteps` host option only
after measuring a successful turn. Do not invent non-counting metadata, disable
canonical validation, or remove the finite iteration guard.

### Narrow options

- Prefer existing native authoring granularity once schema hydration works:
  `deck_insert_slide` accepts a complete slide, avoiding a placeholder creation
  followed by multiple block writes; `deck_update_slide` accepts a mutation
  list for one slide and one base revision. The observed turn attempted the
  latter but its schema failed compilation. These tools can reduce both tool
  calls and sequential model steps without increasing a host-wide budget.
- A higher finite `maxSteps` can instead be set on a dedicated presentation
  agent or presentation run through native Mastra options. A `stopWhen`
  condition does not override a lower `maxSteps`; both must permit continued
  execution. Increasing only this workflow's budget preserves limits on
  unrelated root-chat tasks, but costs more model calls and does not repair
  schema failures.
- The inspected MCP catalog has no general deck-wide mutation-batch tool.
  Add one at the native Turboslide action owner only if complete-slide inserts
  and per-slide mutation lists remain insufficient. Keep canonical validation
  and revision-conflict handling there. Parallel independent writes against
  the same base revision are not a substitute for a native atomic batch.

No agent wiring or execution budget was changed. Phoenix returned zero spans for
the historical window, and persisted history does not record the native stop
cause, so the proposed 25-step termination remains unproven.
