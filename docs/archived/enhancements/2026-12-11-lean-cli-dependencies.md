---
status: done
created: 2026-12-11
specs: [packages/js/cli/dbx-tools/README.md, docs/agent-skills/dbx-tools-reuse/SKILL.md, docs/agent-skills/appkit-local-dev/SKILL.md]
closed: 2026-12-11
---

# Lean CLI dependencies

## Outcome

The default CLI now keeps feature command stacks behind optional peers, while
`@dbx-tools/cli-full` installs the complete command set. Service authentication
is owned by `@dbx-tools/cli-service/databricks`, expensive AppKit and Mastra
runtimes load only when used, and the development supervisor exits on fixed-port
conflicts instead of moving to another port.

## Scope

Most of `@dbx-tools/cli`'s weight comes from hard `dependencies` that serve one
subcommand each. Command code already loads lazily (`addForwardedCommand` in
`packages/js/cli/dbx-tools/src/cli.ts`), but installs don't: every consumer
installs the AI, email and AppKit stacks. Generated barrels also make some
packages slow to import. This plan makes the default install lean while keeping
it easy for consuming projects.

Related: [issue #82](https://github.com/reggie-db/dbx-tools/issues/82)
(mandatory FastEmbed/ONNX stack). Item 4 resolves it.

Findings come from a read-only audit on 2026-12-11, run from a consuming
project's session (a client launcher that imports only
`databricksServiceAuthCommand`). Line numbers are from `main` @ `1531a3d4f` and
will drift. Re-locate each one before editing.

## Step 0: re-evaluate instructions before implementing

Do this before any code change. The audit was run from another repository's
session, which did not load this repository's `CLAUDE.md` or full agent
instructions. Read `AGENTS.md`, `projen/README.md`, and
`projenrc/package-spec.ts`, then confirm each item below still applies and fits
the current projen components.

## Measurements

Sizes and module counts were measured on a 0.11.53 install, using a hoisted Bun linker on darwin-arm64. Declarations were checked against `main` @ `1531a3d4f` (0.11.59).

| Item | Packages | Size |
|---|---|---|
| Full `@dbx-tools/cli` closure | 1,381 | ~2.2 GB |
| A consumer that uses only `databricksServiceAuthCommand`: packages reachable only through the CLI | 1,139 | ~1.96 GB |
| What `service-auth.ts` actually needs | 143 | ~237 MB, of which 169 MB is the `bun` binary |
| Added only by `appkit-generator` (used only by `dbx brand`) | 259 | 710 MB, including `onnxruntime-node` at 287 MB |

Import cost, measured with a Node `module.registerHooks` load counter:

| Import | Modules loaded | Time | Notes |
|---|---|---|---|
| `@dbx-tools/appkit-mastra` | 6,195 | 6.1 s | loads `onnxruntime-node` |
| `@dbx-tools/appkit` | 4,254 | 1.2 s | loads `@databricks/appkit` |
| `@dbx-tools/auth` | 444 | 0.19 s | loads `better-auth` |
| `@dbx-tools/cli` (root) | 705 | 0.44 s | |

## Tracked work

All dependency changes go through the `projenrc/packages/*.ts` specs, using the existing `optionalWorkspacePeers` and `optionalCatalogPeers` support in `projenrc/package-spec.ts`. They do not go into hand-edited manifests. Barrels stay generated; heavy modules move behind lazy imports or subpath exports.

### 1. Remove declared dependencies that are never imported
- [x] `databricks`: drop `cli-service` from `workspaceDeps` (`projenrc/packages/node.ts`). Nothing in `node/databricks` imports it, but it adds the `bun` npm binary (169 MB) and `systray2` to every consumer of `databricks`, `appkit`, `appkit-mastra` and service-auth.
- [x] `model`: drop `pynect` and `@chanx-js/client`. Neither is imported. `pynect` brings `@chanx-js/codegen` and `ts-morph` in as runtime dependencies.
- [x] `cli`: `email` is never imported by the CLI. Only `tunnel/send-code.ts` uses it, and only lazily, as an optional peer. Make it an optional peer of the CLI.

### 2. Make feature-command dependencies optional peers
Keep `projen`, `dev`, `auth`, `appkit env`, `auth-proxy` and `lakebase-proxy` as hard dependencies. Move these to optional peers:

| Command | Dependencies |
|---|---|
| `brand` | `appkit-generator`, `appkit-web-search`, `shared-generator` |
| `genie` | `appkit-model-gateway`, `concurrently`, `smol-toml` |
| `model-gateway` | `@databricks/appkit`, `appkit-model-gateway` |
| `graphiti` | `appkit-memory`, `shared-graphiti` |
| `tunnel` | `tunnel`, `auth-gate`, `better-call`, `email` |

- [x] In `addForwardedCommand`, catch `ERR_MODULE_NOT_FOUND` for a declared optional peer. Print an actionable message with the exact install command, such as `bun add @dbx-tools/appkit-generator@<cli version>`, following the existing `tunnel/send-code.ts` pattern. `--help` for an uninstalled command should still describe it and say what to install.
- [x] Keep the existing commands working through one opt-in that includes everything. Pick one of:
  - a meta package, for example `@dbx-tools/cli-full`, that depends on the CLI and all feature peers;
  - a `dbx install <command>` / `dbx install --all` helper that adds the matching peers at the CLI's exact version.

  Document the choice in the CLI README and the `dbx-tools-reuse` skill.
- [x] `bunx @dbx-tools/cli <cmd>` / one-off usage must keep working for every command. Either the CLI installs the missing peers on demand, or the documented one-off form uses the full package.

### 3. Move service-auth to a package that fits it
`databricksServiceAuthCommand` and the related `src/service-auth.ts` exports serve service-installing consumers (for example, client launchers). They should not require the whole CLI.
- [x] Move service-auth to a `cli-service` subpath, for example `@dbx-tools/cli-service/databricks`, with `auth` and `databricks` as optional peers, or to a small dedicated package. Item 1 must land first so that `cli-service` and `databricks` don't depend on each other.
- [x] Keep re-exporting it from `@dbx-tools/cli`, without a deprecation notice, so existing imports keep compiling.

### 4. Lazy-load expensive modules that barrels import eagerly
- [x] `appkit-mastra`: `src/memory.ts:44` statically imports `@mastra/fastembed`, but it is only used when vector memory is on (line 273). Change it to a dynamic import, and make `@mastra/fastembed` an optional peer (resolves [#82](https://github.com/reggie-db/dbx-tools/issues/82)). Apply the same treatment to the `mlflow` module (`@mlflow/core`, which pulls in `@kubernetes/client-node`, 46 MB), to the `server` module (`@mastra/express`), and to `@pydantic/monty`, which is already loaded dynamically but is still a hard dependency.
- [x] `shared-auth`: the root barrel re-exports `src/browser.ts`, which pulls in the better-auth client and passkey code. Server-side `auth` only uses enums and constants from it. Add a `./browser` subpath and move `better-auth`, `@better-auth/passkey` and `@simplewebauthn/browser` to it, as dependencies of that subpath or as optional peers. Update the browser consumers.
- [x] `appkit`: `@databricks/appkit` is declared as an optional peer but is imported statically (`src/identity.ts:55`, `src/lakebase-credentials.ts:1`, `src/plugin-registry.ts:23`). Either load it lazily or declare it honestly. Also make the dependency consistent across the `appkit-*`, `model` and `email` packages, about seven of which list it as a hard dependency today.
- [x] `cli` root: stop loading `bootstrap` and `@clack/prompts` for consumers that only import service-auth. This happens naturally once item 3 lands.
- [x] If the barrel generator needs a mechanism for this, add one, for example a per-module opt-out or a subpath-only flag in the projen barrels component, instead of hand-editing generated `index.ts` files.

### 5. Hygiene
- [x] `cli-service` resolves `bun/bin/bun.exe` from the `bun` npm package (`src/service.ts:653`). Prefer `process.execPath` when already running under Bun, then `bun` on `PATH`. Keep the npm `bun` package as an optional fallback instead of a hard 169 MB dependency.
- [x] Declare dependencies the CLI imports without declaring them: `@dbx-tools/shared-model` (`src/genie-code`) and the `express` types (`src/model-gateway/server.ts`).
- [x] Align the OpenTelemetry catalog versions. At least ten copies of `@opentelemetry/semantic-conventions` (9.4 MB each) are installed because the versions in `@databricks/appkit`, `better-auth` and `@dbx-tools/appkit` don't match.

## Constraints

- **Repeatable projen workflow.** Every change comes from the projen specs and components; generated files stay generated; `projen sync` keeps passing.
- **No harder for consumers.** Existing `@dbx-tools/cli` imports keep compiling. Every subcommand either works or prints the exact install command. A single opt-in still gets the current full CLI.
- **Versions stay matched.** Optional peers use the same lockstep version ranges as today's workspace dependencies, so a CLI never resolves a mismatched feature package.

## Acceptance criteria

- [x] A default `bun add @dbx-tools/cli` installs no Mastra, ONNX, `sharp`, React Email, `@databricks/appkit` or vite packages, and comes in well under 300 MB. That figure is an estimate; measure and report the result.
- [x] Every `dbx` subcommand runs after the documented opt-in, and fails before it with a single actionable install message.
- [x] Importing `@dbx-tools/appkit-mastra` does not load `onnxruntime-node`, and importing `@dbx-tools/auth` does not load `better-auth`. Add a test that asserts which modules load, for example with `module.registerHooks`.
- [x] Service-auth can be imported without installing `@dbx-tools/cli`, and the existing CLI import keeps working.
- [x] A test asserts that each declared runtime dependency is imported somewhere, and that each import is declared, so dead dependencies don't return.
- [x] The CLI README and the `dbx-tools-reuse` skill document the slim default and the opt-in.

## Validation

- A clean default CLI consumer installed 201 packages and occupied 150,032,384
  bytes (`143M` from `du -sh`). It contained no Mastra, ONNX,
  `onnxruntime-node`, `sharp`, React Email, `@databricks/appkit`, Vite, or
  `@vitejs/*` packages.
- Each optional command (`brand`, `tunnel`, `model-gateway`, `genie`, and
  `graphiti`) exited with one instruction to install
  `@dbx-tools/cli-full@0.11.59` when its feature dependencies were absent.
- A clean full-CLI consumer installed 832 packages and occupied `863M`.
  `dev`, `appkit`, `auth`, `brand`, `tunnel`, `lakebase-proxy`, `auth-proxy`,
  `model-gateway`, `genie`, and `graphiti` help commands all succeeded.
- A clean service-auth consumer imported
  `@dbx-tools/cli-service/databricks` without installing `@dbx-tools/cli`; the
  compatibility export from `@dbx-tools/cli` also imported successfully.
- Focused package tests passed for the CLI dependency policy, service-auth,
  AppKit auto-configuration and Lakebase resolution, lazy Mastra/MLflow/module
  loading, shared-auth browser isolation, and fixed development ports.
- `bun install`, `bun install --frozen-lockfile`,
  `bun run bun-lockfile -- --check`, `bun run docs:cli`,
  `bun run docs:link-check`, `bun run version:check`,
  `bun run format:check`, and `bun run compile` passed.
- The corporate registry could not resolve `negotiator@~0.6.5` while measuring
  the full consumer. The measurement used the root lockfile's already-supported
  `accepts@1.3.8` and `negotiator@0.6.3` as temporary consumer-only overrides;
  no override was added to repository source.
