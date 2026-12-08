---
status: investigating
created: 2026-12-07
severity: high
specs:
  - packages/js/node/appkit-mastra/README.md
  - packages/js/node/appkit-presentation/README.md
decisions: none
---

# Presentation tool discovery and large input schemas

## Current state

The Mastra integration advertises the native names and descriptions, returns up
to ten search suggestions by default, and loads only explicitly selected tools.
Selection preserves each tool's original input schema. Conversation-scoped
presentation selection also lets an agent create and edit a separate saved deck
without overwriting the configured default.

Large individual native input schemas remain an upstream limitation. Automatic
loading of ten search matches is not safe for this catalog. Existing
conversations can retain tools loaded by earlier searches; changing discovery
configuration does not erase those messages.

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

| Native input | Default inline export | `reused: "ref"` export |
| --- | ---: | ---: |
| `deck_create` | 745 | 810 |
| `deck_insert_slide` | 392,333 | 138,392 |
| `deck_update_slide` | 534,430 | 155,057 |
| `deck_insert_block` | 268,456 | 111,778 |
| `deck_assist_accept` | 535,374 | 155,912 |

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

## Remaining verification

- Preserve the dialect marker and enable reference-based export at the upstream
  owner, then test its live `tools/list` and native registration path. The
  read-only probe establishes hydration and validator compatibility, not a
  shipped upstream fix.
- Measure the complete provider request; the native hydration and standard
  schema conversion preserve references, but provider-specific processing has
  not been verified.
- Verify a complete authoring turn with the same model after workspace token
  limits permit it. Do not retry expensive generation merely to repeat a
  quota failure.
