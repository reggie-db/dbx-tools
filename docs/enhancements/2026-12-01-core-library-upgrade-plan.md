# Core library upgrade and MCP serving plan

Date: 2026-12-01

Status: Proposed

## Scope

This plan covers four things:

- Upgrading the libraries dbx-tools builds on: AppKit, Mastra, Projen, the AI
  SDK, the MCP SDK, Zod, Bun, React Table, the Databricks SDKs, and the Python
  Graphiti/PythonMonkey stack.
- Removing local code that the new versions replace.
- Checking the Databricks APIs we call for streaming endpoints or SDK methods
  that could replace polling or raw REST.
- Designing one MCP serving layer that exposes agents, workflows, and plugin
  tools to both legacy and modern MCP clients.

It assumes the whole [codebase tidy audit](2026-12-01-codebase-tidy-audit.md)
is already done. Where an upgrade changes an audit item, the item is listed
under "Audit interactions".

The research was static. Six parallel reviews installed the latest versions
into scratch directories under `/tmp/dbx-upgrade/`, then diffed their `.d.ts`
files and dist JavaScript against the repository's `node_modules`. The reviews
also read the shipped release notes (AppKit through `gh`; Mastra ships no
changelogs) and type-checked the Mastra call sites against the new versions.
No repository tests ran against the new versions. Every phase below must run
the focused package tests and a demo boot before landing.

The working tree changed during the research.
`appkit-mastra/src/remote-skills.ts`, `workspaces.ts`, and `telemetry.ts` were
split into `_*.ts` modules. Re-read line references before editing.

## Version targets

| Library | Current | Target | Risk |
| --- | --- | --- | --- |
| `@databricks/appkit`, `@databricks/appkit-ui` | 0.81.0 | 0.106.0 | High (auth blocker) |
| `@databricks/lakebase` (transitive) | 0.6.0 | 0.7.0 (AppKit's pin) | Low |
| `@databricks/sdk-experimental` | ^0.17 (via AppKit) | 0.18.1, declared directly | Medium (legacy line; header change) |
| `@databricks/zerobus-ingest-sdk` | ^1.1.0 | 1.5.0 | Low; keep the separately published Zerobus package because downstream libraries consume it |
| `@mastra/core` | 1.71.0 | 1.86.0 | Medium |
| `@mastra/memory` / `pg` / `client-js` / `ai-sdk` | 1.32.1 / 1.27.1 / 1.50.0 / 1.10.5 | 1.41.3 / 1.38.0 / 1.62.0 / 1.12.1 | Medium |
| `@mastra/express` | 1.5.15 | 1.5.30 | Low; required for MCP auth context |
| `@mastra/mcp` | 2.1.0 | 2.11.0 (plus 1.18.0 for legacy, see MCP) | Medium |
| `@mastra/observability` / `otel-bridge` / `fastembed` / `isolated-vm` / `quickjs` | 1.18.1 / 1.5.11 / 1.3.2 / 0.1.2 / 0.1.3 | 1.24.3 / 1.6.2 / 1.4.0 / 0.1.4 / 0.1.6 | Low |
| `projen` | 0.104.26 | 0.105.14 | Low |
| `ai` / `@ai-sdk/*` | 7.0.126 / provider 4.0.31 | 7.0.183 / 4.0.39 | Medium (behavior changes) |
| `@modelcontextprotocol/sdk` | ^1.29 (never imported) | Remove; see MCP | Low |
| `zod` | 4.3.6 | 4.6.7 (AppKit 0.106 ships it) | Low |
| `@tanstack/react-table` | 8.21.3 | Stay on 8.x until a migration change | High if bumped |
| `react` | 19.2.8 | 19.3.1 | Low |
| `eventsource-parser` | 3.1.1 (undeclared) | 4.1.3, declared | Low |
| Bun | 1.4.2 | 1.4.5 | Low |
| `graphiti-core` | 0.30.2 | 0.32.1 | Medium (interface change) |
| `post-graph` | >=1.8,<2 | 1.16.0 | Low |
| `pythonmonkey` | 1.3.2 | 1.5.1 | Medium (SpiderMonkey rebuild) |
| `databricks-sdk` (Python) | >=0.40,<1 | Raise the floor toward 0.171.0 | Low |

All JavaScript pins live in Projen. They appear in `.projenrc.ts:118-153`,
`projen/src/pnpm-workspace.ts:83-84`, and the generated catalogs. Change them
in Projen and run `bunx projen` twice.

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

| Change | Call sites | Fix |
| --- | --- | --- |
| `client.config.getHost()`/`authenticate()` become `client.getHost()`/`client.authenticate()` | 14 sites: `node/databricks/src/fetch/workspace.ts:54,67`; `appkit-mastra` `workspaces`, `plugin.ts:1488`, `mlflow.ts:697,788`; `appkit-model-gateway` `translation.ts:197`, `registry.ts:246,266`, `_probe-cache.ts:194-195`, `transport.ts:55`; `node/search/src/client.ts:422,448` | Rename, or route through the `node/databricks` client |
| `apiClient.request({raw, payload})` removed | 10 sites: `node/genie/src/agent-mode.ts:50,114,151`, `visualization.ts:86`, `feedback.ts:30`, `space.ts:77,112`; `appkit-memory/src/databricks/client.ts:83,106,162,190` | Port to the `node/databricks` client. Phase D moves most Genie calls to SDK methods |
| `toLegacyWorkspaceClient()` callers | `node/databricks/src/workspace-client.ts:42-123`; `node/search/src/client.ts:763`; `appkit-generator/src/namespace.ts:89,145,150,172`, `dashboard.ts:264`, `genie.ts:91` | Use the `node/databricks`-owned client |
| `Plugin.asUser(req)` deprecated; its JSDoc says it skips the app-only resource guards | 17 sites across `appkit-mastra/src/plugin.ts`, `node/search/src/plugin.ts`, `lakebase-plugin.ts:263`, `appkit-generator/src/plugin.ts:201`, `node/email/src/plugin.ts:225` | Move to the app-level `appkit.asUser(req)`. Add a test on an app-only resource first |
| Zod 4.6.7 and express 4.22.3 inside AppKit | catalog pins | Raise the Zod catalog pin to 4.6.7 and check that it dedupes |

### Adopt AppKit, then delete or trim ours

| AppKit capability | Our code | Action | Est. LOC removed |
| --- | --- | --- | --- |
| `createLakebasePool` (root export) | `node/search/src/lakebase.ts` (468 LOC, its own `pg` pool) | Adopt. This settles tidy audit Phase 7 for `node/search` | ~100 |
| Lakebase `generateDatabaseCredential` and `createTokenRefreshCallback` | `node/lakebase/src/client.ts:103-160` plus helpers at 435-441 | Adopt the fetch through its structural `{request}` seam. Keep a cache only for callers outside a pool | 30-60 |
| Modular Postgres client (`listProjects`, `listBranches`, `listEndpoints`, `getEndpoint`, `generateDatabaseCredential`) | `node/appkit/src/lakebase-resolver.ts:515-700`; discovery in `lakebase/src/client.ts` | Adopt for ambient service-principal clients. Profile and OBO clients use the SDK `postgres` methods from Phase D. Map camelCase fields and bigint values | 100-150 |
| App-level `appkit.asUser(req)` returning `UserScopedApp` | `appkit-mastra/src/plugin.ts:320-340` user-scoped proxy | Remove the proxy | ~15 |
| Dev OBO fallback warning (0.106 `request-scope`) | `node/appkit/src/identity.ts:152-189` warn-dedupe patch on `Plugin.prototype.asUser` | Delete the patch once callers use the app-level API. Keep `resolveIdentityMode`/`useServicePrincipal`, which cover the production no-token fallback that AppKit lacks | ~38 |
| Beta `MlflowClient.post/postResult` | `appkit-mastra/src/mlflow.ts:817-915` `logFeedback` HTTP posting | Trim the posting only. Beta API, so pin carefully | ~30 |
| Genie plugin with agents, reasoning, visualization, and `getAgentTools` (0.95) | `appkit-mastra/src/genie.ts` (1,173), `genie-chat.ts` (604) | Spike first. Adopting it needs plugin registration and our tool wiring. Possibly several hundred LOC | unknown |
| `connectSSE` in `@databricks/appkit-ui/js` (reconnect, `lastEventId`, POST body) | `ui/lakebox/src/react/client.ts:117-135` | Evaluate before tidy audit 4.2's `eventsource-parser` choice in browser code | ~20 |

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
- **Built-in MCP route.** Mastra enables `/mcp/builtin` when `isDev() ||
  server.auth`. Our scoped gate at `server.ts:506` admits every `/mcp/*` path.
  Allowlist only our server ids.
- **Background-run observer.** `observe()` returns `{fullStream, detach}`, and
  `chat.ts:276-297` `observeBackgroundRun` never calls `detach`. Call it on
  client disconnect.

### Adopt Mastra, then delete or trim ours

| Mastra capability | Our code | Action | Est. LOC removed |
| --- | --- | --- | --- |
| `chatRoute` `heartbeatMs` (ai-sdk 1.12) | `chat.ts:51-55,221-225` heartbeat timer | Use the option, keeping our POST handler | ~10 |
| `chatRoute` `resumable: true` and the `/chat/:agentId/:chatId/stream` reconnect | `chat.ts:400-428` runs GET; `ui/mastra/src/support/active-runs.ts` (112); `mastra-client.ts:182-218` `#uiReconnect` | Spike. Native reconnect keys on chat id, but our background runs key on run id and carry follow-ups, titles, and tracing. Adopt only if run-id reconnect survives | 0-100 |
| `VersionedSkillSource`, `CompositeVersionedSkillSource`, `SkillsPG` (core 1.86, pg 1.38) | `appkit-mastra/src/_remote-skills.ts` cache, metadata, and TTL (`cachePolicy`, `readMetadata`, `writeMetadata`, `cachedAiToolsTree`, `memorySkillTree`, `removeDeletedSkills`) | Adopt the versioned store only when Lakebase storage is configured. Keep the no-database path, AI Tools, the skills CLI, and URL staging. Update the "startup-copied" wording in AGENTS.md | ~250, conditional |
| `asUserTurn`, `sealTurnMarkup`, `escapeTurnMarkup` (memory 1.41) | `genie-chat.ts:194-226` `recalledMemory`, which flattens recalled memory without escaping it | Adopt for speaker attribution and prompt-injection escaping. This adds lines but fixes a security gap | +10 |
| Agent-level `requireToolApproval` (boolean or per-call function) and `markApprovalExempt` | per-tool `requireApproval` flags in workspaces and `records.delete` | Evaluate one policy function against the per-tool flags. The existing tests pin current behavior | 0-30 |

Keep these, because Mastra does not cover them:

- Our abort route (same semantics, allowlisted).
- `MontySandbox`.
- `MountedCompositeFilesystem`, which adds mounts.
- The MLflow Unity Catalog span processor. The OTel exporter is OTLP-only.
- `model-usage.ts`, which builds per-turn UI parts.
- `workflowRoute` usage.

## Phase C: Projen, AI SDK, and the JS toolchain

| Item | Action |
| --- | --- |
| AI SDK 7.0.171 sends tool error text to browsers by default | Set `redactToolErrors: true` in `appkit-mastra/src/chat.ts:260` and `genie-chat.ts:451` unless exposure is intended. Land this before any bump |
| AI SDK 7.0.155 no longer validates `ModelMessage` input | Validate decoded history in `decodeGatewayRequest` before `streamText` (`appkit-model-gateway/src/translation.ts:43`) |
| `@ai-sdk/anthropic` 4.0.110 changes the manual-thinking tool-choice fallback | Run the `model-protocol` tests |
| provider-utils `readResponseWithSizeLimit` | Replace the capped reader in `appkit-model-gateway/src/transport.ts:142-170` and declare `@ai-sdk/provider-utils` directly (~25 LOC) |
| Bun ignores `pnpm-workspace.yaml` catalogs and reads the root `package.json` `catalog` | Check whether anything still reads `pnpm-workspace.yaml`. If nothing does, retire the `PnpmWorkspaceYaml` output in `projen/src/pnpm-workspace.ts` (up to ~290 LOC) |
| Projen 0.105 `ActionRefs.ACTIONS_SETUP_NODE` | Use it at `.projenrc.ts:188`. This closes tidy audit Phase 9's setup-node drift |
| Projen 0.105 still has no Bun lockfile, workspace protocol, or VS Code tasks support | Keep `bun-lockfile.ts`, `workspace-manifest.ts`, `bun-app.ts`, and `vscode.ts`. The task-pruning findings still hold |
| `Bun.semver.order` / `Bun.YAML.parse` | Use them only in Bun-only Projen code (`projen/src/workspace-version.ts:17,50`; `projen/src/packages.ts:31`). Published packages keep `semver` and `yaml`. This narrows tidy audit 3.10 |
| `@tanstack/react-table` 9 removes `useReactTable` in favor of `useTable`/`useLegacyTable` | Stay on 8.x. Migrate `ui/appkit/src/table/react/data-table.tsx:438` and `ui/mastra/src/react/data-grid.tsx:245` in a separate change |
| `eventsource-parser` 4 | Declare it where tidy audit 4.2 adopts it. The call sites read only `.data` |
| Zod 4.6.7, express 5.3, React 19.3, Bun 1.4.5 | Low-risk bumps. Confirm with type-checks |

## Phase D: Databricks APIs and SDKs

### Polling versus streaming

No new streaming endpoint or SDK waiter removes a polling loop we have:

| Loop | Why it stays |
| --- | --- |
| Genie message polling (`node/genie/src/chat.ts:191-221`) | `createMessageAndWait` returns only the final message, and the UI streams intermediate snapshots. Use the SDK waiter directly instead of stripping `wait` (~5 LOC) |
| Genie agent mode (`agent-mode.ts`) | Already raw SSE. The SDKs expose only `cancelResponse`, and AppKit's streaming client is plugin-bound |
| Statement execution (`appkit-generator/src/data.ts:91-117`) | No statement waiter exists in any SDK. Keep it on the shared `poll` |
| Vector index readiness (`node/search/src/client.ts:635`) | Only endpoint creation has a waiter, and we already use it (`:725`) |
| Lakebox lifecycle (`node/lakebox/src/lifecycle.ts:79-95`) | Lakebox is in no SDK |

Serving endpoint invocation keeps raw `/invocations` for streaming, because the
JS SDK's `servingEndpoints.query` does not stream.

### Raw REST to replace with SDK methods

These SDK methods exist today. The total is about 120-180 LOC.

| Our code | SDK method |
| --- | --- |
| `genie/src/feedback.ts:30` | `genie.sendMessageFeedback` |
| `genie/src/visualization.ts:86` | `genie.downloadMessageAttachmentVisualization` |
| `genie/src/space.ts:77,112` | `genie.createSpace`, `genie.getSpace({includeSerializedSpace})` (check that the response is typed) |
| `lakebase/src/client.ts:127-148` | `postgres.generateDatabaseCredential` (with `endpoint` and `claims`) |
| `lakebase/src/client.ts:193-261` | `postgres.listProjects/Branches/Endpoints`, `getProject/Branch/Endpoint` |
| `model/src/model-client.ts:303` | `servingEndpoints.list` (overlaps tidy audit 3.13) |
| `appkit-mastra/src/mlflow.ts:717-728` SCIM Me | `currentUser.me()`. Not verified |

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

Nothing is removable yet:

- The PostGraph driver (`packages/py/graphiti/.../postgraph`, ~5,000 LOC) stays.
  Graphiti PR 1777 closed unmerged, and upstream has no Postgres driver. The new
  Relate driver is not Postgres.
- The synced upstream REST and MCP sources (~3,700 LOC) stay. Neither is
  published as a package on the configured index. The REST routers have not
  changed since our pin.
- The node-runtime shims (~1,450 TS LOC) stay.

Upgrade sequence, each step with tests:

1. Upgrade `graphiti-core` to 0.32.1 and re-pin the upstream MCP source together.
   Upstream MCP main requires >=0.32. The changes:
   - `GraphOperationsInterface` gains bulk/get methods.
   - `saga_get_episode_contents` returns a 3-tuple, and our driver does not
     implement it.
   - `delete_communities` loses `group_ids`.
   - UUID lookups now check groups.
2. `post-graph` 1.16, which is within range.
3. `pythonmonkey` 1.5.1. Change both pins together: the graphiti dev extra and
   `node-runtime/bootstrap.py:25`. 1.5 rebuilds SpiderMonkey with
   SharedArrayBuffer.

Decide the `openai <3` cap, which excludes the current 3.x release. Leave
`nodejs-wheel <23` as a separate product decision.

## Phase F: MCP serving layer

### Current state (verified)

- The installed `@mastra/mcp` 2.1.0 implements only MCP 2026-07-28, over
  Streamable HTTP and stdio. `startSSE` is inherited from the core base class
  and throws (`@mastra/core/dist/mcp/index.js:147`). Our `/sse` and `/messages`
  aliases (`appkit-mastra/src/plugin.ts:1258-1274`) therefore fail today, and
  2025-era clients are rejected on `/mcp`.
- `@mastra/express` 1.5.15 does not copy the Mastra user or resource context
  into MCP tool calls. 1.5.30 does (`applyMcpRequestAuth`). Tools that require
  user context cannot work over MCP until that bump.
- `@modelcontextprotocol/sdk` is declared but never imported. Mastra's MCP
  `ext-apps` now peers on the v2 split packages.
- AppKit 0.106 ships no MCP server. It has only a Streamable-only client and
  hosted-tool declarations.
- Graphiti runs its own FastMCP server. Leave it separate.
- MCP-related code totals about 300 LOC, and none of it implements protocol.

### What Mastra provides

Mastra already serves agents and workflows, so we do not need to build agent
servers. An `MCPServer` exposes:

- each agent as an `ask_<key>` tool, which needs a description;
- each workflow as a `run_<key>` tool. A suspended workflow maps to MCP
  `input_required`.

"Streaming" in modern MCP means Streamable HTTP responses framed as SSE, plus
progress and log notifications. It is not the legacy SSE transport.

No single Mastra major covers every client era:

| Client | Transport | Endpoint | Served by |
| --- | --- | --- | --- |
| 2024-11-05 HTTP+SSE | GET stream + POST | `/sse`, `/messages` | `@mastra/mcp` 1.x `startSSE` |
| 2025 sessionful (session id, resume via `Last-Event-ID`) | Streamable HTTP | `/mcp` | 1.x `startHTTP` with `eventStore` |
| 2025 stateless | Streamable HTTP | `/mcp` | 2.x `legacy: "stateless"` (no GET, no resume) |
| 2026-07-28 | Streamable HTTP | `/mcp` | 2.x native |
| stdio, 2025 or 2026 | stdio | `dbx mcp` | 1.x for 2025 clients, 2.x for 2026 clients |

### Proposed design

Owner: `@dbx-tools/appkit-mastra` `src/mcp.ts`. It wraps only what Mastra
lacks: the dual-era pairing and the policy for which tools are exposed.

```ts
// One definition; a modern server plus an optional legacy twin with the same tools.
buildMcpServers(opts: {
  id: string; name: string; version: string;
  agents?: Record<string, Agent>; workflows?: Record<string, Workflow>; tools?: MastraTools;
  legacy?: "sse" | "stateless" | false;   // default "stateless"
}): { modern: MCPServer; legacy?: MCPServer };

// Route table consumed by the existing alias rewrite; replaces the duplicated literals.
mcpAliases(id: string, legacy: boolean): Record<"/mcp" | "/sse" | "/messages", string>;

// Expose any AppKit ToolProvider (search, memory, Genie, web search, generator, ...).
// Reuses agents.ts adaptPluginToolkit/toolkitEntryToMastraTool.
mcpToolsFromPlugin(plugin: ToolProvider, opts?: {
  include?: string[];
  effects?: ("read" | "write" | "destructive")[];  // default ["read"]
  confirm?: boolean;  // wrap writes in a suspend with a {confirm} resume schema
}): MastraTools;

// Sugar for exposing a single agent as its own server.
agentMcpServer(agent: Agent, opts?: { id?: string; legacy?: "sse" | "stateless" | false }): McpServerPair;
```

How it serves both client eras:

- Register both servers in Mastra's `mcpServers` and let `@mastra/express` mount
  them. No separate `mountMcp` is needed.
- The existing URL rewrite (`plugin.ts:542-562`, ~30 LOC) points `/mcp` at the
  modern server, and `/sse` and `/messages` at the `${id}-legacy` server.
  Modern clients, 2025 stateless clients, and 2024 SSE clients then reach the
  same tools without configuring anything.
- Add a stdio entry at `packages/js/cli/dbx-tools/src/mcp/cli.ts`, forwarded as
  `dbx mcp`. It defaults to 1.x `startStdio` for 2025 clients and has a flag for
  2.x. Identity comes from the resolved local profile, passed explicitly.

What to expose by default:

| Capability | How | Default |
| --- | --- | --- |
| Agents (analyst, support, ...) | `ask_<key>` | On, except agents with approval-gated tools. An agent that suspends returns `finishReason: suspended` with no MCP resume path. There is no thread id, so no memory continuity |
| Workflows (generator, ...) | `run_<key>` | On. Mutating steps use a confirm suspend |
| Read tools (web search, memory recall, search queries, Genie query) | `mcpToolsFromPlugin`, `effects: ["read"]` | On. They need user context, so the express bump is required. Web fetch is an egress risk, so allowlist it |
| Write tools (memory save, search writes, generator mutations) | `confirm: true` | Off |
| `send_email`, Lakebox create/stop, ambient `mcp.tools` | none | Never. The MCP server ignores `requireApproval` |
| Model gateway | Not MCP | It is already OpenAI-compatible HTTP |

Code changes:

- `@modelcontextprotocol/sdk`: drop it from `.projenrc.ts`, or re-declare only
  the v2 packages that Mastra peers on.
- `@mastra/mcp` 1.x: add it as an aliased dependency (`@mastra/mcp-legacy`)
  that only `mcp.ts` imports.
- `config.ts:573-600`: fix the docs that describe `/sse` as working.
- Add MCP tests. There are none today.

Decision gate: spike two `@mastra/mcp` majors in one process before committing.
If they conflict, fall back to 2.x only with `legacy: "stateless"`, which drops
2024 SSE and 2025 resumability, and document that limit. Mastra plans to remove
the 1.x line in the next core major, so keep the legacy twin behind
`legacy: "sse"` so it can be deleted cleanly.

Open questions:

- **Approval over MCP.** It is unsafe until tested.
- **External bearer or OAuth for Databricks Apps.** How MCP clients outside the
  app authenticate is unverified, and Mastra's OAuth middleware needs an IdP.
- **Client support for 2026-07-28.** Which real clients speak it is unverified.
- **Route collision.** `/api/mcp` collides with our `/mcp` alias if Mastra's
  built-in route is enabled.

## Audit interactions

- **4.1 SSE writer:** stands, because AppKit's writer is internal. If Phase B
  adopts `chatRoute`, the heartbeat moves to Mastra.
- **4.2 SSE reader:** evaluate AppKit `connectSSE` for browser code. Node code
  uses `eventsource-parser` 4, declared.
- **2.5 MCP aliases:** absorbed by `mcpAliases()` in Phase F.
- **3.10 semver:** narrowed. `Bun.semver` applies only to Bun-only Projen code.
- **3.13 model listing:** use `servingEndpoints.list` from the owned SDK client.
- **3.14 authenticated fetch:** the owner becomes the `node/databricks` client
  from Phase A.
- **3.15 Databricks wrappers:** resolved by Phase A.
- **Phase 7, `node/search` pool:** resolved by `createLakebasePool`.
- **Phase 9, setup-node drift:** resolved by Projen `ActionRefs`.
- **Evaluations list:** Lakebase credentials are answered by Phase A. Mastra
  versioned skills are partly answered, conditional on PG. `useChartUITokens`
  is answered with keep.

## Order

1. **Safety fixes on current versions:** `redactToolErrors`, gateway message
   validation, the `detach` call, and the `/mcp/*` allowlist.
2. **Low-risk bumps:** Projen 0.105, AI SDK 7.0.183, Zod 4.6.7, React 19.3,
   Bun 1.4.5, `@mastra/express` 1.5.30, and `post-graph` 1.16.
3. **Phase A:** the `node/databricks` client ownership change first, then
   AppKit 0.106 and the mechanical breaks, then the adoptions.
4. **Phase B:** Mastra 1.86, with the chat stream type fix and the heartbeat
   option.
5. **Phase D:** SDK method replacements on the owned client.
6. **Phase F:** the dual-server MCP spike, then the wrapper, the CLI stdio
   entry, and tests.
7. **Spikes:** AppKit Genie plugin, Mastra resumable chat, versioned skills,
   and react-table 9.
8. **Phase E:** Python, starting with graphiti-core 0.32.1 together with the
   MCP re-pin, then PythonMonkey 1.5.1.

Acceptance for each step:

- Focused tests pass for every touched package, plus a demo boot (`bun run demo`).
- Run `bunx projen` twice; the second run produces no diff.
- Run `bun run version:check` and `bun run docs:link-check`.
- No compatibility aliases remain for removed AppKit or Mastra APIs.
- Unrelated failures are reported, not fixed.
