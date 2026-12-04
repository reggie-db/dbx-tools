---
status: resolved
created: 2026-12-04
resolved: 2026-12-04
severity: medium
specs: []
decisions: []
---

# Mastra chat first text latency

## Outcome

Resolved. Mastra's SSE response was healthy, but a consumer without the AppKit
`files-cache` plugin rebuilt the native workspace skill catalog on every HTTP
turn. Automatic AppKit configuration now registers that cache by default,
Mastra keeps eager agent tool collection separate from processor-owned workspace
skills, and uncached skill resolution warns once with an enablement
recommendation.

On the same Lakespan process and thread, first visible text improved from 49.726
seconds on the cold turn to 10.203 seconds on the next turn. The cold
`Skill Search Processor` span was 38.197 seconds; the warm span was 1.267
seconds and reused the retained filesystem source instead of rebuilding its
catalog.

## Symptom

Lakespan opened the SSE response in less than one second, then emitted no text
for about 50 seconds even for `say hello`. A second request on the same Mastra
thread was equally slow before the fix. Heartbeats continued throughout the
delay, so the stream transport and client collection loop were not blocked.

The repository probe also could not reproduce agents whose
`requestContextSchema` required fields because it had no request-context option.

## Reproduction

Run two requests on one thread with the consumer's required context:

```bash
bun scripts/chat-trace-probe.ts \
  --app http://127.0.0.1:8686 \
  --agent ask \
  --prompt "say hello" \
  --prompt "say hello" \
  --turn-timeout 70 \
  --request-context '{"page":"unknown","route":"/"}' \
  --min-ms 100
```

## Evidence

- Consumer: `/Users/reggie.pierce/Projects/lakespan`
- Consumer commit at diagnosis: `a31139515687ae01b2be33f8eb60e80fdf519103`
- dbx-tools baseline: `0.11.16`
- Model: `databricks-claude-sonnet-4-5`
- Before the fix, paired turns took 52.3 and 46.6 seconds to first text.
- Both before-fix `Skill Search Processor` spans were about 38.8 seconds.
- `mastra.workspace.resolve_paths` itself took only 0.7 to 1.3 seconds.
- SSE headers and heartbeats arrived in 0.2 to 1.1 seconds.

Final paired verification:

| Measurement | Cold turn | Warm turn |
| --- | ---: | ---: |
| SSE first byte | 0.778 s | 0.211 s |
| Model route emitted | 5.387 s | 2.409 s |
| Skill Search Processor | 38.197 s | 1.267 s |
| Serving request to first model chunk | 3.129 s | 2.092 s |
| First browser text | 49.726 s | 10.203 s |
| Visible response complete | 55.807 s | 13.853 s |

The warm model-selection spans show that the model is not downloaded or rebuilt
on every turn:

- Workspace host lookup: 0.128 ms
- Authentication: 0.177 ms
- Effective model catalog load: 1.038 ms

The warm serving request begins 7.823 seconds after the browser request and
produces its first model chunk 2.092 seconds later. The remaining pre-serving
time is Mastra request and agent preparation, including workspace resolution,
message history, prompt and tool assembly, and the 1.267-second cached skill
search. It is separate from the fixed per-turn 38-second catalog rebuild.

## Root cause

Mastra retains resolver-backed skills by the resolved filesystem object's
identity. `databricksWorkspaceConfig()` can preserve that identity through the
AppKit `files-cache` sibling plugin, but the auto-configuring
`@dbx-tools/appkit` `createApp` wrapper did not register that plugin.

Each request therefore constructed a new `MountedCompositeFilesystem`. Mastra's
lazy skill search treated it as a new source and parsed and indexed the full
skill catalog again. This was a latent cache-wiring defect exposed by current
workspace skills, not an SSE regression and not specific to the 0.11 release.

## Fix

1. Register `filesCache()` first in the auto-configuring AppKit `createApp`
   wrapper unless the consumer explicitly registered it.
2. Give the agent a workspace with `skills: []` while giving
   `SkillSearchProcessor` the skills-enabled workspace. This prevents eager
   `Agent.listSkillTools()` from independently resolving the same catalog.
3. Warn once when an actually used workspace skill resolver lacks stable source
   caching, and recommend the default AppKit wrapper or explicit `filesCache()`
   registration.
4. Add model host, authentication, and catalog spans so model-selection latency
   is distinguishable from processor and serving latency.
5. Add repeatable `--request-context` parsing to the chat trace probe.

## Verification

- Focused request-context parser tests: 5 passed.
- Focused AppKit files-cache and Mastra workspace tests: 48 passed.
- `@dbx-tools/appkit` and `@dbx-tools/appkit-mastra` TypeScript compilation
  passed.
- Final cold/warm live probe completed both turns with continuous SSE, a
  retained warm skill catalog, and no uncached-workspace warning during normal
  AppKit setup.
