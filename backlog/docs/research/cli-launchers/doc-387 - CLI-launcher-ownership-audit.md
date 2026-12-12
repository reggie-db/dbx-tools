---
id: doc-387
title: CLI launcher ownership audit
type: other
created_date: '2026-12-12T03:14:57Z'
updated_date: '2026-12-12T03:16:44Z'
tags:
  - cli
  - refactor
  - ownership
---
# CLI launcher ownership audit

Audit date: 2026-12-11. Source: `main` @ `2fec95659` plus the uncommitted `dbx code` work in the working tree. Line counts will drift; re-locate each item before editing.

## Question

`@dbx-tools/cli` (`packages/js/cli/dbx-tools`) was meant to be a thin launcher. Each feature command should load its sibling package lazily, take its options from that package's Zod schema through `@dbx-tools/cli-args` converters (`addArgs`, `parseArgs`, `serializeArgs`), and keep only a small amount of setup in the CLI. The CLI has grown heavy. This audit records where it is heavy, what the owning packages already provide, and what to move.

## How it got this way

Commit `e1d2ddf2d` ("consolidate packages and test tiers") deleted the separate `packages/js/cli/{appkit-env,auth,graphiti,lakebase-proxy,model-gateway,tunnel}` packages and folded them into `@dbx-tools/cli`. Those packages mixed Commander wiring with the feature runtime, so the consolidation moved the runtime into the CLI too. The fix is not to recreate per-feature CLI packages. The runtime belongs in the capability owner and only the command wiring stays in the CLI.

## Target rule

- The owning package defines the Zod options schema, resolution, and a `run*(options)` entry that does the work. Persisted or wire-facing shapes stay Zod.
- The CLI owns Commander wiring only: command and subcommand names, `addArgs` / `parseArgs` binding, the lazy `import()`, the service definition call, and the process boundary (`runCliMain`, exit code, stdout/stderr writes).
- The projen workspace bootstrap (`bootstrap.ts`, `bun.ts`, `root.ts`, `cli.ts`'s `prepareAndRunProjen`) stays in the CLI. It must run before any workspace package is installed, so it cannot move to an owner that needs installing first.
- AGENTS.md already says reusable runtime capabilities belong to their packages and "their CLI commands live under `packages/js/cli/dbx-tools/src/`". This audit applies that split.

## Measurements

Size of each launcher directory under `packages/js/cli/dbx-tools/src`, with whether the schema is owned upstream.

| Launcher | Lines | Options schema owner today | Runtime owner today |
| --- | --- | --- | --- |
| tunnel | 1341 | CLI (`options.ts`, derived from `@dbx-tools/tunnel` schemas) | CLI (proxy, store, routes, gate app, run loop) |
| genie | 773 | CLI (`options.ts`) | CLI (installer, config writer, supervisor, runner) |
| lakebase-proxy | 709 | CLI (`options.ts`, built on shared-core `PostgresConfigOptionsSchema`) | CLI (`LakebaseProxy`, wire protocol, cancellation) |
| brand | 702 | CLI (`options.ts`, re-declares generator bounds) | CLI (orchestration, package writer, HTML showcase) |
| model-gateway | 380 | `@dbx-tools/shared-model-gateway` (good) | CLI (`server.ts`) |
| code | 295 | CLI (`options.ts`, derived from shared-core) | CLI (inline config merge, `bun x` launch) |
| auth | 242 | CLI (`options.ts`, derived from `@dbx-tools/auth`) | `@dbx-tools/auth` (good), plus output shaping in CLI |
| auth-proxy | 218 | `@dbx-tools/auth-fetch` (good) | `@dbx-tools/auth-fetch/server` (good), plus config merge and route printing in CLI |
| appkit | 194 | CLI (`env-export.ts`) | `@dbx-tools/appkit` `autoConfigure` (good), plus env diff/format in CLI |
| graphiti | 99 | `@dbx-tools/shared-graphiti` (good) | `@dbx-tools/appkit-memory/graphiti` (good) |
| dev | 7 | `@dbx-tools/dev` | `@dbx-tools/dev` (the CLI re-exports `buildProgram`) |

The eleven launcher directories hold about 4,960 of the package's 6,239 source lines (including barrels and bins). The package has 31 test files totalling about 4,600 lines; most of them test the runtime internals listed above and should follow the code.

Reference launchers that already follow the rule:

- `graphiti`: schema in `@dbx-tools/shared-graphiti`, runtime in `@dbx-tools/appkit-memory/graphiti`, CLI is 99 lines.
- `auth-proxy` and `model-gateway` schemas: `AuthProxyCliOptionsSchema` is in `@dbx-tools/auth-fetch`, `ModelGatewayCliOptionsSchema` in `@dbx-tools/shared-model-gateway`.
- `dev`: the CLI file is a one-line re-export.

## Findings

### F1. Whole runtimes live in the CLI

1. **tunnel.** `store.ts` (route store over `node:sqlite` or PostgreSQL), `proxy.ts` (gated reverse proxy on `http-proxy-3`), `routes.ts` (`RouteCoordinator`, `serveRoutes`), `app.ts` (standalone gate boot), and the 100-line `run()` loop in `cli.ts` (upstream spawn, port allocation, portr/frp client supervision, cleanup). `cli.ts` `status` also hand-redacts tokens inline. `@dbx-tools/tunnel` already owns `gate.gateRequest`, `portr`, `frp`, `supervisor`, `signing-key`, and `path-proxy.ts` (a second `http-proxy-3` loopback proxy). `packages/js/node/tunnel/src/gate.ts` already refers to "`@dbx-tools/cli/tunnel`'s reverse proxy" as a sibling of its own middleware, so the split is documented but backwards. Check whether `path-proxy.ts` and the CLI proxy can share a base.
2. **lakebase-proxy.** `LakebaseProxy` (272 lines), PostgreSQL startup/cancel packet parsing (`protocol.ts`, 170), `CancellationRegistry` (116). This is a PostgreSQL wire proxy with no CLI concern in it. It uses `pg` internals, which the CLI declares only for this. `@dbx-tools/lakebase` (credentials, addresses) and `@dbx-tools/postgres` (connection, `pg`) already exist. It began as its own package, `packages/js/cli/lakebase-proxy` (`09472fb76`, "add pure node proxy"), and was folded into the CLI by `e1d2ddf2d`.
3. **genie.** `install.ts` (pinned release asset table with SHA-256 per platform), `config.ts` (profile-scoped TOML home and overlay writer), `contracts.ts` (config.toml wire schemas), `runner.ts` (readiness gate and child), `runtime.ts` (auth, port, model resolution, `concurrently` supervision of gateway plus runner). The runner protocol (`GENIE_RUNNER_OPTIONS` JSON in the environment, read by a separate `dbx-genie` bin) is internal to this feature but is split between a bin and a CLI module. No package owns Genie Code. `packages/js/node/genie` is the Genie spaces chat driver, a different capability. `packages/js/shared/genie-code` is an empty leftover directory (only `dist` and `lib`).
4. **brand.** `run.ts` wires `@dbx-tools/appkit-web-search` runtime functions into the `@dbx-tools/appkit-generator` client interface. `export.ts` writes the package and `brand.yaml`; `showcase.ts` is a 350-line HTML renderer. The same generator is also used in-process by the AppKit generator plugin, so the wiring and package writer are not CLI-specific. `yaml` is declared in the CLI only for `export.ts`.
5. **model-gateway.** `server.ts` (208 lines) composes a standalone AppKit server: it registers health, events, models, and four inference routes by hand, mirroring `ModelGatewayPlugin.injectRoutes` in `@dbx-tools/appkit-model-gateway`. It copies `ResolvedModelGatewayOptions` into `new ModelGateway({...})` one field at a time, owns the bearer middleware, the profile-client construction, and `selectSmartRouterModel`. Adding a route or a gateway option now needs two edits in two packages. `@databricks/appkit` is a CLI dependency only for this.
6. **code.** `config.ts` (inline `OPENCODE_CONFIG_CONTENT` merge using `jsonc-parser`) and `runtime.ts` (`bun x` launch, registry check, plugin reference resolution) are launcher logic that must agree with the plugin in `@dbx-tools/code`. `OPENCODE_VERSION = "2.4.5"` is defined twice: `packages/js/cli/dbx-tools/src/code/version.ts` and `packages/js/node/code/src/version.ts`. `CodeCliOptionsSchema` re-derives `profile` and `configFile` from shared-core `DatabricksOptionsSchema` while `@dbx-tools/code` owns `CodeConfigSchema` with the same fields. TASK-89.2 is actively building this and has uncommitted changes here.
7. **auth-proxy.** The CLI still owns `authProxyOptions` (config file read, JSON validation, layering explicit flags and environment over file values), `runAuthProxy` (route printing and signal wait), and `describeRoute`/`staticUpstreams`. The options schema and server are already upstream.
8. **appkit env.** `env-export.ts` (env snapshot, diff, shell/windows/json formatting, `EnvCommandOptionsSchema`) sits in the CLI while `autoConfigure` is in `@dbx-tools/appkit`.
9. **auth.** `AuthCliOptionsSchema` and `databricksAuthOptions()` re-map a flat CLI option set to `DatabricksAuthOptions` (lock timeouts into a nested `auth` object, list-parsing of scopes). `clientInfo()` and `tokenJson()` shape `AuthClient` output. `AuthContext.close` is a no-op wrapper around every command.

### F2. Duplicated or drift-prone policy inside the CLI

- **Two sources of truth for the OpenCode pin** (see F1.6).
- **Brand bounds are re-declared.** `BrandExportOptionsSchema` hard-codes `maxSources` 1..8 default 4 and `sourceMaxLength` 1,000..20,000 default 8,000. `@dbx-tools/appkit-generator` owns `maxSources` and `sourceMaxLength` with `MAX_SOURCES`, `DEFAULT_MAX_SOURCES`, `MAX_SOURCE_MAX_LENGTH`, and `DEFAULT_SOURCE_MAX_LENGTH` in `config.ts`. These can drift.
- **CLI-only key filtering is duplicated.** `auth-proxy/cli.ts` (`CLI_ONLY`) and `model-gateway/cli.ts` (`CLI_ONLY_KEYS`, `serverOptions`) both compute "CLI schema keys not in the runtime schema" and filter at runtime. Both also depend on `resolveBearerToken` and `bearerTokenFile` handling.
- **Explicit-versus-default layering is hand-rolled.** `explicitArgs(parseArgs(...), ["cli", "env"])` is called in `auth-proxy/cli.ts` twice (config-file layering and service install) and from `cli-service`'s reinstall command. `model-gateway` instead persists its full parsed options. The "values the user actually supplied" concept belongs in `cli-args`, with one policy for what a service persists.
- **Shutdown wait is duplicated.** `runAuthProxy` and `lakebase-proxy`'s `waitForShutdown` each hand-roll a promise on `SIGINT`/`SIGTERM`. `@dbx-tools/core` already has `onParentTerminationSignal` (used by `tunnel/cli.ts`).
- **Service definitions repeat boilerplate.** Four `*ServiceDefinition` functions each call `defineService(import.meta.url, {...})` with `databricksServiceAuth(serviceOptions, profile)`, a `binName`, `serializeArgs`, and optionally an icon or menu URL. Graphiti additionally holds its own `~/.dbx-tools/...` service directory and home defaults and the Python package extras, which are runtime policy of `@dbx-tools/appkit-memory/graphiti`. Auth-proxy and model-gateway use `buildServiceCommand` with a custom `configure`; lakebase-proxy and graphiti use `buildConfiguredServiceCommand`. They should use one pattern.
- **`listenClientUrl` is stranded.** `_listen-url.ts` says it "belongs beside `formatListenAddress` in `@dbx-tools/shared-core`; kept here until that owner adopts it." It is used by auth-proxy, model-gateway, and genie.
- **Forwarded command list is maintained twice.** `buildProgram` registers 11 lazy commands with `addForwardedCommand`; `buildDocumentationProgram` repeats the same list as dynamic imports with different name mappings (`genie` maps to `genie-code`). Adding a command needs two edits, and the lists have different orders today.
- **Bin entry boilerplate repeats.** Five bins (`dbx-auth-proxy`, `dbx-genie`, `dbx-graphiti`, `dbx-lakebase-proxy`, `dbx-model-gateway`) each do `runCliMain(() => buildProgram(name).parseAsync(process.argv))`.
- **Dead exports.** `runCli` is exported from `auth/cli.ts`, `code/cli.ts`, `genie-code/cli.ts`, and `appkit/cli.ts` and from their generated barrels, with no caller anywhere in the repository. `workspaceRoot` in `root.ts` is exported and has no caller in the CLI.
- **Per-command public API surface.** Each `index.<command>.ts` barrel publishes runtime internals (`startProxy`, `TunnelStore`, `LakebaseProxy` internals, `writeGenieCodeConfig`, and so on) as public API of `@dbx-tools/cli/<command>`. The only in-repo consumer reference found is a comment in `node/tunnel/src/gate.ts`. Moving the code removes those subpaths; per the lockstep policy, no aliases remain.

### F3. Dependency fallout

CLI `dependencies` that exist only for code listed above, and where each would go:

| Dependency | Used only by | Destination |
| --- | --- | --- |
| `http-proxy-3` | `tunnel/proxy.ts` | already a dependency of `@dbx-tools/tunnel` |
| `pg` | `lakebase-proxy/proxy.ts` | already a dependency of `@dbx-tools/postgres` |
| `concurrently`, `smol-toml`, `get-port` (partly) | `genie-code/*`, `tunnel/*` | the new Genie Code owner and `@dbx-tools/tunnel` |
| `jsonc-parser` | `code/config.ts` | the `@dbx-tools/code` launcher entry |
| `yaml` | `brand/export.ts` | `@dbx-tools/appkit-generator` |
| `@databricks/appkit` | `model-gateway/server.ts` | `@dbx-tools/appkit-model-gateway` |
| `@dbx-tools/appkit-model-gateway` | `model-gateway/server.ts`, `genie-code/runtime.ts` | itself, and the Genie Code owner |
| `better-call`, `@dbx-tools/email`, `@dbx-tools/shared-email` | nothing in the CLI | remove; the lean-CLI plan lists `better-call` and `email` under tunnel peers |

`jose` appears only as a CLI devDependency; confirm it is still used by tests.

### Not a finding

- `bootstrap.ts`, `bun.ts`, `root.ts`, and `prepareAndRunProjen` are the limited setup that has to stay in the CLI.
- `_cli-main.ts` (`runCliMain`, concise Zod errors, debug stacks) is the shared process boundary. Keep.
- `service-auth.ts` is moving to `@dbx-tools/cli-service/databricks` on the `feature/lean-cli-dependencies` branch. Do not re-plan it here.
- `auth` is already small in behavior; the finding is only the option re-mapping and output shaping.

## Proposals

Target owners are proposals. Confirm each against the owning package's current exports before moving code; if the owner already has the capability, delete the CLI copy instead of moving it.

| Launcher | Move to | CLI keeps |
| --- | --- | --- |
| tunnel | `@dbx-tools/tunnel` (new folder entrypoint, for example `./standalone`): options schema, store, proxy, route coordinator, gate boot, and a `runTunnel(options, command)` / `serveRoutes` / `tunnelStatus` surface | subcommand wiring and `addArgs`/`parseArgs` |
| lakebase-proxy | `@dbx-tools/lakebase` (proxy, options schema) with the PostgreSQL startup/cancel packet helpers in `@dbx-tools/postgres` if reuse beyond the proxy is plausible | command wiring, `url` subcommand, service definition |
| genie | a new lazy Genie Code package (name to be decided; model it on `@dbx-tools/code`): installer, TOML home writer, wire contracts, runner, supervisor, options schema, `runGenieCode` | command wiring; the `dbx-genie` bin calls one package function |
| code | `@dbx-tools/code` launcher entry (separate lightweight entrypoint that does not load `@opencode/*`): options schema derived from `CodeConfigSchema`, `codeEnvironment`, `runCode`, and the single `OPENCODE_VERSION` | command wiring |
| brand | `@dbx-tools/appkit-generator` (or its own entrypoint): options schema derived from `GeneratorConfigSchema` (`src/config.ts`), web-search wiring, package writer, showcase renderer, `exportBrandFromPrompt` | command wiring and progress/result printing |
| model-gateway | `@dbx-tools/appkit-model-gateway` (standalone entrypoint): `startModelGateway`, bearer middleware, profile clients, `selectSmartRouterModel`, built from the same route table as the plugin | command wiring, `token` subcommand, selection input reading, service definition |
| auth-proxy | `@dbx-tools/auth-fetch/server`: config-file layering, `runAuthProxy`, route description | command wiring, service definition |
| auth | `@dbx-tools/auth`: an option schema and conversion for the flat CLI shape, `clientInfo`/token JSON shaping | command wiring |
| appkit env | `@dbx-tools/appkit`: env snapshot, diff, and format helpers with `EnvCommandOptionsSchema` | command wiring |
| graphiti | `@dbx-tools/appkit-memory/graphiti`: service home, data directory, and Python package extras defaults | command wiring and `defineService` call |

Shared primitives to add or reuse (search before creating each; the owners are suggestions):

1. `cli-args`: a way to read the values the user supplied (flags and exact environment names) separately from defaults, so config-file layering stops hand-calling `explicitArgs`; and a helper that derives the runtime option subset from a CLI schema instead of filtering keys at runtime.
2. `shared-core`: adopt `listenClientUrl` beside `formatListenAddress`.
3. `core`: reuse `onParentTerminationSignal` for the foreground wait; add a small `waitForTermination()` only if the existing function cannot express it.
4. `cli-service`: one service-command pattern, and a helper that composes `defineService` with `databricksServiceAuth` so definitions state only id, name, bin, arguments, and menu.
5. CLI: one command registry (name, description, loader) that drives both `buildProgram` and `buildDocumentationProgram`; one bin helper that wraps `runCliMain` + `buildProgram`; remove dead `runCli` exports.

## Ordering and coordination

- **TASK-89.2 (dbx code, In Progress).** The `code/` directory and `node/code` package are uncommitted and owned by that task. Do the `code` move after it lands or inside it. AC #4 of that task already requires "CLI options use current owning schemas and cli-args."
- **TASK-4 (brand, Ready).** AC #6 touches the CLI brand export. Move the brand code before or with that work so it is not edited in two places.
- **`feature/lean-cli-dependencies`** (branch `396125e1a`, plan in `docs/enhancements/2026-12-11-lean-cli-dependencies.md` on that branch, not yet in Backlog). It rewrites `src/cli.ts` (`loadOptionalFeatureCommand`, optional peers), moves `service-auth.ts` into `cli-service`, adds `packages/js/cli/cli-full`, and edits `package.json`. The command-registry change in this audit touches the same lines. Land that branch first, or build the registry on top of it. Its optional-peer lists (genie: `concurrently`, `smol-toml`; tunnel: `better-call`, `email`) should be recomputed after the moves here, which shrink them.
- **TASK-85 and TASK-87** (core-first duplication, schema-driven option resolution) cover shared-core and configUtils work that these moves rely on. Reuse `configUtils.resolveOpts` and schema `meta({ env })`; do not add per-field fallback chains while moving schemas.
- Tests move with their code. The CLI test files that cover runtime internals (tunnel-proxy, tunnel-store, tunnel-options, lakebase-proxy-protocol, genie-code-runtime, model-gateway-server, brand, code-runtime, and similar) should move to the owner's test directory and keep their assertions.
- Generated barrels, export maps, and docs (`bun run docs:cli`, `docs:link-check`) are derived artifacts; regenerate through projen after each move and run `bun run version:check`.

## Open decisions

1. Name and location of the Genie Code package (new `@dbx-tools/genie-code` versus a folder entrypoint in an existing package).
2. Whether `@dbx-tools/dev` should keep owning its Commander program. It is the only launcher where the package, not the CLI, depends on Commander and `cli-args`. Either document it as the one exception or move its program into the CLI and keep only options and runtime in the package.
3. Whether `bun x`-style lazy launch (code) and managed binary install (genie) should share one acquisition abstraction. TASK-89.2 deliberately replaced the custom installer with Bun's native cache; genie still has its own pinned-asset installer built on `@dbx-tools/core` `ensure`.
4. Whether `@dbx-tools/tunnel`'s `path-proxy.ts` and the CLI gated proxy should share one proxy base.

## Validation for any move

- Focused tests of the destination package, then the CLI's remaining tests, then `bun run test` and `bun run build`.
- `bun run docs:cli` produces unchanged command help except where a description intentionally changes.
- A test asserts that every runtime dependency declared by `@dbx-tools/cli` is imported by it and that the heavy runtime packages listed in F3 are no longer declared.
- `bunx @dbx-tools/cli <command> --help` still works for every command.
