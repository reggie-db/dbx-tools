---
id: doc-50
title: Core library upgrade and MCP serving plan
type: other
created_date: '2026-12-11T22:43:40Z'
updated_date: '2026-12-11T22:58:23Z'
---
> Imported supporting material for [TASK-68](../../../../tasks/task-68%20-%20Core-library-upgrade-and-MCP-serving-plan.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: done
created: 2026-12-01
closed: 2026-12-02
specs: [README.md, packages/py/node-runtime/README.md, AGENTS.md]
decisions: []
---

# Core library upgrade and MCP serving plan

## Outcome

The JavaScript, TypeScript, and Python library upgrades are complete.
Local implementations were removed where the installed owner now provides the
required behavior. The retained integrations below cover behavior the installed
owners do not provide.

## Scope

This plan covers four things:

- Upgrading the libraries dbx-tools builds on: AppKit, Mastra, Projen, the AI
  SDK, the MCP SDK, Zod, Bun, React Table, the Databricks SDKs, and the Python
  Graphiti/PythonMonkey stack.
- Removing local code that the new versions replace.
- Checking the Databricks APIs we call for streaming endpoints or SDK methods
  that could replace polling or raw REST.
- Consolidating MCP onto one endpoint per app that serves agents, workflows,
  and plugin tools to every current MCP client.

It assumes the whole [codebase tidy audit](doc-49%20-%20Codebase-tidy-audit.md)
is already done. Where an upgrade changes an audit item, the item is listed
under "Audit interactions".

The initial research installed the target versions into scratch directories,
diffed their declarations and distributions against the repository's installed
versions, read the available release notes, and type-checked affected call
sites. Each implementation phase then ran its focused tests, workspace checks,
and a demo boot before landing.

## Version targets

| Library                                                                           | Current                                 | Target                                        | Risk                                                                                       |
| --------------------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `@databricks/appkit`, `@databricks/appkit-ui`                                     | 0.81.0                                  | 0.106.0                                       | High (auth blocker)                                                                        |
| `@databricks/lakebase` (transitive)                                               | 0.6.0                                   | 0.7.0 (AppKit's pin)                          | Low                                                                                        |
| `@databricks/sdk-experimental`                                                    | ^0.17 (via AppKit)                      | 0.18.1, declared directly                     | Medium (legacy line; header change)                                                        |
| `@databricks/zerobus-ingest-sdk`                                                  | ^1.1.0                                  | 1.5.0                                         | Low; keep the separately published Zerobus package because downstream libraries consume it |
| `@mastra/core`                                                                    | 1.71.0                                  | 1.86.0                                        | Medium                                                                                     |
| `@mastra/memory` / `pg` / `client-js` / `ai-sdk`                                  | 1.32.1 / 1.27.1 / 1.50.0 / 1.10.5       | 1.41.3 / 1.38.0 / 1.62.0 / 1.12.1             | Medium                                                                                     |
| `@mastra/express`                                                                 | 1.5.15                                  | 1.5.30                                        | Low; required for MCP auth context                                                         |
| `@mastra/mcp`                                                                     | 2.1.0                                   | 2.11.0 (backs Mastra's built-in MCP endpoint) | Medium                                                                                     |
| `@mastra/observability` / `otel-bridge` / `fastembed` / `isolated-vm` / `quickjs` | 1.18.1 / 1.5.11 / 1.3.2 / 0.1.2 / 0.1.3 | 1.24.3 / 1.6.2 / 1.4.0 / 0.1.4 / 0.1.6        | Low                                                                                        |
| `projen`                                                                          | 0.104.26                                | 0.105.14                                      | Low                                                                                        |
| `ai` / `@ai-sdk/*`                                                                | 7.0.126 / provider 4.0.31               | 7.0.183 / 4.0.39                              | Medium (behavior changes)                                                                  |
| `@modelcontextprotocol/sdk`                                                       | ^1.29 (never imported)                  | Remove; see MCP                               | Low                                                                                        |
| `zod`                                                                             | 4.3.6                                   | 4.6.7 (AppKit 0.106 ships it)                 | Low                                                                                        |
| `@tanstack/react-table`                                                           | 8.21.3                                  | Stay on 8.x until a migration change          | High if bumped                                                                             |
| `react`                                                                           | 19.2.8                                  | 19.3.1                                        | Low                                                                                        |
| `eventsource-parser`                                                              | 3.1.1 (undeclared)                      | 4.1.3, declared                               | Low                                                                                        |
| Bun                                                                               | 1.4.2                                   | 1.4.5                                         | Low                                                                                        |
| `graphiti-core`                                                                   | 0.30.2                                  | 0.32.1                                        | Medium (interface change)                                                                  |
| `post-graph`                                                                      | >=1.8,<2                                | 1.16.0                                        | Medium; 1.16 requires Python 3.11                                                          |
| `pythonmonkey`                                                                    | 1.3.2                                   | 1.5.1                                         | Medium (SpiderMonkey rebuild)                                                              |
| `databricks-sdk` (Python)                                                         | >=0.40,<1                               | Raise the floor toward 0.171.0                | Low                                                                                        |

All JavaScript pins live in Projen. They appear in `.projenrc.ts:118-153`,
`projen/src/pnpm-workspace.ts:83-84`, and the generated catalogs. Change them
in Projen and run one owner-driven `bunx projen` synthesis. Repeat synthesis
only for a Projen or generator upgrade, a substantial generator-ownership
change, or suspected nondeterminism.

## Implementation progress

### Phase C and toolchain safety complete

- Upgraded Projen to 0.105.14, Bun to 1.4.5, React and React DOM to 19.3.1,
  and `eventsource-parser` to 4.1.3.
- Pinned the pre-Mastra AI SDK baseline to 7.0.126. AI SDK 7.0.183 and provider
  4.0.39 move with Mastra 1.86 because a clean install proved they are not
  type- or runtime-compatible with Mastra 1.71.
- Added schema validation for every decoded gateway `ModelMessage` and tests
  covering all supported gateway protocols.
- Replaced the model gateway's local bounded response reader with
  `@ai-sdk/provider-utils` `readResponseWithSizeLimit`.
- Adopted Bun's native semver ordering and YAML parser in the Bun-only Projen
  package, removing its direct `semver`, `@types/semver`, and `yaml`
  dependencies.
- Retained `pnpm-workspace.yaml`: package discovery and release materialization
  read it as the workspace source of truth, and generated AppKit workspaces
  still use pnpm installation.
- Retained React Table 8.x. Version 9 remains a separate migration.
- Moved `post-graph` 1.16 to Phase E after resolution proved it requires Python
  3.11.

Validation completed for this phase: the full Projen suite, model protocol,
model gateway, AppKit Mastra, SSE consumers, demo compilation and boot, focused
Graphiti tests, version checks, documentation links, lockfile policy, double
Projen synthesis, and AI-SLOP review. The repeated synthesis was appropriate
for the Projen upgrade in this phase; it is not a routine per-phase requirement.

### Phase A complete

- Upgraded AppKit and AppKit UI to 0.106.0, Zod to 4.6.7, and the directly
  owned legacy Databricks SDK to 0.18.1.
- Moved legacy SDK construction, authentication refresh, and cancellation out
  of `node/appkit` and into `node/databricks`. AppKit now owns only its modular
  client and execution-context behavior.
- Ported AppKit, Genie, managed memory, Search, Generator, Model Gateway,
  Lakebox, Email, and Mastra call sites to the modular `getHost()`,
  `authenticate()`, and `request()` seams. The dbx-tools `createApp()` wrapper
  now preserves AppKit's full `AppKitApi`, including the app-level guarded
  `asUser()` API.
- Removed the global development patch for deprecated `Plugin.asUser()`.
  Plugin-internal request scoping now uses AppKit's protected
  `_asUserScoped()` implementation, while an app-only-resource regression test
  proves callers cannot bypass the app-level guard.
- Adopted AppKit's `createLakebasePool` in Search and its modular Postgres
  discovery methods in the ambient service-principal resolver. Retained the
  profile-aware Lakebase client's small credential request: importing
  `@databricks/lakebase` pulls its `pg` pool through the package root and breaks
  the browser-targeted PythonMonkey binding bundle. That client remains the
  binding-safe exception until the upstream package exports a credential-only
  entrypoint.
- Adopted AppKit beta `MlflowClient.post()` for assessment writes. Kept the
  standalone Genie agent-mode implementation because AppKit's stream is still
  plugin-bound. Lakebox metrics retained `EventSourceParserStream`, the
  directly declared spec-compliant SSE parser adopted by the tidy audit.

Validation completed for Phase A: affected package tests, full workspace and
demo compilation, a live demo boot through AppKit's port, version consistency,
documentation links, lockfile policy, one successful owner-driven synthesis,
and the phase-level AI-SLOP review. The first synthesis attempt exposed the
Lakebase binding incompatibility above; the corrected retry succeeded.

### Phase B complete

- Upgraded the Mastra packages to the 1.86-compatible line, including Mastra
  AI SDK 1.12.1, Express 1.5.30, MCP 2.11.0, Memory 1.41.3, PG 1.38.0, and
  Client JS 1.62.0. Upgraded AI SDK to 7.0.183 and its directly pinned provider
  contract to 4.0.39.
- Derived the deferred chat stream type from `handleChatStream`, removed the
  duplicate interval timer, retained the immediate stream-opening part, and
  delegated periodic keepalive framing to AI SDK's `keepAliveMs` option.
- Detached Mastra background-run observers when a client disconnects or the
  response finishes. Stream failures now log the detailed server error while
  returning a fixed caller-safe message. The configured `onError` callback
  also enables AI SDK 7's tool-error redaction default.
- Kept Mastra's shared stability processors enabled and added a regression test
  for the resolved processor set. The existing per-tool approval flags remain:
  Mastra's global approval policy does not simplify the package's mixed read,
  write, and destructive tool definitions.
- Adopted Mastra's authored-turn markup for recalled user memory and sealed
  recalled non-user text, so direct Genie context preserves trusted attribution
  and cannot accept injected turn tags.
- Disabled Mastra's built-in MCP endpoint while the existing per-plugin server
  remains active, and changed the legacy server's internal default id so it no
  longer collides with Mastra's reserved built-in id. Phase F replaces that
  server and the temporary disablement together.
- Retained the remote-skill cache. `VersionedSkillSource`,
  `CompositeVersionedSkillSource`, and `SkillsPG` read versions already
  published into Mastra's blob and skill stores; they do not download URL or AI
  Tools sources, apply refresh policy, remove deleted files, or cover the
  no-database path.

Validation completed for Phase B: the AppKit Mastra, UI Mastra, model protocol,
model gateway, and excluded AppKit route suites; full workspace and demo
compilation; a live demo boot on the AppKit port; version consistency;
documentation links; lockfile policy; one owner-driven synthesis; and the
phase-level AI-SLOP review.

### Phase D complete

- Replaced the model catalogue's local endpoint-list REST call with the
  modular `@databricks/sdk-modelserving` client. Endpoint discovery now uses
  `listInferenceEndpoints()` without pulling the legacy monolithic SDK into
  the browser-targeted PythonMonkey binding bundle.
- Changed Lakebox routing to send the SDK-owned
  `X-Databricks-Workspace-Id` header. A live read-only request against the
  configured workspace returned HTTP 200 with either the old organization
  header or the new workspace header, so the package now follows the SDK.
- Retained raw Genie REST where the SDK is not behaviorally equivalent:
  feedback comments, space creation, serialized-space retrieval, binary
  visualization downloads, agent-mode SSE, and intermediate message polling.
- Retained raw Lakebase project, branch, and endpoint REST because the legacy
  SDK's Database APIs do not expose the Lakebase project API. The small
  credential request remains the Phase A binding-safe exception.
- Retained raw MLflow forwarded-viewer resolution because `currentUser.me()`
  cannot resolve an arbitrary forwarded user or their group membership.
- Retained raw Model Serving invocations for streaming and embedding-dimension
  probes because the modular SDK does not expose data-plane invocation. The
  Python Databricks SDK floor remains part of Phase E, where the Python
  dependency set can move together.

Validation completed for Phase D: focused Model, Lakebox, and Databricks
package tests and compilation, followed by full workspace compilation, a live
demo boot on the AppKit port, version consistency, documentation links,
lockfile policy, one owner-driven synthesis, and the phase-level AI-SLOP
review.

### Phase E complete

- Upgraded Graphiti to 0.32.1 and synchronized its REST and MCP sources at the
  release tag commit.
- Upgraded PostGraph to 1.16.0, PythonMonkey to 1.5.1, and the Databricks Python
  SDK floor to 0.171.0.
- Raised the Python workspace, packages, Ruff target, and CI runtime to Python
  3.11. Removed the Python 3.10-only `tomli` dependency.
- Removed the OpenAI `<3` cap. The resolved environment uses OpenAI 3.60.0.
- Implemented the Graphiti 0.32.1 PostGraph interface additions for entity-node
  and entity-edge bulk updates, exact-name and attribute lookup, saga previous
  episode lookup, and episode content timestamps.
- Extended the embedded restart smoke test to verify that updates do not create
  missing records and that name, attribute, and updated-value behavior persists
  across restart.
- Retained the PostGraph driver because Graphiti has no PostgreSQL driver.
  Retained the synchronized REST and MCP sources because they are not published
  on the configured package index. Retained the PythonMonkey runtime shims
  because Python packages still consume the Node-owned capabilities through the
  generated bindings.
- Retained `nodejs-wheel <23` as an independent runtime compatibility policy;
  it is not coupled to the Python 3.11 upgrade.

Validation completed for Phase E: Graphiti tag verification and source-sync
checks, Python lint, 64 Python tests, the embedded PostGraph restart smoke test,
Python package builds, generated PythonMonkey bindings, workspace compilation,
demo boot, version consistency, documentation source and link checks, lockfile
policy, and the phase-level AI-SLOP review.

### Phase F complete

- Replaced the per-plugin `MCPServer` registry with Mastra's built-in
  Streamable HTTP endpoint at `/api/<plugin>/mcp`.
- Registered native ambient Mastra tools once on the `Mastra` instance. The MCP
  policy exposes agents, workflows, and read-only tools by default. Non-approval
  writes require `allowWrites`; approval-gated tools remain available only
  through agents and resumable workflows.
- Removed the `/sse` and `/messages` aliases, URL rewriting, `getMcp`,
  `mcpServers`, and the per-plugin server metadata options.
- Removed the unused MCP v1 SDK dependency. Mastra 2.11 owns its v2 protocol
  packages transitively.
- Kept authentication with the AppKit host. AppKit already authenticates the
  plugin request and `MastraServer` stamps that trusted identity into Mastra's
  `RequestContext`; `@mastra/express` then attaches the same context to MCP tool
  execution. Adding a second `server.auth` provider would duplicate the host's
  authentication owner.
- Did not add a `dbx mcp` stdio bridge. Current supported clients connect to
  Streamable HTTP directly, and a bridge would add a second transport and
  credential-forwarding implementation without a current consumer.

The transport test initializes with `2025-06-18` and with a future
`2026-07-28` request. The installed server accepts the latter by negotiating
`2025-11-25`; both requests list and call tools, and the AppKit caller identity
reaches the tool. Policy tests verify that writes and approval-gated tools stay
hidden by default and that legacy aliases remain closed.

Validation completed for Phase F: the AppKit Mastra Bun and Vitest suites,
focused lint, full workspace compilation, a live demo boot on the AppKit port,
MCP initialization and tool execution, version consistency, documentation
source and link checks, lockfile policy, one owner-driven synthesis, and the
phase-level AI-SLOP review. The AI-SLOP review passed; its reported hotspots
were inherited Python files outside this phase.

### Framework spike dispositions complete

- Retained the AppKit Genie plugin for resource manifests, space configuration,
  native routes, replay, PNG visualizations, and native streaming. Retained the
  dbx-tools Mastra Genie layer for lazy statement data, chart planning, Mastra
  writer events, common chat wire compatibility, Mastra memory, suggestions,
  thread management, and UI data embedding. AppKit's toolkit exposes only
  accumulated send-message events and conversation retrieval, so it does not
  replace the Mastra integration.
- Did not adopt Mastra `chatRoute({ resumable: true })`. Its resume identity is
  the AI SDK chat id, discovery is process-local, and disconnect does not abort
  the run. The current run-id implementation also owns abort, approvals,
  continuation, reload recovery, follow-ups, titles, model events, usage, and
  tracing.
- Retained remote-skill staging and caching. Mastra's versioned skill sources
  read published versions but do not own URL or AI Tools downloads, refresh and
  deletion policy, staging, or the no-database path.
- Retained React Table 8.x. Version 9 replaces `useReactTable` and requires a
  separate UI migration without simplifying this upgrade.

## Phase A: AppKit 0.106

### Blocker: credential injection

`createWorkspaceClient` in 0.106 accepts only `{host, profile, token,
clientOptions}`. 0.106 also removed `toLegacyWorkspaceClient()`, `client.config`,
and `apiClient`. As a result, `packages/js/node/appkit/src/databricks.ts:37-45`
can no longer attach the `@dbx-tools/auth` credentials visitor, which profile,
U2M, and OBO auth depend on.

Resolution: `node/databricks` takes ownership of an `@databricks/sdk-experimental`
`WorkspaceClient` built with `@dbx-tools/auth` credentials, and declares that SDK
directly. AppKit 0.106 no longer pulls it in. AppKit's own client stays only for
the ambient service-principal path. This also settles tidy audit item 3.15:
`node/databricks` stops wrapping AppKit and owns the client.

### Mechanical breaks

| Change                                                                                       | Call sites                                                                                                                                                                                                                                                                           | Fix                                                                                  |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `client.config.getHost()`/`authenticate()` become `client.getHost()`/`client.authenticate()` | 14 sites: `node/databricks/src/fetch/workspace.ts:54,67`; `appkit-mastra` `workspaces`, `plugin.ts:1488`, `mlflow.ts:697,788`; `appkit-model-gateway` `translation.ts:197`, `registry.ts:246,266`, `_probe-cache.ts:194-195`, `transport.ts:55`; `node/search/src/client.ts:422,448` | Rename, or route through the `node/databricks` client                                |
| `apiClient.request({raw, payload})` removed                                                  | 10 sites: `node/genie/src/agent-mode.ts:50,114,151`, `visualization.ts:86`, `feedback.ts:30`, `space.ts:77,112`; `appkit-memory/src/databricks/client.ts:83,106,162,190`                                                                                                             | Port to the `node/databricks` client. Phase D moves most Genie calls to SDK methods  |
| `toLegacyWorkspaceClient()` callers                                                          | `node/databricks/src/workspace-client.ts:42-123`; `node/search/src/client.ts:763`; `appkit-generator/src/namespace.ts:89,145,150,172`, `dashboard.ts:264`, `genie.ts:91`                                                                                                             | Use the `node/databricks`-owned client                                               |
| `Plugin.asUser(req)` deprecated; its JSDoc says it skips the app-only resource guards        | 17 sites across `appkit-mastra/src/plugin.ts`, `node/search/src/plugin.ts`, `lakebase-plugin.ts:263`, `appkit-generator/src/plugin.ts:201`, `node/email/src/plugin.ts:225`                                                                                                           | Move to the app-level `appkit.asUser(req)`. Add a test on an app-only resource first |
| Zod 4.6.7 and express 4.22.3 inside AppKit                                                   | catalog pins                                                                                                                                                                                                                                                                         | Raise the Zod catalog pin to 4.6.7 and check that it dedupes                         |

### Adopt AppKit, then delete or trim ours

| AppKit capability                                                                                                      | Our code                                                                              | Action                                                                                                                                                                | Est. LOC removed |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `createLakebasePool` (root export)                                                                                     | `node/search/src/lakebase.ts` (468 LOC, its own `pg` pool)                            | Adopt. This settles tidy audit Phase 7 for `node/search`                                                                                                              | ~100             |
| Lakebase `generateDatabaseCredential` and `createTokenRefreshCallback`                                                 | `node/lakebase/src/client.ts:103-160` plus helpers at 435-441                         | Adopt the fetch through its structural `{request}` seam. Keep a cache only for callers outside a pool                                                                 | 30-60            |
| Modular Postgres client (`listProjects`, `listBranches`, `listEndpoints`, `getEndpoint`, `generateDatabaseCredential`) | `node/appkit/src/lakebase-resolver.ts:515-700`; discovery in `lakebase/src/client.ts` | Adopt for ambient service-principal clients. Profile and OBO clients use the SDK `postgres` methods from Phase D. Map camelCase fields and bigint values              | 100-150          |
| App-level `appkit.asUser(req)` returning `UserScopedApp`                                                               | `appkit-mastra/src/plugin.ts:320-340` user-scoped proxy                               | Remove the proxy                                                                                                                                                      | ~15              |
| Dev OBO fallback warning (0.106 `request-scope`)                                                                       | `node/appkit/src/identity.ts:152-189` warn-dedupe patch on `Plugin.prototype.asUser`  | Delete the patch once callers use the app-level API. Keep `resolveIdentityMode`/`useServicePrincipal`, which cover the production no-token fallback that AppKit lacks | ~38              |
| Beta `MlflowClient.post/postResult`                                                                                    | `appkit-mastra/src/mlflow.ts:817-915` `logFeedback` HTTP posting                      | Trim the posting only. Beta API, so pin carefully                                                                                                                     | ~30              |
| Genie plugin with agents, reasoning, visualization, and `getAgentTools` (0.95)                                         | `appkit-mastra/src/genie.ts` (1,173), `genie-chat.ts` (604)                           | Retain both layers with the ownership split recorded above. AppKit does not provide the Mastra chat wire, lazy statement data, chart planning, memory, or thread behavior | 0                |
| `connectSSE` in `@databricks/appkit-ui/js` (reconnect, `lastEventId`, POST body)                                       | `ui/lakebox/src/react/client.ts:117-135`                                              | Retain `EventSourceParserStream`; this one-way metrics stream needs neither POST nor replay state, and the parser is the shared SSE owner adopted by the tidy audit       | 0                |

### Keep ours

These are not covered, or AppKit's version is narrower:

- **SSE response writer** (`node/appkit/src/event-stream.ts`). AppKit's
  `sse-writer` is internal and not exported, so tidy audit 4.1 stands.
- **Genie agent-mode client.** AppKit's `streamAgentResponse` exists only inside
  its plugin, so the standalone client stays.
- **Chart theme** (`ui/mastra/src/support/chart-theme.ts`). AppKit's
  `useChartUITokens` reads only `document.documentElement`, so it misses `.dark`
  subtrees, tooltip tokens, and SSR.
- **Data table.** AppKit's `DataTable` is bound to analytics queries.
- **Error boundary.** AppKit's `ErrorPage` handles route errors only.
- **Files cache.** AppKit has no equivalent.
- **`cache-storage.ts`.** It deep-imports a `PersistentStorage` that 0.106 still
  does not export. This stays fragile; add a regression test.

## Phase B: Mastra 1.86

### Breaks found by type-checking against the latest versions

- `appkit-mastra/src/chat.ts:367,414`: `handleChatStream({version: "v7"})` now
  returns Mastra's internal AI v7 chunk stream, and `deferredChatStream`
  (`chat.ts:214`) is still typed against `ai`'s `UIMessageChunk`. Derive the
  element type from `Awaited<ReturnType<typeof handleChatStream>>`, and make
  `chatStreamHeartbeat` (`chat.ts:51`) match it.
- The stock agent-controller routes changed `:resourceId` to `:sessionId`. We
  don't use them.
- Removed exports that we don't import: `Subconscious*` processors,
  `ensureGeminiCompatibleMessages`, `./network/vNext`, and the client-js
  `approveTool`/`abortThread`/`subscribeToThread`/`doStream`.

### Behavior changes to decide explicitly

- **Default stability processors.** Every `Agent` now gets ECONNRESET retry,
  Gemini malformed-call retry, an unsupported-file handler, and a refusal
  handler, unless `errorProcessorDefaults: false` is set. See `agents.ts:1002`.
  We have no retry logic of our own, so keep the defaults and record that
  decision in a test.
- **Built-in MCP route.** Mastra enables its built-in MCP endpoint when
  `isDev() || server.auth`. Our scoped gate at `server.ts:506` admits every
  `/mcp/*` path. Until Phase F lands, set `server.mcp.enabled: false`; Phase F
  then makes that endpoint the only MCP route.
- **Background-run observer.** `observe()` returns `{fullStream, detach}`, and
  `chat.ts:276-297` `observeBackgroundRun` never calls `detach`. Call it on
  client disconnect.

### Adopt Mastra, then delete or trim ours

| Mastra capability                                                                         | Our code                                                                                                                                                                       | Action                                                                                                                                                                                     | Est. LOC removed  |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| `chatRoute` `heartbeatMs` (ai-sdk 1.12)                                                   | `chat.ts:51-55,221-225` heartbeat timer                                                                                                                                        | Use the option, keeping our POST handler                                                                                                                                                   | ~10               |
| `chatRoute` `resumable: true` and the `/chat/:agentId/:chatId/stream` reconnect           | `chat.ts:400-428` runs GET; `ui/mastra/src/support/active-runs.ts` (112); `mastra-client.ts:182-218` `#uiReconnect`                                                            | Retain the run-id implementation because native resume would lose abort, approval, recovery, follow-up, title, event, usage, and tracing behavior                                          | 0                 |
| `VersionedSkillSource`, `CompositeVersionedSkillSource`, `SkillsPG` (core 1.86, pg 1.38)  | `appkit-mastra/src/_remote-skills.ts` cache, metadata, and TTL (`cachePolicy`, `readMetadata`, `writeMetadata`, `cachedAiToolsTree`, `memorySkillTree`, `removeDeletedSkills`) | Retain the cache and staging owner because Mastra reads published versions but does not download, refresh, delete, stage, or support the no-database path                                   | 0                 |
| `asUserTurn`, `sealTurnMarkup`, `escapeTurnMarkup` (memory 1.41)                          | `genie-chat.ts:194-226` `recalledMemory`, which flattens recalled memory without escaping it                                                                                   | Adopt for speaker attribution and prompt-injection escaping. This adds lines but fixes a security gap                                                                                      | +10               |
| Agent-level `requireToolApproval` (boolean or per-call function) and `markApprovalExempt` | per-tool `requireApproval` flags in workspaces and `records.delete`                                                                                                            | Retain both levels: the optional agent policy controls a run, while tool metadata remains authoritative for mixed read, write, and destructive tool sets                                  | 0                 |

Keep these, because Mastra does not cover them:

- Our abort route (same semantics, allowlisted).
- `MontySandbox`.
- `MountedCompositeFilesystem`, which adds mounts.
- The MLflow Unity Catalog span processor. The OTel exporter is OTLP-only.
- `model-usage.ts`, which builds per-turn UI parts.
- `workflowRoute` usage.

## Phase C: Projen, AI SDK, and the JS toolchain

| Item                                                                                      | Action                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI SDK 7.0.171 sends tool error text to browsers by default                               | Upgrade it with Mastra 1.86, then set `redactToolErrors: true` in `appkit-mastra/src/chat.ts:260` and `genie-chat.ts:451` unless exposure is intended. Current Mastra 1.71 does not type-check with AI SDK 7.0.183/provider 4.0.39, and the current AI SDK does not expose this option |
| AI SDK 7.0.155 no longer validates `ModelMessage` input                                   | Validate decoded history in `decodeGatewayRequest` before `streamText` (`appkit-model-gateway/src/translation.ts:43`)                                                                                                                                                                  |
| `@ai-sdk/anthropic` 4.0.110 changes the manual-thinking tool-choice fallback              | Run the `model-protocol` tests                                                                                                                                                                                                                                                         |
| provider-utils `readResponseWithSizeLimit`                                                | Replace the capped reader in `appkit-model-gateway/src/transport.ts:142-170` and declare `@ai-sdk/provider-utils` directly (~25 LOC)                                                                                                                                                   |
| Bun ignores `pnpm-workspace.yaml` catalogs and reads the root `package.json` `catalog`    | Check whether anything still reads `pnpm-workspace.yaml`. If nothing does, retire the `PnpmWorkspaceYaml` output in `projen/src/pnpm-workspace.ts` (up to ~290 LOC)                                                                                                                    |
| Projen 0.105 `ActionRefs.ACTIONS_SETUP_NODE`                                              | Use it at `.projenrc.ts:188`. This closes tidy audit Phase 9's setup-node drift                                                                                                                                                                                                        |
| Projen 0.105 still has no Bun lockfile, workspace protocol, or VS Code tasks support      | Keep `bun-lockfile.ts`, `workspace-manifest.ts`, `bun-app.ts`, and `vscode.ts`. The task-pruning findings still hold                                                                                                                                                                   |
| `Bun.semver.order` / `Bun.YAML.parse`                                                     | Use them only in Bun-only Projen code (`projen/src/workspace-version.ts:17,50`; `projen/src/packages.ts:31`). Published packages keep `semver` and `yaml`. This narrows tidy audit 3.10                                                                                                |
| `@tanstack/react-table` 9 removes `useReactTable` in favor of `useTable`/`useLegacyTable` | Stay on 8.x. Migrate `ui/appkit/src/table/react/data-table.tsx:438` and `ui/mastra/src/react/data-grid.tsx:245` in a separate change                                                                                                                                                   |
| `eventsource-parser` 4                                                                    | Declare it where tidy audit 4.2 adopts it. The call sites read only `.data`                                                                                                                                                                                                            |
| Zod 4.6.7, express 5.3, React 19.3, Bun 1.4.5                                             | Low-risk bumps. Confirm with type-checks                                                                                                                                                                                                                                               |

## Phase D: Databricks APIs and SDKs

### Polling versus streaming

No new streaming endpoint or SDK waiter removes a polling loop we have:

| Loop                                                        | Why it stays                                                                                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Genie message polling (`node/genie/src/chat.ts:191-221`)    | `createMessageAndWait` returns only the final message, and the UI streams intermediate snapshots. Use the SDK waiter directly instead of stripping `wait` (~5 LOC) |
| Genie agent mode (`agent-mode.ts`)                          | Already raw SSE. The SDKs expose only `cancelResponse`, and AppKit's streaming client is plugin-bound                                                              |
| Statement execution (`appkit-generator/src/data.ts:91-117`) | No statement waiter exists in any SDK. Keep it on the shared `poll`                                                                                                |
| Vector index readiness (`node/search/src/client.ts:635`)    | Only endpoint creation has a waiter, and we already use it (`:725`)                                                                                                |
| Lakebox lifecycle (`node/lakebox/src/lifecycle.ts:79-95`)   | Lakebox is in no SDK                                                                                                                                               |

Serving endpoint invocation keeps raw `/invocations` for streaming, because the
JS SDK's `servingEndpoints.query` does not stream.

### Raw REST to replace with SDK methods

These SDK methods exist today. The total is about 120-180 LOC.

| Our code                                      | SDK method                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `genie/src/feedback.ts:30`                    | `genie.sendMessageFeedback`                                                                        |
| `genie/src/visualization.ts:86`               | `genie.downloadMessageAttachmentVisualization`                                                     |
| `genie/src/space.ts:77,112`                   | `genie.createSpace`, `genie.getSpace({includeSerializedSpace})` (check that the response is typed) |
| `lakebase/src/client.ts:127-148`              | `postgres.generateDatabaseCredential` (with `endpoint` and `claims`)                               |
| `lakebase/src/client.ts:193-261`              | `postgres.listProjects/Branches/Endpoints`, `getProject/Branch/Endpoint`                           |
| `model/src/model-client.ts:303`               | `servingEndpoints.list` (overlaps tidy audit 3.13)                                                 |
| `appkit-mastra/src/mlflow.ts:717-728` SCIM Me | `currentUser.me()`. Not verified                                                                   |

These stay as raw REST because no SDK coverage exists: MLflow traces and
assessments, memory stores, `ai-decide`, Genie agent responses, and Lakebox.

### SDK line decision

`@databricks/sdk-experimental` 0.18 calls itself legacy and recommends the
per-API packages (`@databricks/sdk-genie`, `sdk-postgres`, `sdk-vectorsearch`,
and so on). Those packages use camelCase fields, explicit `*Iter` pagination,
and different import paths. Switching is a rewrite, not a bump.

Recommendation: take ownership of `sdk-experimental` 0.18 in `node/databricks`
now, which Phase A requires anyway. Plan a per-API migration only after AppKit
publishes which line it follows.

SDK 0.18 sends `X-Databricks-Workspace-Id` instead of `X-Databricks-Org-Id`.
`lakebox/src/rest.ts:187` sets the old header by hand. Test whether Lakebox
accepts the new header before changing it.

The Python `databricks-sdk` floor of `>=0.40` is about 130 minor versions behind
0.171. The node-runtime shim uses only `WorkspaceClient()`. Raise the floor and
keep the auth injection, because JavaScript still needs headers that Python
produces.

## Phase E: Python libraries

The upgrade is complete. These components remain:

- The PostGraph driver (`packages/py/graphiti/.../postgraph`, ~5,000 LOC) stays.
  Graphiti PR 1777 closed unmerged, and upstream has no Postgres driver. The new
  Relate driver is not Postgres.
- The synced upstream REST and MCP sources (~3,700 LOC) stay. Neither is
  published as a package on the configured index. The REST routers have not
  changed since our pin.
- The node-runtime shims (~1,450 TS LOC) stay.

Graphiti 0.32.1 adds bulk and lookup methods and changes saga episode content to
a 3-tuple. The PostGraph implementation now covers those methods. The
`remove_communities` interface still accepts optional `group_ids`; only its
upstream documentation changed.

PostGraph 1.16 requires Python 3.11, so the workspace and both published Python
packages now require Python 3.11. PythonMonkey 1.5.1 is pinned consistently in
the Graphiti development extra, workspace development group, and runtime
bootstrap. The OpenAI `<3` cap was removed, and the validated environment
resolved OpenAI 3.60.0. `nodejs-wheel <23` remains a separate runtime policy.

## Phase F: MCP serving layer

Very little uses our MCP endpoints today, so this phase replaces them instead
of preserving them. The goal is one MCP endpoint per app. It serves every MCP
client generation, exposes agents, workflows, and plugin tools, and needs no
per-plugin MCP configuration.

### Current state (verified)

- Each Mastra plugin mounts its own `MCPServer` under three aliases: `/mcp`,
  `/sse`, and `/messages` (`appkit-mastra/src/mcp.ts`, 107 LOC;
  `plugin.ts:435-462,542-562,1258-1274,1581-1600`; config in
  `config.ts:194-232,573-600,884-887`; gate in `server.ts:458-459,500-516`).
- `/sse` and `/messages` already fail. The installed `@mastra/mcp` 2.1.0
  inherits `startSSE` from the core base class, which throws
  (`@mastra/core/dist/mcp/index.js:147`). 2025-era clients such as VS Code
  and Cursor are rejected on `/mcp`, because the `legacy` option defaults to
  `"reject"`.
- `@mastra/express` 1.5.15 does not pass the Mastra user or resource context
  into MCP tool calls. 1.5.30 does, through `applyMcpRequestAuth`.
- `@modelcontextprotocol/sdk` is declared but never imported.
- There are no MCP tests and no MCP client code. Graphiti's FastMCP server
  (`packages/py/graphiti/.../main.py:376`) is a separate process and stays
  out of scope.

### Decision: drop the legacy SSE transport

The `/sse` plus `/messages` pair is the 2024-11-05 HTTP+SSE transport.
Streamable HTTP replaced it in March 2025, and Mastra 2.x removed it. Ours
already fails, so dropping it breaks nothing. Keeping it would require a
second `@mastra/mcp` major (1.x), which Mastra plans to remove in the next
core major.

The supported clients are 2025-era and 2026-07-28 clients, all over
Streamable HTTP. "Streaming" in modern MCP means Streamable HTTP responses
framed as SSE, plus progress and log notifications. Remove every legacy alias.

### Owner: Mastra's built-in MCP endpoint

`@mastra/core` 1.86 serves a built-in MCP endpoint from the Mastra server.
Mastra's bundled docs describe it in
`@mastra/mcp/dist/docs/references/docs-server-mcp.md`:

- **Protocol:** one stateless Streamable HTTP endpoint (`/api/mcp`, set with
  `server.mcp.path`). The installed server accepts current 2025 revisions. A
  2026-07-28 request negotiates 2025-11-25 and continues on the same URL with
  no aliases.
- **Toolsets:**
  - `agents`: `list_agents`, `get_agent`, and `call_agent`, which returns a
    `threadId` so memory carries across calls.
  - `workflows`: `start_workflow`, `get_workflow_run`, `resume_workflow_run`,
    and `cancel_workflow_run`. These give suspend and resume over MCP.
  - `tools`: one `tool_<id>` per registered tool. Above `enumLimit`, these
    switch to `list_tools`, `get_tool`, and `call_tool`.
  - Memory, observability, and agent-builder toolsets also exist.
- **Agents as tools:** the `featured` option gives selected agents or workflows
  their own `agent_<id>` or `workflow_<id>` tool. This covers "an agent as its
  own MCP server" without a second server.
- **Selection:** `toolsets`, `include`, `exclude`, and `readOnly` choose what
  is served. Clients can narrow the selection per connection with
  `?toolsets=`/`X-MCP-Toolsets` and `?readonly=1`/`X-MCP-Readonly`. Clients
  can only remove tools, never add them.
- **Security:** each MCP tool wraps the existing HTTP route. A call goes
  through the same validation, `server.auth`, RBAC, FGA, and ownership checks
  as HTTP. The tool list is filtered per caller. RBAC adds `mcp:read` and
  `mcp:execute`. Credentials come only from `Authorization: Bearer`.
- **Availability:** on in `mastra dev` and in production when `server.auth` is
  set. Otherwise it returns 404. `server.mcp.enabled` overrides this.
- **OAuth discovery** (`/.well-known/oauth-protected-resource/...`) supports
  clients that cannot send headers, such as custom connectors in the Claude
  apps. It needs an identity provider.

This replaces our `MCPServer` construction, the aliases, and the URL rewrite.
`@mastra/express` dispatches `mcp-http` routes generically and mounts the
built-in route under the AppKit Express router, as verified by the Phase F
transport tests.

### What we still own

Only the pieces Mastra cannot know about:

1. **Databricks identity through AppKit.** The AppKit host remains the
   authentication owner. `MastraServer` stamps the authenticated AppKit caller
   into `RequestContext`, and `@mastra/express` 1.5.30 carries that trusted
   context into MCP execution. A separate `server.auth` provider was not added
   because it would repeat bearer validation already performed by the host.

2. **Plugin tools registered once.** AppKit `ToolProvider` tools (search,
   memory recall, Genie query, web search, generator) become Mastra tools
   through the existing `agents.ts` `adaptPluginToolkit` /
   `toolkitEntryToMastraTool`. Register them on the `Mastra` instance, so the
   same tools reach agents, HTTP, and MCP. No MCP-specific adapter is needed.
3. **A default exposure policy.** Mastra does not know which of our tools are
   approval-gated, so we supply `include`/`exclude`. One function in
   `src/mcp.ts` (rewritten) derives `server.mcp` from tool metadata:

   ```ts
   // Derive the built-in endpoint config from tool effects and approval flags.
   mcpServerOptions(opts: {
     tools: MastraTools;
     agents?: string[];        // featured agents
     workflows?: string[];     // featured workflows
     allowWrites?: boolean;    // default false
   }): MastraServerMcpOptions;
   ```

   - Read-effect tools are included.
   - Write and destructive tools are excluded unless `allowWrites` is set.
   - Tools marked `requireApproval` are always excluded: `send_email`,
     Lakebox create and stop, and ambient workspace mutations. MCP has no
     approval prompt for them. Approval-gated flows belong in workflows,
     which suspend and resume through `resume_workflow_run`.
   - The memory, observability, and agent-builder toolsets are off by default.

4. **Local stdio.** No `dbx mcp` bridge was added. Supported clients connect
   to Streamable HTTP directly, and no repository consumer requires stdio.

### Delete

- `appkit-mastra/src/mcp.ts`'s current `MCPServer` builder. The file keeps
  only `mcpServerOptions`.
- The `mcpRouteAlias` and `registerMcpRoutes` URL rewrite, and the `/sse` and
  `/messages` aliases (`plugin.ts`). This absorbs tidy audit 2.5.
- The `getMcp` and `mcpServers` registration in `plugin.ts`, and the
  `MastraMcpConfig` fields that configured a per-plugin server
  (`config.ts:194-232`). Replace them with one `mcp` option that forwards to
  `mcpServerOptions`. Rewrite the docs at `config.ts:573-600`.
- The MCP prefix checks in `server.ts:500-516`. Allow only the configured
  built-in path.
- `@modelcontextprotocol/sdk` in `.projenrc.ts`. Declare the v2 SDK packages
  only if `@mastra/mcp` peers require them.

The phase removed the legacy transport and registration code. No duplicate MCP
authentication provider was added because AppKit remains the host
authentication owner.

### Client matrix

| Client                                      | Transport                  | Endpoint            | Status                              |
| ------------------------------------------- | -------------------------- | ------------------- | ----------------------------------- |
| 2026-07-28 clients                          | Streamable HTTP            | `/api/<plugin>/mcp` | Negotiates `2025-11-25`; tools work |
| 2025 clients (VS Code, Cursor, Claude Code) | Streamable HTTP, stateless | `/api/<plugin>/mcp` | Supported and tested                |
| Header-less connectors (Claude apps)        | Streamable HTTP + OAuth    | `/api/<plugin>/mcp` | Requires host-level OAuth discovery |
| Local stdio clients                         | stdio                      | none                | Not added; no current consumer      |
| 2024-11-05 HTTP+SSE                         | GET + POST                 | none                | Dropped; already broken             |

### Transport verification

Verified on Mastra 1.86, `@mastra/mcp` 2.11, and `@mastra/express` 1.5.30:

- `/mcp` mounts under the AppKit Express router at the plugin base path;
- 2025-06-18 clients initialize directly; a 2026-07-28 request negotiates
  2025-11-25, then lists and calls tools;
- the AppKit caller identity reaches a tool through `RequestContext`;
- `include` and `exclude` hide write and approval-gated tools by default.

### Operational limits

- **Session features for 2025 clients.** The endpoint is stateless, so
  sessions and `Last-Event-ID` resume are unavailable. Long agent calls
  return when they finish rather than streaming partial text. Accept this
  unless a client needs sessions.
- **Plugins without Mastra.** Plugins that do not run Mastra have no MCP
  endpoint. If one must expose tools, it registers them on the shared Mastra
  instance rather than adding a second server.
- **Bearer validation latency.** AppKit owns validation, so this package does
  not add an MCP-specific SCIM lookup or token cache.

## Audit interactions

- **4.1 SSE writer:** stands because AppKit's writer is internal. Mastra owns
  the periodic chat heartbeat; dbx-tools retains its response-opening behavior.
- **4.2 SSE reader:** complete with directly declared `eventsource-parser` 4 in
  each true SSE consumer, including the Lakebox browser metrics stream.
- **2.5 MCP aliases:** absorbed by Phase F, which deletes the aliases.
- **3.10 semver:** narrowed. `Bun.semver` applies only to Bun-only Projen code.
- **3.13 model listing:** use `servingEndpoints.list` from the owned SDK client.
- **3.14 authenticated fetch:** the owner becomes the `node/databricks` client
  from Phase A.
- **3.15 Databricks wrappers:** resolved by Phase A.
- **Phase 7, `node/search` pool:** resolved by `createLakebasePool`.
- **Phase 9, setup-node drift:** resolved by Projen `ActionRefs`.
- **Evaluations list:** Lakebase credentials are answered by Phase A. Mastra
  versioned skills remain a narrower published-version reader, so the existing
  remote staging and cache stay. `useChartUITokens` is answered with keep.

## Completed order

1. **Safety fixes:** gateway message validation lands before the AI SDK bump.
   Direct Genie and Mastra chat redaction, observer `detach`, and the built-in
   MCP disable land with Mastra 1.86 and AI SDK 7.0.183 because the currently
   pinned Mastra and AI SDK packages do not expose a compatible set of APIs.
2. **Low-risk bumps:** Projen 0.105, React 19.3, Bun 1.4.5, and
   `eventsource-parser` 4.1.3. Zod 4.6.7 moves with
   AppKit 0.106 because AppKit 0.81's nested Zod 4.3 schemas are nominally
   incompatible. `@mastra/express` 1.5.30 moves with Mastra 1.86 because its
   peer range starts at Mastra core 1.85.1.
3. **Phase A:** the `node/databricks` client ownership change first, then
   AppKit 0.106 and the mechanical breaks, then the adoptions.
4. **Phase B:** Mastra 1.86 and AI SDK 7.0.183/provider 4.0.39, with the chat
   stream type fix, error redaction, and the heartbeat option.
5. **Phase D:** SDK method replacements on the owned client.
6. **Phase F:** the built-in endpoint, AppKit identity propagation, exposure
   policy, legacy deletions, and MCP tests.
7. **Owner evaluations:** retained the split AppKit and Mastra Genie owners,
   the run-id resumable chat implementation, remote-skill staging and caching,
   and React Table 8.x for the reasons recorded above.
8. **Phase E:** upgraded Graphiti, PostGraph, PythonMonkey, the Databricks
   Python SDK floor, the Python runtime baseline, and OpenAI compatibility.

Acceptance for each step:

- Focused tests pass for every touched package, plus a demo boot (`bun run demo`).
- Run one owner-driven `bunx projen` synthesis when generated configuration
  changes. Repeat only for a Projen or generator upgrade, a substantial
  generator-ownership change, or suspected nondeterminism.
- Run `bun run version:check` and `bun run docs:link-check`.
- No compatibility aliases remain for removed AppKit or Mastra APIs.
- Unrelated failures are reported, not fixed.
