---
id: doc-71
title: Mastra auth and session lifecycle
type: other
created_date: '2026-12-11T22:43:55Z'
updated_date: '2026-12-11T22:47:52Z'
---
> Imported supporting material for [TASK-86](../../../tasks/task-86%20-%20Mastra-auth-and-session-lifecycle.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: active
created: 2026-12-10
specs: none
---

# Mastra auth and session lifecycle

## Scope

Review how `@dbx-tools/appkit-mastra` creates on-behalf-of-user (OBO)
credentials and per-turn session state, and decide whether to refactor. The
question behind it: much of the package's customization seems to come from
lazily building OBO clients on every turn, and many tools may already be lazy
or already respect customer boundaries. This plan also covers background and
parallel execution under OBO, and whether a background run can continue until
its token is close to expiry and then pause itself.

The findings come from a read-only audit on 2026-12-10 against `@mastra/core`
1.86.0, `@mastra/server` 1.86.0, `@mastra/memory` 1.41.3, `@mastra/mcp` 2.12.0,
`@mastra/ai-sdk` 1.12.1 and `@databricks/appkit` 0.106.0. Line numbers come
from that working tree and will drift. Re-locate each one before editing.

## Decision

Do not refactor the OBO model wholesale. Make targeted fixes instead.

The premise is only partly right. The package does not rebuild agents, the
Mastra instance, memory, workspaces, the MCP registry or the sandbox per turn.
All of them are built once at boot (`agents.ts:981-1219`,
`plugin.ts:1620-1657`). Per-user behavior is resolved through Mastra
`DynamicArgument` callbacks, which is the native pattern. The OBO client
itself is one AppKit `createCallerContext` per HTTP request
(`@databricks/appkit` `dist/context/service-context.js:65-87`). That call
allocates an SDK client and hashes the token, with no network call.
`stampRequestContextUser` (`server.ts:166-210`) copies that reference onto
the `RequestContext`.

The real costs and risks are elsewhere:

1. Silent service-principal (SP) fallbacks on user paths. This is a security
   problem, not a performance one.
2. Mastra re-runs dynamic resolvers on every run without memoizing them, and
   this package calls some of them twice per run.
3. A few clients are recreated much more often than once per turn. The worst
   is one SDK client per filesystem operation.
4. Caches keyed by client object miss on every request, because every request
   has a new OBO client.
5. Two credential sources compete: the stamped `RequestContext` user and the
   AppKit ambient `getExecutionContext()`. Different tools use different
   sources with different fallback rules.

"Tools already respect boundaries" holds only for some tools. Genie, Genie
One, the workspace filesystems and model resolution enforce the user boundary
through the client stamped on `RequestContext`. Removing that stamp breaks
them (`genie.ts:113-134` throws without it). Web search, Vector Search,
memory, generator and email read the ambient AppKit context at execute time,
and several of those fall back silently to the SP. Lakebox and remote skills
are SP by design. Both sources are therefore load-bearing today, and the
refactor worth doing is to converge them on one source with an explicit
policy.

## What would change if recreation stopped

| Option                                                            | Effect                                                                                                                                                                                                                               | Verdict                     |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| Stop stamping the user per request; use one app client            | Every Databricks call runs as the SP. Unity Catalog, Genie and file ACLs stop applying per user.                                                                                                                                     | Reject                      |
| Cache the OBO `WorkspaceClient` per user across requests          | Saves one allocation per request. A rotated or expired token stays in use; AppKit owns this object.                                                                                                                                  | Reject                      |
| Read only the ambient AppKit context inside tools                 | Removes the stamp, but AsyncLocalStorage does not survive detached durable turns, background chart work or resume from another request.                                                                                              | Reject as the single source |
| Read only the stamped `RequestContext` user inside tools          | Mastra strips `mastra__user` from snapshots and restores live keys on resume (`@mastra/core` `request-context-*.js:110-141`), so a resumed turn gets the resuming request's fresh user. Works for detached runs in the same process. | Adopt as the single source  |
| Memoize per-run resolver results on the `RequestContext`          | Removes the duplicate MCP `resolve()` and `buildCodeMode` calls.                                                                                                                                                                     | Adopt                       |
| Memoize the filesystem SDK client per source OBO client (WeakMap) | Removes one `new WorkspaceClient` per file operation (`databricks-fs.ts:218-221`, `workspace-client.ts:68-83`).                                                                                                                      | Adopt                       |
| Memoize the `MCPClient` wrapper per `(scope, identity)`           | Stops unbounded growth of the `active` Set (`mcp-client.ts:140`).                                                                                                                                                                    | Adopt                       |
| Memoize `{host, headers}` per execution context in `buildModel`   | Saves `getHost` and `authenticate` per step; both are in-process for a static token.                                                                                                                                                 | Optional, measure first     |

## Phase 0: measure before changing

1. Run Phoenix and `bun scripts/chat-trace-probe.ts --turns 2` as described in
   the root `AGENTS.md`. Record the span waterfall for warm turn 2 for one
   user, then one turn for a second user.
2. Add temporary counters, or spans through native tracing, on
   `registerMCP.connection`, `buildModel`, `buildCodeMode`,
   `aiDecideAvailable`, `databricksFilesystem` client creation and
   `MCPClient` construction and disconnect.
3. Expected on warm turn 2: zero `MCPClient` disconnects, two MCP resolves and
   two code-mode builds per run (to be removed in Phase 2), and one SDK
   client per filesystem operation.
4. Keep the measured numbers in this document so later phases can be checked
   against them.

## Phase 1: correctness and isolation fixes

Do these first. They are independent of the performance work.

1. **Model SP fallback.** `resolveModelWorkspaceContext` (`model.ts:245-268`)
   falls back to `serviceModelWorkspaceClient()` when no usable user is
   present. After a durable resume or process restart, a user turn can call
   the model as the SP. Make the fallback follow the configured identity mode:
   SP is allowed only when the mode permits it. Otherwise fail closed with a
   re-auth error.
2. **Genie auth-mode check.** `requireClient` (`genie.ts:106-136`) accepts any
   stamped user, including an SP context. Check the stamped auth mode against
   the configured Genie identity mode (`config.ts:955`), as `genieOneScope`
   already does (`genie-one.ts:68-88`).
3. **MLflow client promotion.** `initializeRequestMlflowTraceInfo`
   (`mlflow.ts:465-471`) can make the first request's OBO client the app-wide
   trace-info client (`mlflow.ts:438-440`). App-wide trace promotion then runs
   on one user's short-lived token. Use the request client only for the
   one-time prefix discovery. Do not retain it.
4. **Ambient SP fallbacks in sibling tools.** Memory
   (`appkit-memory/src/databricks/_runtime.ts:92-100`) and Vector Search
   (`search/src/client.ts:814-816`) catch a missing user context and use the
   SP. Make each fallback explicit per tool, through the shared policy in
   Phase 3. Keep SP-by-design tools (Lakebox, Lakebase, generator
   provisioning) unchanged and document them.
5. **MCP `active` Set growth.** `mcp-client.ts:140` adds a wrapper on every
   resolve and removes it only at shutdown. Track one entry per id, and remove
   an entry when Mastra replaces the instance.
6. **Token payload logging.** `getAccessTokenPayload`
   (`shared/core/src/token.ts:93`) logs the whole decoded payload at debug
   level. Log claim names only.
7. **Durability claim.** `config.ts:278-283` and `:755-760` say instance
   storage adds restart and cross-process recovery. The `Mastra` constructor
   sets no `recovery` or shared replay cache (`plugin.ts:1620-1631`), and
   Mastra's default is `recovery.durableAgents: 'off'`. Either configure
   recovery (see Phase 5) or correct the description.
8. **Genie One availability cache.** `createCache({ ttl: 0 })`
   (`genie-one.ts:38`). Confirm what `ttl: 0` means in `@dbx-tools/cache`. If
   it means no expiry, a scope change is never seen.

Tests: SP fallback is refused under `user` mode, Genie rejects SP context
under `user` mode, the MLflow client is not retained after a request, and the
`active` Set stays at one entry across repeated resolves.

## Phase 2: remove duplicate per-run work

1. Memoize `nativeMcpTools.resolve` on the `RequestContext` for the run. Both
   the `tools` resolver (`agents.ts:1084-1090`) and `readinessProcessor`
   (`mcp-client.ts:209`) call it. Reuse the existing pattern behind
   `MASTRA_RESOLVED_MODEL_KEY`.
2. Memoize `buildCodeMode` on the `RequestContext`. It runs in both `tools`
   (`agents.ts:1187`) and `instructions` (`agents.ts:722`).
3. Memoize the filesystem client per source OBO client object in
   `databricksFilesystem` (`_workspaces.ts:1217`). Key by client object, not
   by user id, so a new token always gets a new client.
4. Key capability probes by host plus identity plus token hash, instead of
   client object (`appkit-model-gateway/src/_probe-cache.ts:58-90`). The store
   key already hashes the authorization header (`:178-190`). The WeakMap tier
   misses on every OBO request.
5. Move `/models` (`plugin.ts:1503`) onto the `model.ts:321-338` memo. Make
   the catalog transport read the current client per call rather than
   capturing the first client (`model-catalog.ts:234-251`). The capture also
   keeps a rotated token in use.
6. Cache `aiDecideAvailable` per identity with a TTL, following the Genie One
   availability pattern (`_step-budget.ts:111-122`).
7. Remove the demo `createAgent` workspace that `buildAgents` discards
   (`agents.ts:286-289` versus `:1097-1110`).

Re-run Phase 0 and record the deltas.

## Phase 3: one caller-credential resolver

Replace `requestWorkspaceClient`, `resolveModelWorkspaceContext`, per-tool
`requireClient` and ambient `getExecutionContext()` reads with one resolver
owned by `appkit-mastra`. A sibling plugin that cannot depend on
`appkit-mastra` should get it from `@dbx-tools/appkit` instead. Check
`dbx-tools-reuse` first.

- Input: the tool or resolver `RequestContext` and a declared policy:
  `obo-required`, `obo-preferred` (SP allowed by configured mode) or
  `service-principal`.
- Source: the stamped `mastra__user` only. The ambient AppKit context is read
  once, at the HTTP boundary, by `stampRequestContextUser`.
- Output: the client, the effective auth mode for tracing, and a typed
  re-auth error when the policy cannot be satisfied.
- Each tool declares its policy where it is registered. The policy table
  doubles as the tool inventory the background design needs (Phase 4).

This removes the competing sources and the per-tool fallback rules. Sibling
plugins currently using ambient context (`appkit-web-search`, `search`,
`appkit-memory`, `appkit-generator`, `email`) need to read `RequestContext`
from their tool `execute` context. Check that each one receives it in Mastra's
`execute(input, context)` (`@mastra/core` `dist/tools/types.d.ts:618-623`).

Tests: a detached durable turn and a resumed turn both resolve the user from
`RequestContext` without ambient context. No tool reaches the SP under
`obo-required`.

## Phase 4: background and parallel execution under OBO

### Current state

- `backgroundTurns` defaults to true (`config.ts:278-283`). Turns run through
  `createDurableAgent` (`agents.ts:569-589`). Execution continues after a
  browser disconnect and can be observed by run id (`chat.ts:288-310`,
  `:397-400`, `:421+`). Replay is process-local in practice; see Phase 1,
  item 7.
- Approval-gated tools already suspend and resume through native Mastra,
  backed by the instance `PostgresStore` (`agents.ts:1309-1325`,
  `memory.ts:22-25`). The browser rediscovers suspended runs and renders
  approval cards (`ui/mastra/src/support/mastra-client.ts:618`,
  `react/chat-history.ts:129`, `support/active-runs.ts`).
- Chart preparation runs in a background task that keeps the OBO client for
  up to one hour (`chart.ts:65-68`, `:580-584`). Nothing checks token expiry.
- There is no explicit parallel fan-out: no workflow `.parallel()` or
  `.foreach()`. Parallelism today is only the model issuing several tool calls
  in one step.

### Token facts

- The user token arrives in `x-forwarded-access-token` on every request.
  Source: Databricks "Configure authorization in a Databricks app".
- The app receives no refresh token. The Apps documentation describes an
  access token only. Treat it as non-refreshable.
- Lifetime: Databricks OAuth U2M access tokens are valid for one hour. The
  Apps documentation does not state the lifetime of the forwarded token.
  Unverified for Apps.
- The repo already decodes JWT claims from this token to read OAuth scopes
  (`server.ts:357`, `shared/core/src/token.ts:58-110`). The payload is
  therefore decodable in practice. Whether it carries `exp` is unverified.
  Confirm on a deployed app by logging claim names only.
- AppKit raises `IdentityExpiredError` on expiry. `appkit-mastra` does not
  handle it.

### Can a background run continue until the token nears expiry and pause itself?

Yes for the pause; no for an automatic resume. A run can detect that the
remaining token lifetime is below a threshold and suspend through native
Mastra. Only a new user request carries a fresh token, so the resume has to
come from the user. Timers, Mastra schedules, background-task wakeups and
durable recovery have no user token. They must not run OBO tools and must not
fall back to the SP.

### Design

1. **Token budget on `RequestContext`.** At the HTTP boundary, stamp
   `expiresAt` next to the user: the JWT `exp` claim when present, otherwise
   request time plus a conservative assumed lifetime. Mark it as a live key so
   it never enters a snapshot. Mastra already strips `mastra__user` and
   `mastra__authToken`. Use a fake clock in tests.
2. **Guard in the Phase 3 resolver.** For `obo-required` and `obo-preferred`
   tools, the resolver compares the remaining lifetime against the tool's
   declared budget plus a margin. Examples: a Genie question about two
   minutes, a SQL statement its wait timeout, a file read a few seconds.
3. **Native suspension.** When the budget is short, the tool calls
   `context.agent.suspend({ reason: "reauth-required", expiresAt })` with a
   `suspendSchema` and a `resumeSchema` of `{ reauthorized: true }`. This is
   Mastra's runtime tool suspension (`docs-agents-human-in-the-loop.md`,
   "Runtime suspension with suspend()"; `dist/tools/types.d.ts:586-588,
660-661`). It emits a `tool-call-suspended` chunk, persists through the
   existing instance storage, and appears in `agent.listSuspendedRuns()`.
   Suspension propagates through supervisor agents, so sub-agents get it too.
   Return immediately after `await suspend(...)`.
4. **401 fallback.** Treat a Databricks 401 or `IdentityExpiredError` as the
   same suspension trigger, for tokens without `exp` and for clock skew.
5. **Resume.** The browser shows suspended re-auth runs through the
   approval-card path, with "Continue" in place of approve and decline. The
   continue request is a normal authenticated request. The middleware stamps
   the fresh user, then calls `agent.resumeStream({ reauthorized: true },
{ runId, toolCallId })`. `restoreLiveRequestContext` takes the live user
   from that request. Add the resume verb to the allowlist
   (`server.ts:494-504`) and enforce run ownership. The resuming user must
   match the run's resource id.
6. **SP-safe work continues.** Tools declared `service-principal` keep
   running while OBO tools are suspended. Do not move OBO work to the SP to
   avoid a pause.
7. **Idempotency.** Durable recovery and resume re-run a tool call whose
   result is not in the snapshot. Key side-effecting tools on
   `context.agent.toolCallId`.

### Parallel execution

- **Parallel tool calls in one step.** All calls share one token. Check the
  budget once per step against the longest declared budget, for example in an
  input-step processor. If one call suspends, the others in the step still
  run under their own guards.
- **Explicit fan-out.** Model new fan-out, such as querying several Genie
  spaces, as a Mastra workflow `.parallel()` or `.foreach(step,
{ concurrency })`. Check the minimum remaining lifetime before fan-out.
  Wrap each branch so it returns a typed `{ needsReauth }` result instead of
  throwing, because one failing branch fails the whole `.parallel()` block.
  Resume suspended `.foreach` iterations with `forEachIndex`.
- **Supervisor and sub-agents.** Sub-agents receive the parent
  `RequestContext`, so the same resolver and guard apply. Verify this on the
  installed version before relying on it.
- **Long in-flight calls.** A Genie conversation or SQL statement started
  with a valid token may finish server-side, but polling after expiry returns
  401 (unverified). Start a call only when its budget fits. Pass
  `abortSignal`. On resume, poll the existing Genie message or statement id
  under the fresh token instead of resubmitting it.
- **Chart background task.** Move it under the same guard. Today it keeps an
  OBO client for up to an hour, which can outlive the token.

### Alternatives considered

- **Background only for SP-safe work.** The simplest option. OBO work stays in
  the foreground request. Durable turns would lose most of their value for
  Genie-heavy agents.
- **Short OBO segments.** Split long work so that each segment starts on a
  fresh request. Needs a user action per segment, which a re-auth suspension
  already provides when one is needed.
- **App-owned OAuth with refresh tokens.** The app runs its own U2M flow and
  stores refresh tokens. This contradicts the package rule against persisting
  caller credentials, adds a new security surface, and has no Databricks Apps
  documentation behind it. Out of scope unless explicitly requested.

## Phase 5: native simplification candidates

Evaluate each one separately and adopt it only if behavior is preserved.

1. `createBackgroundAgent` (`agents.ts:569-589`) wraps `createDurableAgent`
   and probes `__model` to avoid eager model resolution. Mastra `Agent`
   accepts a native `durable` option (`reference-agents-durable-agent.md`).
   Check whether that removes the wrapper.
2. `agentChatRoutes` (`chat.ts:423`) overlaps `chatRoute({ resumable: true })`
   from `@mastra/ai-sdk`. Keep the custom routes only for the run-id
   observation and abort behavior, and document why.
3. Configure `recovery.durableAgents: 'auto'` with the Postgres store if
   restart recovery is wanted. Recovery re-drives runs without a user token.
   Depends on the Phase 4 guard so recovered OBO tools suspend instead of
   failing or using the SP.
4. MCP discovery already uses the native `listToolDefinitions()` and
   `toolsFromDefinitions()` with a per-identity catalog. Keep it. Any new MCP
   provider must return stable callback references; otherwise Mastra's
   deep-equal check disconnects and reconnects the client every turn. Add a
   test that counts disconnects.

## Open questions

- Does the Apps-forwarded token carry `exp`, and what is its lifetime?
- Do Genie and SQL statement polling return 401 after token expiry when the
  work was started with a valid token?
- Does `RequestContext` propagate to supervisor sub-agents and to
  background-task tools on 1.86 without extra wiring?
- Does a tool-level `suspend()` inside a durable agent run resume correctly
  through `resumeStream` after a process restart with the current store
  configuration?
- In `service-principal` identity mode, the application user id comes from
  forwarded headers (`server.ts:305-308`). Confirm that the Apps proxy
  controls those headers. If it does not, memory and cache namespaces can be
  spoofed.

## Deployed demo findings (2026-12-10)

Checked against the `dbx-tools-demo` deployment from 2026-12-10 09:04 UTC.

- **Conversations not loading. Fixed in this change.** After about 19 idle
  hours, the first parallel `/api/mastra/*` requests on page load got gateway
  502s for about four seconds. The process did not restart. Mastra's client
  retries reads three times with backoff starting at 100 ms, so the retries
  finished in about 0.7 s. `useMastraThreads` then cleared the list. With no
  threads, `historyAvailability` reported the active thread as `missing`,
  which latched the open conversation as empty until a reload. The fix widens
  the native read backoff to about 5 s, keeps the last loaded thread list on
  failure, and fetches the active thread's history when the list request
  failed. Afterward, the thread list, messages and suspended runs loaded in
  the browser.
- **Open: thread-list errors are not shown.** `threadsError` never reaches
  the sidebar. A failure that outlasts the retries still shows an empty list
  with no retry action.
- **Open: slow MLflow experiment route.** `GET /route/mlflow-experiment` with
  a CLI OAuth token ran until the gateway timeout of about two minutes.
  Browser requests on 2026-12-10 returned quickly, so this may depend on the
  token. The SCIM and experiment lookups in
  `mlflowExperimentManagerUrl` (`mlflow.ts:674+`) have no timeout. Bound them
  so a hung lookup cannot hold a connection.
- **Observation:** `GET /default-model` took about 5.5 s on a cold call. Look
  at it in the Phase 0 measurements.

## Sequencing

Phase 0, then Phase 1 (each item can ship alone), then Phases 2 and 3. Phase 3
is a prerequisite for Phase 4. Phase 5 items 1, 2 and 4 are independent.
Phase 5 item 3 waits for Phase 4.
