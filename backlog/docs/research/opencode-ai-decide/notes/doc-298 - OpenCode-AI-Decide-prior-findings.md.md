---
id: doc-298
title: OpenCode AI Decide - prior-findings.md
type: other
created_date: '2026-12-11T22:56:33Z'
updated_date: '2026-12-11T22:56:33Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/prior-findings.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `4cf2bf32a452656591138f23cc8c84e2f76030e70121d1ea22d7b1ccfbd510da`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Prior experiment findings

Recorded December 11, 2026. These findings describe the earlier experiment, not acceptance of the new Unified Responses design.

## Verified and reusable

- Compact real catalog metadata is sent to the actual Databricks ai_decide REST function. It includes prices, domain-specific rankings/dates, latency, context limits, descriptions, current request and recent history. Only hard incompatibilities precede a cross-tier shortlist.
- ai_decide confidence is not the winning probability. Some responses contain no explanation; display "not returned" rather than inventing one.
- A harder follow-up selected Claude Opus 5.5 with confidence 0.41 and about 256 ms in a recorded run. This is a routing observation, not a quality result.
- The Claude SDK prototype exercised shell/files, native MCP access, streaming, stop and resume. It was Claude-only and a custom provider mapping, not built-in-provider parity.
- OpenCode discovered a location-local virtual model alongside real Databricks models. `experimental.model.resolve` accepts asynchronous callbacks and changes models within a provider. Native context is available through `ctx.session.context`.
- Paseo persisted a plugin timeline item after its kind was changed to lowercase letters/digits/dashes. A small React Native disclosure renderer was installed. This bridge is superseded, not a dependency for the new design.
- 28 prior deterministic tests / 105 assertions, strict TypeScript and frozen installation passed before subsequent OpenCode tests. New changes need new validation.

## Important failures and boundaries

- Paseo `agent.turn.before` is non-blocking and cannot safely gate inference.
- OpenCode 2.4.5 differs from historical 1.x APIs. `Model.Ref` has `id`, `providerID`, optional `variant`.
- A model-level `${DATABRICKS_HOST}` template can override provider baseURL. Public model transforms can resolve it; a request hook alone is too late for initialization.
- Native discovery is not Unified Responses verification. The former provider path has not established all-inference Responses use.
- Model Serving accessibility does not establish Unity Gateway EXECUTE privileges. Service IDs and permissions need live tests.
- Text estimates omit some system/tool occupancy. Native compaction and destination checks must be verified.
- Existing MCP configuration/auth failures were not repaired globally or filtered out.

## Artifacts

- Earlier prototype: `.scratch/ai-decide-chat/plugin`, `scripts/provider-worker.ts`.
- Native plugin: `.scratch/ai-decide-chat/opencode`.
- Dedicated location: `.scratch/ai-decide-workspace`.
- Debug JSONL: `.scratch/ai-decide-chat/events` (0700 directory, 0600 files, content retained under the earlier explicit request; known credentials redacted).
- Native Codex, Claude, global OpenCode configuration, and the main Paseo daemon were not edited/restarted.
- No app/browser launches are authorized.

Retire the Paseo bridge/custom provider after recording their state. Preserve source/results and user chat history. New telemetry defaults to metadata only, with content tracing opt-in.
````

