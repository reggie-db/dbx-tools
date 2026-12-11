---
id: doc-11
title: Mastra chat first text latency
type: other
created_date: '2026-12-11T22:43:14Z'
updated_date: '2026-12-11T23:06:14Z'
---
> Imported supporting material for [TASK-31](../../../../tasks/task-31%20-%20Mastra-chat-first-text-latency.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: done
created: 2026-12-04
resolved: 2026-12-04
closed: 2026-12-06
severity: medium
specs: [docs/appkit-mastra.md]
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

| Measurement                          | Cold turn | Warm turn |
| ------------------------------------ | --------: | --------: |
| SSE first byte                       |   0.778 s |   0.211 s |
| Model route emitted                  |   5.387 s |   2.409 s |
| Skill Search Processor               |  38.197 s |   1.267 s |
| Serving request to first model chunk |   3.129 s |   2.092 s |
| First browser text                   |  49.726 s |  10.203 s |
| Visible response complete            |  55.807 s |  13.853 s |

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

## Follow-up timing

The Databricks skill mount adapter also performed an eager
`filesystem.exists(".")` after initialization. That call was owned by
`@dbx-tools/appkit-mastra`, not Mastra, and triggered the adapter's raw
`fs.stat(".")` authorization probe even when Mastra could satisfy the turn from
its retained skill index.

Mount verification is now lazy and memoized. Resolving the synthetic mount tree
performs no remote request. The first actual remote `exists`, `readFile`,
`readdir`, or `stat` awaits one shared root probe; if the cached skill index is
sufficient, the probe is never called. A focused inaccessible-root test confirms
zero requests while resolving and listing the synthetic tree, followed by one
request on the first remote read.

This removes unnecessary storage latency from warm indexed turns, but it was not
the remaining multi-second block. In a warm durable trace, model preparation
began at 5.585 seconds and the first `agent_step` began at 9.391 seconds, leaving
an approximately 3.806-second gap. The newly instrumented instruction, Code
Mode, workspace-tool, and tool-resolution spans consumed only 0 to 2
milliseconds.

With `MASTRA_BACKGROUND_TURNS=false`, the comparable gap fell to approximately
1.403 seconds. The roughly 2.4-second difference is in Mastra's durable-run
setup and persistence path before the first agent step: initial input
persistence, durable memory authorization, restartable workflow state, input
message flushing, and durable workflow creation. Remote Lakebase/Postgres
latency is therefore the leading explanation for most of the remaining block;
it is not skill indexing, mount verification, instruction resolution, or model
catalog loading.

The per-turn request context does not construct a Postgres connection or bypass
pooling. `MastraPlugin.buildAgentAndServer()` creates one plugin-owned `pg.Pool`
at startup, and `MemoryBuilder` gives that same pool to the per-agent stores and
the Mastra-instance durable store, which are also constructed once. Each turn
only overlays its thread and resource identifiers onto the already-built
`Memory`. Mastra's `PostgresStore` recognizes the caller-provided pool and does
not create or close another one. This rules out pool construction per turn, but
not multiple sequential remote storage round trips or a new physical connection
after the pool has been idle long enough to retire its previous connection.

Explicit pool lifecycle spans confirmed the distinction. The cold probe opened
two physical connections; their acquisitions took 874 and 648 milliseconds. The
warm turn opened no physical connections and reused those same two connection
IDs. All 71 warm acquisitions completed within the trace's one-millisecond
resolution, so neither pool construction nor pool contention explains the warm
delay.

The warm `model_generation` span began at 3.246 seconds and its first
`agent_step` began at 7.186 seconds, a 3.940-second gap. Seventeen Postgres
checkout spans covered 3.924 seconds of that interval. Their individual hold
times ranged from 93 to 848 milliseconds, including 705, 567, and 848
millisecond calls. The remaining unaccounted time was 16 milliseconds. The
multi-second block is therefore sequential remote storage work on already-pooled
connections, not a new pool or connection per turn.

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
6. Trace physical Postgres connection opens/removals/errors, pool acquisition,
   checkout hold time, connection reuse, and pool counts without recording SQL
   parameters or credentials.

## Verification

- Focused request-context parser tests: 5 passed.
- Focused AppKit files-cache and Mastra workspace tests: 48 passed.
- `@dbx-tools/appkit` and `@dbx-tools/appkit-mastra` TypeScript compilation
  passed.
- Focused Mastra memory tests: 6 passed, including physical connection reuse and
  OTel lifecycle span coverage.
- Final cold/warm live probe completed both turns with continuous SSE, a
  retained warm skill catalog, and no uncached-workspace warning during normal
  AppKit setup.

## Later cross-request regression

A later Lakespan trace (`4b28a16b994e2d7be2ca3ec4098bf3bd`) spent 26.663
seconds in `Skill Search Processor` after the mount-resolution span completed in
about one millisecond. Two other turns spent 27.992 and 27.984 seconds there.
Mastra's installed `ResolvedSourceWorkspaceSkills` keys its catalog by the
resolved filesystem object's identity. A focused two-request test confirmed
that `files-cache` returned the same filesystem and Mastra returned the same
scoped catalog after 31 seconds. It also reproduced the missed work: the
`@dbx-tools/appkit-mastra` skill-path resolver reread each skill file on the
second request before Mastra could reuse that catalog. This adapter selects
paths for identifier normalization, configured name exclusions, and precedence;
Mastra itself owns skill discovery, validation, and indexing.

The resolver now stores its validated skill path list in the existing user-scoped
files cache. A request reuses that list immediately; the existing five-minute
background timer refreshes it while the scope is active. The regression test
checks retained identity, no second-request skill file read, and discovery of a
new skill after the scheduled refresh. The initial local probe's 403 came from
the machine's loopback proxy; bypassing it with `NO_PROXY=127.0.0.1,localhost`
allowed direct timing against the running Lakespan server.

That server was still running the older linked package code. A cold request
returned its first byte in 0.147 seconds but its first text at 30.903 seconds;
`Skill Search Processor` occupied 25.378 seconds before the model call. A
second request on the same thread returned its first byte in 0.169 seconds and
first text at 5.075 seconds. Its trace had no `Skill Search Processor` span;
the retained catalog served the warm turn. Its Databricks Claude call began at
3.450 seconds and lasted 1.843 seconds. Its model-chunk span began at 4.922
seconds, 0.153 seconds before the first SSE text delta reached the direct
client. The old `tool-error-logger` span still appeared in both turns,
confirming the server had not loaded the pending source cleanup.

## Pool and tool-error trace cleanup

Phoenix trace `98bc93fc6c7ad08dd25b4c982f158ef7` contained 68
`mastra.pg.pool.acquire` and 68 `mastra.pg.pool.checkout` spans. Acquisition
took at most 0.54 milliseconds; the checkout spans measured how long callers
held connections, including remote database work, rather than time spent
tracing. They exposed no pool errors. The temporary `pg.Pool` tracing subclass
was removed after that diagnosis; the plugin still creates one native pool with
`allowExitOnIdle` enabled.

This was a warm turn: `Skill Search Processor` took 15 milliseconds. The Claude
endpoint call started 3.213 seconds after the server turn began and ended at
5.027 seconds. Mastra's model-chunk span began at 4.823 seconds. The turn span
ended at 8.350 seconds; some database checkout spans continued afterward. The
trace recorded 20 checkout spans before the endpoint call and 44 after it, but
does not identify their SQL operations or the browser's first received text.

The same trace showed `processor_run tool-error-logger` lasting 7.56 seconds
alongside a 7.56-second model generation. Mastra opens that output-processor
span on the first stream part and closes it on `finish`, so its elapsed time is
not logging time. Tool failures are now logged through Mastra's native `onChunk`
callback instead of an output processor invoked for every stream part.

Claude uses Databricks Chat Completions in this agent. The request repair runs
before the model call; the response repair forwards complete SSE lines as they
arrive. The Anthropic Messages stream repair is not on this path. Mastra's
AI SDK adapter and the shared chat UI consume text deltas incrementally. In the
earlier paired browser check, the warm serving request's first model chunk was
at 9.915 seconds and browser text appeared at 10.203 seconds, a 0.288-second
gap. The ten-second wait in that run was therefore server work before the model
chunk, not browser buffering. That browser check was a different turn. Trace
`98bc93fc6c7ad08dd25b4c982f158ef7` does not contain a browser receive or
first-paint timestamp, so it cannot establish where the reported ten-second
browser wait fell after the model chunk.
