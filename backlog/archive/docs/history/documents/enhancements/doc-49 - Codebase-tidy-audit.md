---
id: doc-49
title: Codebase tidy audit
type: other
created_date: '2026-12-11T22:43:40Z'
updated_date: '2026-12-11T23:06:19Z'
---
> Imported supporting material for [TASK-67](../../../../tasks/task-67%20-%20Codebase-tidy-audit.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Codebase tidy audit

Date: 2026-12-01

Status: Completed and archived 2026-12-01

## Scope

Repository-wide read-only review for repeated code, repeated utilities, verbose
code, documentation cruft, and package partitioning. Six parallel reviews
covered: foundation utilities, Node Databricks integrations, AppKit plugins, UI
packages, CLI/Projen/Python/root tooling, and documentation.

The [core-first duplication cleanup](../../../../../docs/work/enhancements/doc-70%20-%20Core-first-duplication-cleanup.md) still owns
host-path containment. The [projen task pruning](doc-48%20-%20Projen-task-pruning.md)
plan owns watcher, release, binding, and clean tasks. The
[shared brand typography](doc-51%20-%20Shared-brand-typography-and-assistant-density.md)
plan owns UI typography tokens and chat empty-state work. This plan does not
repeat them.

Line references were current on 2026-12-01. Re-read the cited code before
editing. LOC estimates come from the duplicated bodies and are not measured
diffs. Removing a barrel-exported symbol changes the public API, so remove it at
the source module and regenerate with `bunx projen`.

Spot-verified before writing: the orphan `record_parsers.py`, tracked
`test-results/.last-run.json`, missing AGENTS.md paths, empty `teams`
directories, `abortableSleep`, literal model-gateway and Mastra workflow
routes, no in-repository `databricks-zerobus` dependents, and the fixed bug still active.

## Phase 1: Deletions and tracked cruft (completed 2026-12-01)

| #   | Item                                                          | Evidence                                                                                                                                                                                           | Action                                                                                                                                                               |
| --- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1 | Orphan Python module with a divergent `_parse_embedding` copy | `packages/py/graphiti/src/dbx_tools/graphiti/postgraph/record_parsers.py` (no importer); `.../postgraph/operations/entity_edge_ops.py:301-310`                                                     | Delete the module and keep the ops copy (~130 LOC)                                                                                                                   |
| 1.2 | Tracked test artifact                                         | `test-results/.last-run.json`; no `.gitignore` rule                                                                                                                                                | `git rm` and add the ignore rule through Projen                                                                                                                      |
| 1.3 | Empty or stale directories                                    | `packages/js/{node,shared,ui}/teams` (Teams removed in `e65e2770e`); `packages/js/node/appkit-graphiti` (only `dist/`, `lib/`); `projen/eslint-rules/`; `projen/lib/`; root `tsconfig.tsbuildinfo` | Delete locally                                                                                                                                                       |
| 1.4 | Externally consumed package                                   | `packages/js/node/databricks-zerobus` (55 LOC, no in-repository dependents)                                                                                                                        | Keep it as a separate published package because downstream libraries consume it. Do not fold it into `databricks`, which would pull the native SDK into 5 dependents |
| 1.5 | Notes outside `docs/`                                         | `research/*.md` (3 files)                                                                                                                                                                          | Move them under `docs/` or delete them                                                                                                                               |
| 1.6 | Compatibility fallback                                        | `appkit-generator/src/research.ts:52,105-113`: optional `fetchAssetPage` that the only caller always passes                                                                                        | Make it required and delete the fallback                                                                                                                             |
| 1.7 | Unreachable guards                                            | `appkit-mastra/src/plugin.ts:720-742` plus 13 `firstNonEmpty(req.params.x) ?? ""` sites                                                                                                            | Use `req.params.x` directly (~15 LOC)                                                                                                                                |
| 1.8 | Double PythonMonkey cache                                     | `packages/py/node-runtime/.../runtime.py:178-186` re-memoizes `bootstrap.py:366-372`                                                                                                               | Remove the wrapper                                                                                                                                                   |

## Phase 2: Route-contract violations (completed 2026-12-01)

| #   | Item                                                  | Evidence                                                                                                     | Action                                                                           |
| --- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 2.1 | Model gateway client and server repeat literal routes | `shared/model-gateway/src/client.ts:74,80`; `appkit-model-gateway/src/plugin.ts:39-50`                       | Add `MODEL_GATEWAY_ROUTES` to `shared/model-gateway` and import it on both sides |
| 2.2 | Mastra workflow stream route is literal               | `appkit-mastra/src/plugin.ts:1646`                                                                           | Add `workflowStream` to `shared/mastra/src/routes.ts`                            |
| 2.3 | Generator rebuilds its own base path                  | `appkit-generator/src/plugin.ts:75-77` instead of `GENERATOR_BASE_PATH` (`shared/generator/src/brand.ts:16`) | Use the shared constant                                                          |
| 2.4 | Mastra client config is not schema-parsed             | `appkit-mastra/src/plugin.ts:496-518`                                                                        | `MastraClientConfigSchema.parse(...)`                                            |
| 2.5 | MCP alias paths are typed twice                       | `appkit-mastra/src/mcp.ts:103-105`; `plugin.ts:1293-1295`                                                    | Define them once in `mcp.ts`                                                     |
| 2.6 | Demo bus page hard-codes its plugin paths             | `packages/demo/client/src/pages/Bus.tsx:32,120,148`; `packages/demo/server/bus-demo.ts:103-108`              | Shared route constants plus `clientConfig()`                                     |
| 2.7 | Stale route documentation                             | `appkit-mastra/src/plugin.ts:25-28` names `/route/history` and `/route/threads`                              | Fix the comment                                                                  |

## Phase 3: Consolidate repeated utilities on existing owners (completed 2026-12-01)

Each row names an owner that already exists. Replace the local copies and do
not add a new helper unless the row says so.

| #    | Concern                                | Owner                                                                        | Copies                                                                                                                                                                                                                                                                                                                                                   |
| ---- | -------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1  | `isRecord`                             | `shared/core/src/object.ts`                                                  | `appkit-model-gateway/src/profile-fallback.ts:255`, `routes.ts:168`; `appkit-mastra/src/chart.ts:796`; `ui/mastra/src/react/tool-pill.tsx:446`, `support/browser-transcript.ts:100`, `support/chart-option.ts:55`; `lakebase/src/client.ts:457`; `model-protocol/src/gateway-decode.ts:274`; `shared/core/src/http.ts:196`                               |
| 3.2  | Trim-to-undefined string helpers       | `shared-core` `trimToUndefined`/`trimToNull`                                 | `auth/src/_databricks-cli.ts:207`; `auth/src/client.ts:299`; `lakebase/src/client.ts:468`; `model/src/_ranking.ts:400`. `model-protocol` `stringValue` does not trim, so check it before swapping                                                                                                                                                        |
| 3.3  | `sleep` with signal                    | `shared/core/src/async-utils.ts:308`                                         | `appkit-model-gateway/src/profile-fallback.ts:260-276`                                                                                                                                                                                                                                                                                                   |
| 3.4  | Deadline polling                       | `shared-core` `poll` (`async-utils.ts:203`)                                  | `search/src/client.ts:635-652`; `lakebox/src/lifecycle.ts:80-86`. Confirm the timeout error semantics match                                                                                                                                                                                                                                              |
| 3.5  | Retry backoff                          | `shared-core` `boundedRetryDelay`                                            | `node/appkit/src/lakebase-resolver.ts:279`                                                                                                                                                                                                                                                                                                               |
| 3.6  | Non-throwing JSON parse                | `shared/core/src/json.ts` `parse`/`parseRecord`                              | `lakebox/src/rest.ts:257`; `appkit-model-gateway/src/model-context.ts:276`, `reasoning-adapt.ts:79`; `model-protocol/src/gateway-decode.ts:231`; `postgres/src/persistence.ts:267`; `node/core/src/project-utils.ts:406`; `shared/mastra/src/genie-visualization.ts:36`                                                                                  |
| 3.7  | `errorMessage`                         | `shared/core/src/error-utils.ts:35`                                          | `ui/lakebox/src/react/use-lakebox.ts:194`, plus 7 inline `instanceof Error ? .message` sites in ui/mastra, ui/appkit, and the demo                                                                                                                                                                                                                       |
| 3.8  | Trailing-slash host normalization      | `shared/core/src/net.ts` `urlBuilder`                                        | 8 sites: `auth/src/client.ts:231`, `_profile-config.ts:232`; `lakebase/src/client.ts:419`; `lakebox/src/rest.ts:182`; `model/src/invoke.ts:63,107`; `model/src/model-client.ts:135,227`                                                                                                                                                                  |
| 3.9  | npm registry detection                 | `node/core/src/project-utils.ts:535` `npmRegistry()`                         | `projen/src/npm-release.ts:81,147` read `NPM_CONFIG_REGISTRY` directly. Keep one public-npm URL constant (`projen/src/release-context.ts:11` vs `bun-lockfile.ts:43`)                                                                                                                                                                                    |
| 3.10 | Semver comparison                      | `semver` (already a core dependency)                                         | `cli/dbx-tools/src/bootstrap.ts:55-59` (ignores prereleases); `projen/src/workspace-version.ts:33-52`; `node/core/src/bin.ts:214-221`                                                                                                                                                                                                                    |
| 3.11 | Subprocess spawn                       | `@dbx-tools/core` `exec`                                                     | `tunnel/src/frp.ts:12,133`; `cli/service/src/_host.ts:1`, `_startup.ts:1`; `projen/tasks/python-sync.ts:6,158,168,287`                                                                                                                                                                                                                                   |
| 3.12 | Environment reads                      | `node/core` `configUtils`                                                    | `databricks-zerobus` `resolveVariable`; `appkit-mastra/src/mlflow.ts` reads ~20 `process.env` keys. Check whether they are intentional external environment contracts                                                                                                                                                                                    |
| 3.13 | Model catalogue cache and listing      | `node/model/src/_cache.ts` `modelCatalogueCache`; `model-catalog.ts:102,129` | `model/src/model-client.ts:165,251-270` (module-level Map and TTL cache, raw REST listing). Also drop the `listProfiles` pass-through at `model-client.ts:332` (~30 LOC)                                                                                                                                                                                 |
| 3.14 | Authenticated fetch with 401 refresh   | `appkit-model-gateway/src/transport.ts:106-123` `fetchWorkspace`             | `smart-router.ts:723-750`; `ai-decide.ts:522-548`; `lakebase/src/client.ts:420-423`; `model/src/model-client.ts:141-150`. The final owner should be `node/databricks` or `auth`; 8 more host+authenticate+fetch sites follow (`appkit-mastra/src/rest.ts:36-52`, `model.ts:246`, `appkit-memory/.../client.ts:221`, `model/src/invoke.ts:151`) (~85 LOC) |
| 3.15 | Pass-through wrappers                  | `node/appkit/src/databricks.ts:33,57`                                        | `node/databricks/src/workspace-client.ts:49-63`. Re-export or move them, without wrapping                                                                                                                                                                                                                                                                |
| 3.16 | `uniqueReasoningEfforts` defined twice | `node/model`                                                                 | `metadata.ts:347`; `reasoning-translation.ts:522,539`. Keep one generic `unique<T>`                                                                                                                                                                                                                                                                      |

Progress on 2026-12-01: 3.1-3.4, 3.6-3.13, and 3.16 are complete. Item 3.5 stays
unchanged after verification: `boundedRetryDelay` selects from a fixed schedule,
while the Lakebase resolver deliberately applies exponential growth, a hard cap,
and random jitter to desynchronize concurrent application starts. Substituting the
existing helper would change that behavior rather than consolidate it.

Item 3.12 also stays unchanged after verification. The remaining direct reads are
Zerobus overrides, MLflow, OpenTelemetry, and standard Databricks environment
contracts consumed by their owning libraries and deployment platforms. Routing
them through `configUtils` would add the `DBX_TOOLS_` scope and change those
external variable names.

Items 3.14 and 3.15 are complete. `@dbx-tools/databricks` now owns authenticated
workspace fetch, including relative host resolution, AppKit or `AuthClient`
authentication, and one credential-refresh retry after canceling a rejected 401
body. Workspace-client construction and refresh remain directly re-exported from
their `@dbx-tools/appkit` owner without pass-through wrappers.

## Phase 4: New shared helpers where no owner exists (completed 2026-12-01)

Add each helper once, then migrate every listed copy in the same change.

| #    | Helper                                                                                                                                    | Proposed owner                                                                                 | Copies                                                                                                                                                                                                                                                                                                                                         |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1  | SSE response writer: `openEventStream(res)`, `writeEvent`, close-to-abort signal                                                          | `packages/js/node/appkit`                                                                      | `appkit-generator/src/plugin.ts:190-207`; `appkit-lakebox/src/plugin.ts:348-355`; `appkit-mastra/src/server.ts:566-573`; `appkit-model-gateway/src/translation.ts:85-92`; `model-protocol/src/gateway-encode.ts:601`; `res.on("close", ...)` at `appkit-mastra/src/plugin.ts:748,793,836,877` (~45 LOC)                                        |
| 4.2  | SSE frame reader                                                                                                                          | First check `eventsource-parser` (installed but undeclared). Otherwise `shared-core`           | `genie/src/agent-mode.ts:172-210`; `ui/lakebox/src/react/client.ts:117-135`; `appkit-web-search/src/search.ts:288`; `appkit-mastra/src/telemetry.ts:311`; `shared/generator/src/brand.ts:236` (~100 LOC)                                                                                                                                       |
| 4.3  | `requestHeaders(req)`                                                                                                                     | `packages/js/node/appkit`                                                                      | `appkit-lakebox/src/plugin.ts:433-443`; `appkit-model-gateway/src/routes.ts:158-164` (array handling differs)                                                                                                                                                                                                                                  |
| 4.4  | Probe cache, plus one `NEGATIVE_PROBE_TTL_MS`                                                                                             | `appkit-model-gateway` private module                                                          | `smart-router.ts:36,185-240,346-369,702`; `ai-decide.ts:41,117-120,288-304,384-393` (~50 LOC)                                                                                                                                                                                                                                                  |
| 4.5  | `readJsonFile`/`writeJsonFile`                                                                                                            | `node/core` or `node/fs`                                                                       | 7 writers in `projen/src/workspace-*.ts`, `projen/tasks/python-sync.ts:207`, `cli/dbx-tools/src/bootstrap.ts:181`, `cli/service/src/_config.ts:30`; ~8 `JSON.parse(readFileSync)` reads                                                                                                                                                        |
| 4.6  | Bun executable resolution                                                                                                                 | `node/core`                                                                                    | `projen/src/_task-command.ts:16`; `projen/src/npm-packaging.ts:68`; `cli/dbx-tools/src/bun.ts:95-101`                                                                                                                                                                                                                                          |
| 4.7  | One private subprocess builder                                                                                                            | `projen/src/_task-command.ts`                                                                  | Five wrappers at `:20-108` restate the same option block (~50 LOC)                                                                                                                                                                                                                                                                             |
| 4.8  | Service CLI scaffold                                                                                                                      | `@dbx-tools/cli-service`                                                                       | `cli/dbx-tools/src/graphiti/cli.ts:49-101`; `lakebase-proxy/cli.ts:31-89` (~30 LOC)                                                                                                                                                                                                                                                            |
| 4.9  | UI primitives: `CopyButton`/`useCopyFeedback`, `IconTooltipButton`, `ConfirmDialog`, safe storage plus `useStoredState`, `useElementSize` | `@dbx-tools/ui` (next to `clipboard.ts`)                                                       | Copy: 4 sites (the lakebox copy has no error handling, `lakebox-panel.tsx:358`). Tooltip button: 26 sites in 13 files. Confirm dialog: 3 sites. Storage: ~10 sites, including 3 repeated `browserStorage()` getters in `ui/mastra/src/support/`. Element size: `chat-thread-layout.tsx:18-33`, `mastra-assistant.tsx:278-292` (~265 LOC total) |
| 4.10 | Email approval rows                                                                                                                       | Existing `ui/appkit/src/email/react` (`fields.ts:13`, `email-approval-card.tsx:37-41`)         | `ui/mastra/src/react/bubbles.tsx:94-150` (~40 LOC)                                                                                                                                                                                                                                                                                             |
| 4.11 | SQL code block                                                                                                                            | Existing `ui/appkit/src/react/highlighted-code.tsx:59`                                         | `ui/mastra/src/react/markdown.tsx:422`                                                                                                                                                                                                                                                                                                         |
| 4.12 | Mastra client transport                                                                                                                   | Private `absoluteUrl()`/`chatTransport()`; agent path builder in `shared/mastra/src/routes.ts` | `ui/mastra/src/support/mastra-client.ts:117,167,197,223,293` origin fallback; `#uiSend`/`#uiReconnect` at `:160-215`; inline agent paths `:255,279,296,356` (~40 LOC)                                                                                                                                                                          |

Progress on 2026-12-01: 4.1 is complete for Node/Express responses.
`@dbx-tools/appkit` now owns event-stream headers, JSON or raw SSE frames, and
response-close abort signals. The model-protocol encoder keeps its
protocol-specific frame strings, and model-gateway translation keeps its WHATWG
`Response` construction; neither is a Node response writer.

Item 4.2 is complete by adopting the installed `eventsource-parser` owner and
declaring it directly in each true SSE consumer. Genie Agent Mode, Lakebox
metrics, native web search, and generator brand streams now use its
spec-compliant chunk, CRLF, comment, and multiline-data handling. Mastra trace
capture remains line-oriented because AI SDK data streams treat each `data:`
line as an independent frame without requiring SSE blank-line delimiters.

Item 4.3 is complete. `@dbx-tools/appkit` now converts Node request headers to
WHATWG `Headers`, preserving repeated values through `append`; Lakebox upgrades
and model-gateway inference both use that owner.

Item 4.4 is complete. A private model-gateway capability-probe cache now owns
identity-scoped process caches, AppKit persistence, probe records, refresh and
expiration policy, cleanup, and the single negative-probe TTL. Smart Router
retains only its candidate-menu invalidation, and `ai_decide` retains only its
probe request.

Item 4.5 is complete. `@dbx-tools/core` now owns synchronous and asynchronous
JSON-file reads plus formatted writes, including optional directory creation,
file mode, and atomic replacement. Projen workspace tooling, Python source sync,
release inspection, CLI bootstrap, CLI service state, and AppKit OpenAPI loading
use that owner instead of repeating host-file parsing and serialization.

Item 4.6 is complete. `@dbx-tools/core` now resolves Bun to the active runtime
when the process is Bun and otherwise to the ambient `bun` command. Projen task
commands, npm packing, CLI execution, and initial workspace synthesis use that
single rule. CLI Service retains its package-pinned Bun binary because service
compilation requires the declared Bun version rather than the caller runtime.

Item 4.7 is complete. Projen's task command helpers now share one private
subprocess builder for executable resolution, argv copying, environment,
standard streams, cancellation, and exit checking. The public helpers retain
their distinct run, spawn, capture, try, and quiet-success return contracts.

Item 4.8 is complete. `@dbx-tools/cli-service` now owns the schema-bound service
installation scaffold: it attaches the consuming CLI's option schema to
`service install`, parses those values, and supplies them to the definition
factory. Graphiti and Lakebase proxy use the shared builder.

Item 4.9 is complete. `@dbx-tools/ui` now owns clipboard feedback and the compact
copy action, icon buttons with tooltips, confirmation dialogs, safe browser
storage and stored React state, and element-size observation. Mastra, Lakebox,
the shared AppKit UI, and the demo use those owners instead of repeating the
same compositions, storage exception handling, and `ResizeObserver` effects.
Specialized text-tab tooltips and the written-feedback dialog retain their
custom triggers because they are not icon-button or confirmation-dialog
compositions.

Item 4.10 is complete. The shared email UI now exports the compact labeled field
row used by its own preview, and Mastra approvals reuse that row plus the shared
address formatter instead of maintaining a second email-field layout.

Item 4.11 is complete. Mastra's formatted SQL surface now uses the shared
`HighlightedCodeBlock`; Mastra retains only SQL formatting and its copy action.

Item 4.12 is complete. The shared Mastra contracts now build encoded agent chat
paths. The browser client uses that owner plus one origin resolver and one
`DefaultChatTransport` factory for new turns, reconnects, approvals, and run
abort routes.

## Phase 5: Split oversized modules (completed by ownership review 2026-12-01)

The current review is recorded in
[`../../research/codebase-tidy/2026-12-01-phase-5-module-split-review.md`](../../../../../docs/research/codebase-tidy/doc-80%20-%20Phase-5-module-split-review.md).
The proposed moves were intentionally retained in their current owners. The
largest files coordinate shared lifecycle or state, already delegate cohesive
capabilities, or would require a parallel context/configuration model merely to
cross a file boundary. Phase 6 public-surface pruning precedes any future module
split so new entry points are not created for exports that should be removed.

| File                                                  | LOC                                             | Split                                                                                                                                                                 |
| ----------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/mastra/src/react/mastra-chat.tsx` `useMastraChat` | ~1,485-line hook                                | Thread/persistence, stream/run, approvals, and sidebar hooks                                                                                                          |
| `appkit-mastra/src/plugin.ts`                         | 1,762                                           | `routes/*.ts` per route group; the class keeps lifecycle and config                                                                                                   |
| `appkit-mastra/src/agents.ts`                         | 1,510                                           | `code-mode.ts`, `toolkit.ts`, `instructions.ts`; `buildAgents` stays                                                                                                  |
| `appkit-mastra/src/mlflow.ts` + `telemetry.ts`        | 915 + 844                                       | Move the generic MLflow REST client to a Node package and keep the Mastra span wiring in place                                                                        |
| `projen/src/project-js.ts` `initProject`              | 1,702 (324-line function)                       | Release wiring, package files, tsconfig/workspace                                                                                                                     |
| `.projenrc.ts`                                        | 1,666 (~1,000 lines of per-package rule tables) | Move the rule table into a data module                                                                                                                                |
| `shared/core/src/object.ts`                           | 1,468                                           | Move `toNumber`/`toDuration`/`toDate`/`toBoolean` into `coerce.ts`                                                                                                    |
| Long functions                                        | 100-200 lines each                              | `auth-gate/src/auth.ts:75`; `model-protocol/src/gateway-encode.ts:54,245,368`; `auth/src/_profile-config.ts:382`; `model/src/_ranking.ts:40`; `genie/src/chat.ts:144` |

## Phase 6: Shrink the public surface (completed 2026-12-01)

Removing exports is an API change. Lockstep releases with no compatibility
shims (AGENTS.md) make it acceptable, but do it per package with focused tests.

- Dead exports (no importer outside the defining file): `modelForClass`,
  `rankModelIdLive`, `markdownToHtml`, `universalSearchTool`, `addDocumentsTool`,
  `DatabaseCredential`, `createModelClientWithDependencies`,
  `isFoundationModelIdentity`, `learnedReasoningCatalogue`, `reasoningLevelsFor`,
  `brandContextPrompt`, `brandContextJsonSchema`, `forEachHeaderValue`,
  `AutoConfigurePolicy`, `LakeboxServiceSnapshot(Schema)`, `MemoryBackend(Schema)`,
  `MemoryRecord(Schema)`, `Recall/RememberMemoryResultSchema`, `ResolveAddresses`,
  `ResolvedAddress`, `formatBytes`, `THREAD_TAB_SEED_MAX`, `StoredActiveRunSchema`,
  `BrowserMessageTimestampsSchema`, `detectToolSourceLanguage`, `renderDataCell`.
  Several appear in READMEs, so update those in the same change.
- Internal-only exports in shared-core: `errorMessages`, `toBase32`, `isCollection`,
  `isEmpty`, `isContainer`, `findLast`, `findLastIndex`, `DATABRICKS_APP_SOURCE_ROOT`,
  `tieAbortSignal` (inline it into `poll` through `combineAbortSignals`).
- About 218 Node-integration exports and 290 AppKit exports are referenced only
  by tests or their own package. Triage the largest groups:
  `appkit-mastra/src/telemetry.ts` (~30), `remote-skills.ts` (~12), and
  `workspaces.ts` (~9).
- Resolve brand-schema ownership. `shared/core/src/brand-utils.ts`,
  `shared/generator/src/brand.ts`, and `node/core/src/brand-files.ts` all handle
  brand context.

The named dead package exports were removed. Private-module contracts such as
`AutoConfigurePolicy`, Lakebox service snapshots, memory backend records, and
web-search resolver types remain exported only between underscore-prefixed
source modules; the barrel generator already excludes those modules, so they
were not part of the published surface. Local UI and shared-core implementation
helpers are now private, and the header iterator moved to a private shared-core
module used by the public cookie and token APIs.

`tieAbortSignal` remains public after current-code verification. AppKit SDK
context adaptation and automatic database setup both consume its one-way
controller mutation semantics across the package boundary; replacing it with
`combineAbortSignals` would change controller identity and cancellation
behavior. This is a corrected keep decision rather than an unaddressed export.

Mastra telemetry, remote-skill provisioning, and workspace implementation files
now sit behind narrow public facade modules. The published surface retains only
documented chat-trace hooks, user-configurable skill source types, and the
Databricks workspace constructor/configuration types. Test-only constants,
parsers, provisioning records, request-context binders, and filesystem helpers
remain available only through underscore-prefixed internal modules.

Brand ownership is now explicit: shared-core owns the browser-safe schema and
defaults, node core owns file discovery plus documentation-oriented JSON Schema
and prompt serialization, and shared generator owns generator workflow wire
contracts. The docs generator calls the node owner directly.

## Phase 7: Package partitioning (completed 2026-12-01)

| Package                 | Size                                                           | Recommendation                                                              |
| ----------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `shared/email-template` | ~8 LOC of source plus generated assets                         | Merge into `shared/email`                                                   |
| `shared/genie-code`     | ~150 LOC, 2 consumers                                          | Fold into `cli/dbx-tools` if no browser consumer appears                    |
| `shared/graphiti`       | ~140 LOC, consumed by `appkit-memory` and the CLI              | Keep it unless a browser-safe home is clearly better                        |
| `node/databricks`       | 1,263 LOC, thin over `node/appkit/src/databricks.ts`           | After 3.15, decide whether `workspace-client` belongs in `appkit`           |
| `node/search`           | `lakebase.ts` (468 LOC) has its own `pg` pool factory          | Reuse `postgres`/`lakebase` pool ownership                                  |
| `projen/src`            | 44 flat files in `release*`, `python*`, `workspace-*` clusters | Decide the `index.<sub.folder>.ts` barrel contract before adding subfolders |
| `cli/dbx-tools`         | 82 files, 17 subdirectories                                    | Check whether `brand/` and `genie-code/` belong in their owning packages    |

No merge for `model`/`model-protocol`: merging would pull the AI SDK into
`model`'s 5 dependents. Mastra and Lakebox UI stay separate per AGENTS.md.

Current-consumer verification changed one recommendation and completed one
move. `shared/email-template` is not an 8-line package: its authored template is
about 419 lines and owns React Email, React, shared branding, generated assets,
and the universal server/browser presentation boundary. Merging it into the
Zod-only `shared/email` package would pull that runtime into wire-contract and
CLI consumers, so it remains separate. `shared/graphiti` also remains the
browser-safe contract shared by AppKit memory, the CLI, and generated Python
bindings.

`shared/genie-code` had only one runtime consumer, the consolidated CLI. Its
schemas, defaults, profile-home naming, and tests now live under
`cli/dbx-tools/src/genie-code`, and the standalone package and workspace
dependency were removed. The `dbx genie-code` subpath remains the public owner.

`node/databricks` remains the composition owner for workspace identity, file
paths/filesystems, cloud location, network resolution, and default workspace
client selection. It directly re-exports AppKit-owned client construction and
refresh without wrappers; moving the remaining workspace utilities into AppKit
would invert the current dependency and mix general Node behavior into the
AppKit lifecycle package.

Search's Lakebase backend already accepts an AppKit-managed pool when present
and reuses `@dbx-tools/postgres` startup-role configuration for standalone
`pg.Pool` construction. Neither `postgres` nor `lakebase` currently owns a
generic credential-refreshing pool factory that can replace that standalone
lifecycle without adding a new abstraction, so no parallel helper was added.

Projen's flat release, Python, and workspace files remain flat until a public
folder-entrypoint contract is required; moving them only for visual grouping
would add generated `index.<folder>.ts` entry points. The CLI's `brand/` remains
CLI orchestration over appkit-generator and workspace APIs, while `genie-code/`
now owns both its command and contracts.

## Phase 8: Documentation (completed 2026-12-01)

| #    | Item                                                    | Evidence                                                                                                                                                                                                                | Action                                                                                                                             |
| ---- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 8.1  | AGENTS.md cites missing paths                           | `AGENTS.md:56,57,69`: `cli/lakebase-proxy` and `cli/tunnel` are under `cli/dbx-tools/src/`; `scripts/lakebox-service.py` is under `node/appkit-lakebox/scripts/`                                                        | Fix the paths                                                                                                                      |
| 8.2  | AGENTS.md "Primary ownership" carries package internals | `AGENTS.md:42-72`: about half the file; 30 lines over 400 characters                                                                                                                                                    | One owner line per capability. Move internals (Lakebox SSH pools, UID hashing, Mastra storage, tunnel signals) into module headers |
| 8.3  | Release process documented three times                  | `AGENTS.md:104-115`; `projen/README.md:40-50,600-660`                                                                                                                                                                   | `projen/README.md` owns it; AGENTS.md keeps a 3-bullet summary                                                                     |
| 8.4  | Open items archived                                     | `backlog/archive/docs/history/documents/enhancements/doc-28 - Node-proxy-parity-audit.md` (active), `2026-10-04-pythonmonkey-auth-lockups.md` (proposed), `2026-10-05-model-proxy-event-loop-wedge.md` (open, high severity)                   | Restore the wedge to `backlog/docs/work/bugs`; reactivate or close the other two                                                                |
| 8.5  | Completed items active                                  | `backlog/docs/work/bugs/2026-11-04-model-retirement-prefix-matching.md` (fixed in v0.9.201); `2026-11-10-model-catalog-integration.md` (shipped by v0.9.208); `2026-11-10-projen-task-pruning.md` (implemented, with deferred work)  | Archive them; split the deferred pruning work into a new dated plan                                                                |
| 8.6  | Incomplete archive indexes                              | `backlog/archive/docs/history/documents/bugs/doc-13 - Archived-bugs.md` lists 2 of 6; `backlog/archive/docs/history/documents/doc-1 - Archived-work.md` has no index of the 41 plans; `2026-10-06-graphiti-falkordb-python-pruning.md` has no status line                                                | Index every entry with its status and archive date                                                                                 |
| 8.7  | `docs/README.md` is contributor material                | `docs/README.md:6-52,101-130,161-166`: policy duplicated from AGENTS.md, the build block repeated 3 times, Cloudflare DNS operations                                                                                    | Turn it into a short guide index and move the build and DNS steps to `projen/README.md`                                            |
| 8.8  | Duplicated guide content                                | Model gateway: `docs/cli-and-local-services.md:63-73`, `cli/dbx-tools/README.md:52-66`, `docs/model-gateway.md:6-16`. CLI install and profiles: `docs/cli-and-local-services.md:7-32` vs `cli/dbx-tools/README.md:7-19` | The CLI README owns it; the guides link to it                                                                                      |
| 8.9  | Reviewer boilerplate in release notes                   | 110 of 128 `docs/releases/*.md` contain "Configured release validation completed before this review..."                                                                                                                 | Remove it from the release-notes generator and optionally strip it from history                                                    |
| 8.10 | Generated skill names predecessor repositories          | `docs/agent-skills/dbx-tools-reuse/SKILL.md:43` from `docs/scripts/generate-agent-skill.mjs`                                                                                                                            | Reword without naming them and regenerate                                                                                          |
| 8.11 | Oversized READMEs                                       | `appkit-mastra/README.md` (1,404 lines, 25 H2s); `shared/core` (451); `node/appkit` (461); `node/email` (482)                                                                                                           | Split into task guides and point reference material at generated API docs                                                          |
| 8.12 | Ownership language in user guides                       | `appkit-mastra/README.md:293-294,493`; `node/appkit/README.md:224,259`                                                                                                                                                  | Rewrite as user-facing behavior                                                                                                    |

`AGENTS.md` now contains a short capability ownership index with the corrected
consolidated-CLI and Lakebox controller paths. Lifecycle, transport, security,
and concurrency details remain with their implementation modules and tests.
The release section points to `projen/README.md`, which now also owns the full
documentation-site build, preview, and DNS procedures.

Completed and resolved work moved to the archive, the model-proxy wedge returned
to active bugs, and the remaining Projen runtime-parity work has a separate
active plan. Archive indexes now list every archived bug and enhancement with a
status and archive date. The docs landing page is a guide index, while the CLI
and model-gateway guides defer routine workflows and option reference to the
generated CLI README.

The four oversized package manuals moved to task guides under `docs/`.
Their package READMEs now provide a runnable quick start, selection guidance,
and links to the detailed guide and generated API reference. User-facing text
describes behavior without repository ownership policy.

The release-note prompt now rejects review-process boilerplate, and the existing
boilerplate lines were removed from release history. The generated reuse skill
refers only to predecessor repositories generically and was regenerated.

## Phase 9: Consistency (completed 2026-12-01)

- Setup-node pins drift in the release workflow: `.projenrc.ts:185-188` uses
  `@v7` with a literal `"24"`, and `projen/src/release.ts:28,101-104` uses
  `@v7.0.0` with `NODE_VERSION`. Export the constants and reference them.
- Manifest style: generator and model-gateway use `defineManifest`; Mastra,
  memory, lakebox, and web-search use inline literals. Pick one.
- Lazy-init guards (`requireOperations`, `requireConfig`, `requireManager`) in
  `appkit-generator`, `appkit-memory`, and `node/appkit/src/files-cache.ts`.
- Raw Tailwind palette classes (`zinc`, `blue`) in `ui/lakebox/src/react/lakebox-panel.tsx`
  and `ui/mastra/src/react/markdown.tsx`. Replace them with semantic tokens.
- `mkdtemp(join(tmpdir(), ...))` at 8 Projen sites. Check core for a scratch
  helper first.
- `scripts/run-demo.ts:4` imports `projen/tasks/dev-watch.ts` across a boundary.
- Root tasks with no documented use: `workspace:graph`, `graphiti:smoke:mastra`,
  `graphiti:sync:verify-tag`, `ui:bundle-sizes`. Confirm or drop them.
- Demo duplicates: the `SmartRouter.tsx:640` metric tile and duration/token
  formatting; the stale `/api/email/auth/status` comment in `demo/client/src/main.tsx:8-9`.

The release workflow now derives the Node version and exact `setup-node` action
reference from the Projen release owner. Plugins whose names and configuration
schemas fit AppKit 0.81's manifest validator use `defineManifest`. Manifests with
established hyphenated names or JSON Schema unions, `pattern`, `oneOf`, `anyOf`,
or exclusive bounds remain directly typed `PluginManifest` literals because the
installed validator rejects those valid existing shapes at module import. The
generator operations, memory configuration, and file-cache manager guards remain
because they enforce AppKit setup ordering; they do not duplicate initialization
or configuration policy.

Production Projen code now uses the core temporary-directory helper instead of
repeating `mkdtemp(join(tmpdir(), ...))`. The demo launches the generated
development watcher through its exported script name instead of importing the
repository task implementation across the package boundary. Existing diagnostic
tasks remain and are documented in `projen/README.md`.

Lakebox and Mastra UI colors now use semantic design tokens. The Smart Router
reuses the Mastra metric formatter, and the stale auth-route comment now describes
the public AuthGate behavior without naming an internal endpoint.

## Phase 10: Upstream ownership evaluations (completed 2026-12-01)

- Can `@databricks/lakebase` `generateDatabaseCredential` replace
  `lakebase/src/client.ts:106-147,414-426`? It is installed through AppKit
  without being declared, and `LakebaseClient` accepts non-SDK auth, so
  adopting it needs an SDK client path. Saves ~60 LOC.
- Do `@databricks/sdk-experimental` `KnownConfigLoader` and
  `DatabricksCliCredentials` cover `auth/src/_profile-config.ts` (569 LOC) and
  `_databricks-cli.ts`? The overlap may be intentional for non-SDK consumers.
- Can `@mastra/core` `VersionedSkillSource`/`CompositeVersionedSkillSource`
  replace caching in `appkit-mastra/src/remote-skills.ts` (1,107 LOC)? Up to
  ~300 LOC.
- Can appkit-ui `useChartUITokens` replace part of `ui/mastra/src/support/chart-theme.ts:31-141`?
- `formatBytes` (KiB) vs appkit-ui `formatFileSize` (KB): pick one label
  convention.
- `escapeXml` (`cli/service/src/_startup.ts:198`) vs `escapeHtml`: reuse it only if
  the output is identical.
- `.github/workflows` tracks only `release.yml`. Confirm where PR validation runs.

The installed `@databricks/lakebase` 0.6.0 credential helper requires an SDK
`WorkspaceClient`. `LakebaseClient` intentionally accepts dbx-tools auth and
shares that lifecycle with discovery and 401 refresh. Calling the upstream helper
would construct a second auth client while leaving the discovery request path in
place, so it would remove only response validation rather than the estimated 60
lines. The local credential request and cache remain.

The installed `@databricks/sdk-experimental` 0.17.0 config loader selects only an
explicit profile or `DEFAULT`; it does not implement dbx-tools settings-default,
sole-profile, profile listing, target classification, or secret-free summaries.
Its CLI credential provider has no interactive login entry point and does not
expose the force-refresh lifecycle used by `@dbx-tools/auth`. The auth owner
therefore remains separate for non-SDK consumers.

Mastra 1.71.0 `VersionedSkillSource` and `CompositeVersionedSkillSource` read
already-published `SkillVersionTree` manifests from Mastra blob storage. They do
not fetch Git, download URLs, invoke the skills CLI, populate Databricks Workspace
paths, or implement source refresh policy. Remote-skill provisioning remains in
AppKit Mastra and hands the resulting trees to Mastra's standard agent skill API.

AppKit UI 0.81.0 `useChartUITokens` reads four tokens from the document root.
Mastra charts also require tooltip foreground and border values, a pre-paint
unresolved state, and tokens inherited from a theme scoped around an embedded
chat subtree. Partial adoption would split one theme decision across two owners,
so the scoped chart hook remains. Lakebox machine metrics use IEC binary labels
(`KiB`, `MiB`, and `GiB`); AppKit UI's `formatFileSize` divides by 1024 but labels
the values `KB`, `MB`, and `GB`, so it is not used for those counters.

The CLI service plist renderer now reuses shared-core `escapeHtml`. Its numeric
apostrophe reference is valid XML and the other four escaped characters are
identical, so the local XML-specific copy was removed.

Live repository settings show no branch ruleset, no required checks on `main`,
and no pull-request workflow. Validation is local during development and release,
with the only tracked workflow running from release tags. This audit does not add
a new CI policy.

## Phase 11: Previously unaudited packages and regressions (completed 2026-12-01)

The filesystem boundaries remain. `@dbx-tools/path` already delegates traversal
and glob expansion to `glob`, Git-compatible rule semantics to `ignore`, watch
events to Chokidar, and matching to Minimatch. Its local code owns nested
`.gitignore` scoping and keeps scan/watch policy identical. `@dbx-tools/fs` is
the host adapter for the browser-safe `@dbx-tools/shared-fs` contract;
`shared-fs` owns portable namespace paths and cache decoration without taking on
host glob policy. `@dbx-tools/cache` directly composes Cacheable and Keyv, adding
ordered persistence, tracked write-behind, project-scoped disk paths,
stale-while-refresh, and cached-on-error behavior. Replacing those package
boundaries would discard repository policy rather than remove duplicate library
implementations. Their focused suites pass. One stale filesystem test import was
corrected to read `isHomeRelativePath` and `clearOsPathsCache` from their actual
owners.

The Mastra UI's `GenieChatClient` remains. AppKit UI 0.81's `useGenieChat` owns a
standalone `/api/genie/:alias` React lifecycle with URL-persisted conversation
state and AppKit-specific message items. The local client adapts direct Genie to
the shared Mastra `UIMessage` shell, plugin route contracts, thread and memory
model, AI SDK stream chunks, feedback, follow-up suggestions, export, and embed
hydration. Adopting the hook would create a second chat product surface rather
than replace the adapter.

The Mastra embed bug reproduced against the installed AppKit persistent cache:
its serializer still calls `Buffer.from(JSON.stringify(value))`, so a cached
`undefined` fails. Statement lookup now caches a serializable `null` sentinel
and translates it to the route's not-found contract after execution. Regression
tests cover clean statement `404`, same-user OBO hydration, local UI handling of
embed `404`, chart ownership isolation, and both `auto` identity branches. The
resolved investigation moved to `backlog/archive/docs/history/documents/bugs`.

`appkit-mastra/src/chart.ts` has no remaining uncommitted state, TODO,
suppression, or newly duplicated owner. Its planner, cache lifecycle, and custom
renderer tests pass; Phase 5's earlier ownership review remains the disposition
for its size.

Runtime import checks also caught a Phase 9 regression: applying
`defineManifest` to every plugin made modules fail during import because AppKit
0.81 cannot validate several schemas already accepted by `PluginManifest` and
rejects the established `files-cache` and `web-search` keys. Compatible
manifests still use the upstream validator; incompatible ones reverted to the
direct typed form, preserving their public keys and full schemas.

## Completion evidence

Every finding has a fixed, removed, retained, or explicitly evaluated
disposition in Phases 1 through 11. Focused tests passed for each changed owner;
the final phase included 84 path, filesystem, and cache tests plus Mastra chart,
identity, embed-route, and client regressions. Relevant package compiles passed.

The final synthesis was idempotent across two `bunx projen` runs. Documentation
links, workspace versions, generated Python Node bindings, and `git diff --check`
passed. `bun run slop:review` returned a hard-gate pass.
