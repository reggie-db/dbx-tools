# @dbx-tools/projen

Use this Projen engine from `.projenrc.ts` to discover packages and generate
manifests, tsconfigs, barrels, schemas, and release tasks for Bun-first
dbx-tools workspaces.

## Define a workspace root

```ts
import { projectJs } from "@dbx-tools/projen";

const rootProject = new projectJs.DBXToolsNodeProject({
  name: "my-apps",
  scope: "my-apps",
  packageRoots: ["packages", "examples"],
});

rootProject.synth();
```

The project discovers every `src`-bearing folder under the configured roots and
applies defaults for shared libraries, Node packages, CLIs, servers, and React
packages. It can also generate Zod schemas from declarations and coordinate
generated-file cleanup and development tasks.

Every `src`-bearing folder under the configured roots becomes a
`DBXToolsTypeScriptProject`. `packages/js` is selected automatically when it
exists; otherwise discovery uses `packages`. Folder path drives package name and
runtime tags.
Use `packageDefaults` for native options shared by every discovered package,
such as `{ publishable: false }`; reserve `resolvePackageOptions` for genuine
per-package differences. Use `rootTsconfig` only for repository-wide compiler
differences; root tests, `scripts/**/*.ts`, Bun/Node types, and React JSX are
already included. Root sources that import package source type-check that source
under the root's stricter flags, such as `noImplicitOverride`.

Use `DBXToolsTypeScriptProject` itself as the root when one package needs the
same Bun workspace, repository, task, and release defaults without a separate
non-compiling root. It preserves Projen's native compiling `tsconfig.json`
instead of creating a second owner. An explicit `outdir` is the workspace root
for naming, Git metadata, package discovery, codegen, and barrels even when the
calling process has a different current directory.

The unified dbx-tools release surface is enabled by default. `bump` increments
the local `VERSION` and synchronizes generated version surfaces. `release`
commits that bump on the configured release branch, pushes it, and pushes an
annotated version tag. The generated GitHub workflow runs only for matching tag
pushes and publishes directly from that immutable commit. Set
`releaseMode: "disabled"` to omit the workflow and bump/version/release tasks.
The inherited Projen `release` and `releaseTrigger` options are intentionally
not part of this engine's public options because they create a competing release
workflow.

Repository policy stays in the consuming `.projenrc.ts`:

- `releaseDocs` supplies repository-defined preparation and build steps plus
  the Pages artifact path. The engine adds release checkout, artifact upload,
  and deployment without naming a docs script or output tree.
- `releasePythonRoot` passes the configured Python package root to local release
  preparation. Omit it when the workspace has no standard Python packages.
- `releaseValidationTasks` names repository tasks that must pass in tag CI
  before release artifacts are built and published.
- `releaseSetupSteps` installs any extra validation/build prerequisites in the
  shared release job before the validation tasks run.
- `releaseSynthesisCommands` runs repository-specific synth owners before the
  root synthesis and clean-diff release check.
- `extraWorkspaceMembers` declares self-synthesizing tooling packages outside
  `packageRoots`. Their version, generated entrypoint, formatting, linting, and
  workspace membership are derived from that declaration.

Dependency installation runs once from this root. The default-on
`ROOT_INSTALL_ONLY_MIXIN` clears child `install` / `install:ci` task steps during
root pre-synthesis, including packages attached after root construction. Set
`rootInstallOnly: false` only when a repository intentionally wants projen's
per-project installation behavior.

The engine treats generated barrels, tests, declaration files, and folders
without exported source modules as implementation details. They do not create
new package membership.

### Share dependencies across agent worktrees

The engine generates the root `bunfig.toml` as a native Projen `TomlFile`.
Consumer workspaces keep the hoisted linker by default. To opt a workspace into
Bun's [global virtual store](https://bun.com/docs/pm/global-store), configure
the generated file before synthesis:

```ts
const bunfig = rootProject.tryFindObjectFile("bunfig.toml")!;
bunfig.addOverride("install.linker", "isolated");
bunfig.addOverride("install.globalStore", true);
```

This repository uses that configuration with its pinned Bun version. Run
`bun run bun install --frozen-lockfile` from each worktree after checkout.
Eligible dependency graphs reuse directories in Bun's global store; packages
that depend on workspace packages remain local. Each worktree still owns its
workspace links and `node_modules`; do not symlink an entire installation
between worktrees.

Do not run `bun pm cache rm` to refresh registry metadata: it also removes the
shared store and breaks linked installations until each runs `bun install`
again. `bun pm cache prune` leaves the global store intact.

Isolated installs require packages to declare their own runtime and type
dependencies. Root-level generators also need direct devDependencies for the
packages they load, including configured Python binding entrypoints.
Before opting another workspace in, validate its TypeScript
build and identity-sensitive dependencies such as Mastra, AppKit, React, and
React DOM. Child browser-app `bunfig.toml` files continue to configure the dev
server independently of the root install settings.

## Add a Python uv workspace

`DBXToolsPythonWorkspace` attaches Python packaging to an existing projen root
without turning Python packages into JavaScript workspace projects. It generates
the root and member `pyproject.toml` files, standard `py:*` tasks, the VS Code
interpreter setting, and an optional manual PyPI trusted-publishing workflow.
Projen's native `PyprojectTomlFile` owns generated TOML formatting. Temporary
release packaging copies each project to an isolated directory and projects
sibling registry requirements there with parsed TOML. Source manifests already
carry the root `VERSION` and are never rewritten for publication.

Packaging validates selected manifests before replacing an output directory.
Explicit npm and Python output must stay inside the workspace, outside package
source and Git metadata, and must not follow symlinks or contain tracked or
non-ignored source. Use an ignored artifact directory for persistent output.

```ts
import { projectJs, projectPy } from "@dbx-tools/projen";

const root = new projectJs.DBXToolsNodeProject({ name: "my-apps" });

new projectPy.DBXToolsPythonWorkspace(root, {
  root: "python/packages",
  packages: [
    {
      directory: "core",
      description: "Shared Python helpers",
    },
    {
      directory: "service",
      description: "Python service",
      internalDependencies: ["core"],
    },
  ],
  release: true,
});
```

Distribution names and modules come from the parent scope plus each package
directory. Direct children of the Python root that contain `src/` are discovered
automatically; `packages` only needs entries whose metadata differs from the
generated defaults. Set `discoverPackages: false` for a fully explicit list.
The repository comes from the parent project metadata, existing generated root
manifest, or Git remote.
`internalDependencies` renders standalone Git `#subdirectory=` requirements
without repeating repository coordinates. Pass `repository`, `name`, or
`module` only to override those conventions. `root.vscode` is Projen's existing
VS Code component. dbx-tools reuses it rather than constructing a second
`.vscode/settings.json` owner.

Projen regenerates `.vscode/settings.json` as a read-only file. Add workspace
settings with `root.vscode?.settings.addSettings(...)` before synthesis. Keep
personal preferences in your VS Code user settings.

### Bundle Node code for PythonMonkey

Add `nodeBindings` to any `DBXToolsPythonWorkspace` package to generate
committed CommonJS runtimes and Python wrappers from public Node packages. Pass
one binding object or an array. Projen writes one
`[tool.dbx_tools.node_bindings]` table or multiple
`[[tool.dbx_tools.node_bindings]]` tables accordingly, so generation also works
in consuming repositories after `@dbx-tools/projen` is installed.

```ts
import { projectJs, projectPy } from "@dbx-tools/projen";

const root = new projectJs.DBXToolsNodeProject({ name: "my-apps" });

new projectPy.DBXToolsPythonWorkspace(root, {
  root: "packages/py",
  packages: [
    {
      directory: "node-runtime",
      name: "dbx-tools-node-runtime",
      module: "dbx_tools.node_runtime",
      description: "Shared PythonMonkey runtime and lazy Node.js bootstrap",
      nodeRuntime: true,
    },
    {
      directory: "postgres",
      description: "Python bindings for example Postgres helpers",
      nodeBindings: [
        {
          package: "@example/postgres",
          modules: ["identity", "config"],
        },
        {
          package: "@example/lakebase",
          modules: ["address"],
        },
      ],
    },
  ],
});
```

Bindings always live under
`<python-module>/_generated/node/`. Each Python package receives one shared
`_runtime.js`. Typed wrappers live under `<node-package>/<module>.py`. This
preserves Node module singleton identity across all bindings in the Python
process. The intermediate directories remain implicit namespace packages with
no generated `__init__.py`. Omit `modules` to discover every exported package
namespace that contains plain functions, or supply one module string or an array
explicitly.
Generated wrappers convert public function names to `snake_case`, preserve
synchronous functions, await promises, recursively convert plain records and
arrays, and proxy returned JavaScript class instances with `snake_case` async
methods.

Every function parameter is resolved through the TypeScript compiler API and
rendered with its Python-equivalent name and type. Supported record types become
keyword-only Python dataclasses, nested records become nested dataclasses, and a
same-named exported companion's `defaults()` method supplies field defaults. A
record parameter can be passed as the generated dataclass or a dictionary.
Generation fails with the property path when a type cannot be represented safely
in Python.

Return types use the same compiler model. Plain records become generated
`TypedDict` responses, returned clients and class instances become `Protocol`
types with typed async methods, and primitives, arrays, maps, promises, and
optional values retain their corresponding Python annotations.

The generator resolves portable Node built-ins through standard browser
polyfills. Generated bundles proxy Python-host-backed built-ins to
`dbx-tools-node-runtime`, which owns the process, file, crypto, OS, abort,
headers, and runtime bootstrap shims. Packages do not configure or copy a shim
directory, and their generated Python loader imports the shared runtime package.

`nodeRuntime: true` identifies the one workspace package that owns
`build-runtime.ts`, `shims/`, the generated `runtime.js`, PythonMonkey bootstrap,
and bundle loading. Its distribution and module must be
`dbx-tools-node-runtime` and `dbx_tools.node_runtime`. Packages with
`nodeBindings` automatically depend on that workspace member. When the workspace
does not publish the runtime itself, they receive the matching external
`dbx-tools-node-runtime` dependency instead.

The workspace creates one repository-wide binding lifecycle:

- `python-node-bindings` generates every configured bridge.
- `python-node-bindings:check` verifies generated files and fails on stale
  `_generated/node` directories.

Full synthesis regenerates every binding and reconciles stale
`_generated/node` trees with the current `pyproject.toml` files. Build and test
run the non-mutating freshness check; compilation does not regenerate bindings.

When a runtime owner is configured, the workspace also creates one shared
runtime lifecycle:

- `python-node-runtime` runs the package-owned `build-runtime.ts`.
- `python-node-runtime:check` verifies the committed `runtime.js`.

The runtime builds during Projen post-synthesis. Compilation does not rebuild
it; the test lane verifies both the input fingerprint and generated bundle
content. The focused `bun run sync -- --watch` process also rebuilds it directly
when `build-runtime.ts` or `shims/` changes.
Built-in shims can make ordinary Node imports work under PythonMonkey.
`functionOverrides` replaces named exports only in the generated runtime, so the
Node package does not gain Python callbacks or alternate source files. A
replacement may use a different export name through `handlerExport`. Every
other export continues to come from the original module.

### Synchronize pinned Python sources

Use a package's `sync` field when published Python code must include a reviewed
subset of a Git repository instead of exposing a direct URL dependency:

```ts
import { projectJs, projectPy } from "@dbx-tools/projen";

const root = new projectJs.DBXToolsNodeProject({ name: "my-apps" });

new projectPy.DBXToolsPythonWorkspace(root, {
  root: "packages/py",
  packages: [
    {
      directory: "service",
      description: "Python service with synchronized upstream code",
      sync: [
        {
          name: "upstream_driver",
          source:
            "driver @ git+https://github.com/example/project.git@0123456789abcdef0123456789abcdef01234567#subdirectory=src/driver",
          include: ["driver.py", "operations/**/*.py"],
          exclude: ["**/test_*.py"],
          replace: {
            "DEFAULT_TIMEOUT = 30": "DEFAULT_TIMEOUT = 120",
          },
        },
      ],
    },
  ],
});

root.synth();
```

Each source is written beneath
`<python-module>/_generated/sync/<name-or-owner-repository-hash>`. The generated
package task parses pip-style Git sources, filters files with the configured
globs, applies and verifies every literal `replace` patch, records the options
and resolved commit in `.sync.json`, and recursively marks the result read-only.

Do not hard-code the generated package path in `replace`. `localizeImports`
(on by default for identifier names) parses each file with the Python AST and
rewrites absolute imports of synchronized modules, whether upstream imports them
bare (`from operations.base import X`) or under the subdirectory's dotted path
(`from src.driver.operations.base import X`). It also rewrites constant
`__import__` and `importlib.import_module` arguments. Pass a list of upstream
module names to rewrite only those (each must match), or `false` to keep upstream
imports. The import prefix comes from the same constants as the output path, so
renaming the module or generated directory flows through without config edits.

Synchronization uses a check-lock-check sequence and an atomic directory
replacement. A current pinned commit performs no network request. Branches and
tags use `git ls-remote` to detect upstream movement. Run the generated
`<package>:python-sync:check` task in validation, or pass `--force` to refresh a
pinned source intentionally.

## Organize the root configuration

Keep `.projenrc.ts` as the single synthesis entry point. It constructs the root,
calls the concern-specific configuration functions in order, and calls
`root.synth()`. Put repository-specific configuration under `projenrc/`:

- `constants.ts` and `catalog.ts` own shared literals and dependency policy.
- `package-spec.ts` applies the typed package records in `packages/`.
- `python.ts` and `python-graphiti-patches.ts` own the uv workspace and synced
  Graphiti source patches.
- `release.ts`, `tasks.ts`, and `lint.ts` own root task configuration.
- `branding.ts` and `repository.ts` own generated assets, ignores, and scanner
  configuration.

Every module begins with an ownership JSDoc block. Exported declarations are
documented, and `projenrc/**/*.ts` is included in the root TypeScript and lint
lanes. Keep generic behavior in `@dbx-tools/projen`; these modules should only
describe this repository.

## Customize packages with mixins

```ts
import { project, projectJs } from "@dbx-tools/projen";

const rootProject = new projectJs.DBXToolsNodeProject();

project.applyToProjects(rootProject, { tags: "shared" }, (pkg) => {
  pkg.addDeps("zod@catalog:");
});

rootProject.synth();
```

Use `projectJs.addOptionalPeer(pkg, specifier)` for an optional peer that must
also resolve during local development. It writes the peer metadata and matching
development dependency without turning the peer into a runtime dependency.

In repository package specs, use `optionalPeers` for supported semantic version
ranges and `devCatalogDeps` for a different development resolution. Explicit
development dependencies override the optional peer's development default.
Vite plugins support Vite 7 and 8 while the workspace develops against its
catalog-selected `rolldown-vite` alias; the alias is not a published peer range.

`applyToProjects` combines its globs with AND logic. Prefix a glob with `!` to
negate it. The resulting predicate selects DBXTools child packages and applies
the callback as a `constructs` mixin across the subtree. Filter on the folder
(`path`), the tags (`tags`), or the name from whichever angle fits: `name`
matches the raw projen name verbatim, while `identifierPackageName`,
`identifierScope`, and `identifierName` match the parsed `@scope/name`, its
scope, and its unscoped half. Two flags widen the selection past DBXTools
children: `includeRoots` for the tree root and `includeNonDBXToolsProjects` for
plain projen projects (which widens the callback parameter to `Project`). Drop
to `mixin.create(predicate, fn)` + `project.with(...)` only when you need a
predicate the filters cannot express.

Built-in tag mixins set runtime defaults for `shared`, `node`, `cli`, `server`,
`ui`, and `app`. Repo-specific mixins layer package-specific dependencies,
scripts, and generated files on top. `ui` is for reusable React component
libraries. The generic `app` tag still owns a standalone Bun browser package.

One private Bun/AppKit application can live at `packages/app`, with browser
source under `client/` and backend source under `server/`. Set `appRoot` to
override that location or false to disable application-root discovery. AppKit
mode defaults to `auto` and configures the application whenever the root exists;
`appkit: true` additionally requires `client/index.html` and
`server/server.ts`. The engine generates the root Bun/TypeScript/AppKit
configuration, `client/vite.config.ts`, `app.yaml`, and a minimal direct-engine
bundle. Set `appBundle: false` when the application owns a richer
`databricks.yml`. Put repository-specific Vite settings in the unmanaged
`client/vite.config.override.ts`.

The generated application command uses the installed Bun through `bun run`.
Bun adds the application's local executable directory to `PATH`, so lazily
started services can run their native Bun commands from temporary working
directories without requiring a global Bun installation.

The generated `deploy` task validates with the native Bun build, then delegates
to `appkit:deploy` unless the repository already owns `deploy`. The AppKit task
runs `databricks apps deploy --skip-validation` with all forwarded arguments
from an isolated source snapshot, so the Databricks CLI never runs npm locally.
Because the remote builder selects npm when no portable pnpm lockfile is
uploaded, the snapshot replaces `catalog:` protocols with concrete versions.
When the application uses `workspace:` dependencies, the task runs the runtime
workspace closure's native `prepack` scripts with Bun before packing any archives.
Generated packages compile through their own `prepack` tasks, even when the caller
skips deployment validation. A failed script stops deployment before upload.
The task then links the archives from the staged application, so deployment does
not wait for a matching public release. Source manifests stay unchanged; package
builds refresh their own output before packing. The task passes an explicit profile,
using the supplied flag or resolving one through `@dbx-tools/auth`, and fails
before staging when neither profile nor complete environment credentials are
available. It validates the bundle strictly, removes only stale direct-engine
state from the temporary snapshot, and defaults to active-run protection while
skipping duplicate npm validation and tests. If deployment or app startup
fails, the task prints the current Databricks App logs before returning the
original failure. A repository-owned deployment flow can run its own Bun checks
and spawn `appkit:deploy` for the upload step instead of maintaining staging or
materialization code.

Every workspace root exposes a generic development watcher:

```bash
bun run dev:watch -- <command> [args...]
```

It restarts after watched backend writes settle. Command paths
and task selectors identify the owning package. Its transitive workspace
dependencies are watched with the shared generated/dependency/test/temp ignores.
The configured restart key triggers an immediate restart. The demo uses this
task to run its concrete server entrypoint. The `server` tag does not assume one.

For a local service that builds browser assets outside the application's Vite
graph, add its checkout as backend input:

```bash
bun run dev:watch --watch-backend ../sidecar -- bun server/server.ts
```

Changes there restart the host, including changes to editor/CSS sources that
would otherwise be classified as frontend-only. This also recreates app-owned
connections and tool catalogs when the service's native contracts change.

Processes that should outlive a backend restart, such as a public tunnel client
or a local database, are persistent services. Select them with
`--watch-service <module>[#export]` or `DEV_WATCH_SERVICE`. The module resolves
from the working directory, and the export (default `default`) holds a
`DevService` from `@dbx-tools/core`, an array of them, or a zero-argument
factory. Each service starts once before the first backend start. The
environment it exports is passed to every backend start. Services stop after
the backend when the watcher exits. While a service runs, the AppKit listen port
stays fixed across restarts. `commandDevService()` wraps a plain command:

```ts
// services.ts
import { commandDevService } from "@dbx-tools/core";

export default commandDevService({
  name: "postgres",
  command: [
    "docker",
    "run",
    "--rm",
    "-p",
    "5432:5432",
    "-e",
    "POSTGRES_PASSWORD=dev",
    "postgres:17",
  ],
  env: { PGHOST: "127.0.0.1", PGPORT: "5432" },
});
```

```bash
bun run dev:watch --watch-service ./services.ts -- bun server/server.ts
```

One interrupt stops the backend, then the services. Another interrupt during
cleanup force-stops the watcher's current descendant process trees, including
detached children, before exiting. A bounded shutdown deadline uses the same
force-stop path if a service start or stop hook does not finish. If the demo
launcher dies, the watcher detects parent loss and shuts down normally.

The watched backend and ordinary `commandDevService()` commands join the
watcher's process group by default. Terminating the development launcher's
process group therefore also stops those commands when the watcher cannot run
cleanup. A child that deliberately starts a separate session does not share
that protection; normal shutdown still discovers and stops its process tree.
Direct `kill -9` of only the watcher cannot execute cleanup or stop an attached
command by itself. For a Bun command that must stop when only its direct parent
dies, opt into Bun's additional guard in the command argv:

```bash
bun run dev:watch -- bun --no-orphans server/server.ts
```

`--no-orphans` is a Bun CLI flag, not a watcher option or a requirement for
Node or Python commands. It does not replace process-group termination or a
service's stop hook. No process IDs are saved for automatic killing on the next
start. Services must stop any resources they create outside the local process
tree, such as Docker containers; killing a Docker CLI process does not guarantee
that its daemon-owned container stops.

A tag layers over a shared compiler floor that every package receives at
construction: ES2022 plus the web-platform globals available in every runtime,
with no DOM library and no Node types. The tags add an environment on top.
`node` adds Node types, and `ui` adds the DOM library. The shared floor also
sets `jsx`.

Packages resolve each other to source, so a consumer type-checks its
dependency's files under its own tsconfig. If any package re-exports a `.tsx`
module, every transitive importer fails with
`TS6142: ... but '--jsx' is not set`. The consumer doesn't author that JSX and
can't track when a dependency starts exporting it, so the compiler floor owns
the setting. The option is inert without JSX in the graph. It selects how JSX
syntax compiles without adding a library, global, or type dependency.

Keep the generated tsconfigs package-local. Each package build config owns its
`rootDir`, declaration output, package-specific globals, and publish boundary.
Projen also places a no-emit config in each `test/` directory so TypeScript 6,
editors, and type-aware Oxlint resolve the nearest project for test files. A
single config per runtime folder would merge package output boundaries and would
remove that nearest-config behavior. The runtime tag mixins already centralize
the environment differences without replacing the package configs.

Compilation preserves TypeScript's incremental cache. The root compile task
passes every package config to one `tsc --build`, and each config writes its
state under `.tmp/tsbuildinfo/`. Synthesis also retains Projen's native
change detection: unchanged generated files are not rewritten, and dependency
installation runs only when the generated root manifest changes or
`node_modules` is absent. Repository discovery is process-cached so every child
package reuses the root probe instead of invoking `git`, `ssh`, and `gh` again.

## Work with package discovery

```ts
import { packages } from "@dbx-tools/projen";

const discovered = packages.scanPackages(process.cwd(), ["packages"]);
const recorded = packages.recordedPackages();
```

`scanPackages()` reads the filesystem during synth. `recordedPackages()` reads
the generated `pnpm-workspace.yaml` plus package manifests for post-synth tools.
Use the latter for docs, linting, and release checks that should match the
recorded workspace.

## Generate barrels and code generation

```ts
import { barrels, codegen } from "@dbx-tools/projen";

codegen.generateCodegen();
barrels.generateBarrels();
```

Add declaration inputs through the owning package's typed config:

```ts
import { project, projectJs } from "@dbx-tools/projen";

const rootProject = new projectJs.DBXToolsNodeProject({ name: "my-apps" });
project.applyToProjects(rootProject, { path: "packages/shared/generated" }, (pkg) => {
  pkg.dbxToolsConfig.codegenInputs.push("node_modules/example/model.d.ts");
});
rootProject.synth();
```

`generateCodegen()` reads the serialized `dbxToolsConfig.codegenInputs` and
writes generated schema modules. They are written read-only, and the root
lint task has an explicit separate fix task, so each generated module is
added to `ignorePatterns` at synth. Each module is named individually using
`codegen.codegenModulePaths()`, never as a blanket `<package>/src/**`. A codegen
package may hold hand-written modules beside its generated ones, and those must
stay linted.

`generateBarrels()` writes read-only entrypoints at the package root. Modules
directly under `src` go into `index.ts`; modules directly under
`src/example/wasm` go into `index.example.wasm.ts` and are importable through
`@scope/package/example/wasm`. The generator never writes nested
`src/**/index.ts` files or per-module package exports.

Generated barrels include module namespaces and conflict-free flat value and
type exports. The package root additionally exposes `PACKAGE_IDENTIFIER` and
`PACKAGE_VERSION`, even when no module lives directly under `src`. A name two modules
both declare is ambiguous and stays namespace-only, except when one is generated:
the hand-written module is the curated view of the generated shape
(`shared-genie`'s `genie-model.ts` extends its own codegen'd `dashboards.ts`), so
it owns the name and stays hoisted. An unchanged barrel remains untouched,
including its read-only bit, so concurrent writers do not collide. Every package
is attempted even if one fails. Failures are re-thrown together as an
`AggregateError` naming each package.

## Configure pnpm catalogs

```ts
import { projectJs } from "@dbx-tools/projen";

const rootProject = new projectJs.DBXToolsNodeProject({ name: "my-apps" });
rootProject.pnpmWorkspace?.addCatalog("react", "^19");
rootProject.pnpmWorkspace?.allowBuild("esbuild");
```

Projen's native `javascript.PnpmWorkspaceYaml` writes `pnpm-workspace.yaml`.
`pnpmWorkspace.PnpmWorkspaceState` supplies the options it renders and tracks
package members, catalog entries, and build-script allowances. Any other pnpm
setting goes through the root's `workspaceYaml` option, which is projen's typed
`PnpmWorkspaceYamlOptions`:

```ts
import { projectJs } from "@dbx-tools/projen";

const rootProject = new projectJs.DBXToolsNodeProject({
  name: "my-apps",
  pnpmOptions: {
    workspaceYamlOptions: {
      overrides: { glob: "^13.0.0" },
    },
  },
});
rootProject.synth();
```

`allowBuild` writes pnpm's `allowBuilds` map rather than projen's own
`allowScripts` option. For pnpm, that option renders `onlyBuiltDependencies`, a
key pnpm does not read, so the list would leave every build script skipped. Only
allowances are declared. A dependency that is never allowed needs no entry
because pnpm warns and moves on.

The engine also applies `catalogMode: manual`, which keeps `pnpm add` out of the
generated catalog, and `verifyDepsBeforeRun: warn`. The file is emitted for the
tree root only. A member package never gets a nested one.

## Inspect generated files

```ts
import { clean } from "@dbx-tools/projen";

const generated = await clean.listGeneratedFiles();
```

Use this module for maintenance tasks that should follow the same generated file
contract as the CLI.

## Understand generation limits

- Change `.projenrc.ts` or another owning configuration source, then run
  `bun run sync` from the workspace root. VS Code starts `bun run sync -- --watch`
  when the folder opens, so an approved background task keeps generated files
  current while the workspace is open. The watcher regenerates affected barrels,
  Python Node bindings, and the shared Python Node runtime directly. It runs full
  synthesis only for `.projenrc.ts`, configured generator inputs, or package
  additions and removals. Don't hand-edit generated files.
- Synthesis is a whole-tree operation. Don't run `bunx projen` or
  `projen default` from a member package.
- `packageRoots` discovery creates a package for each source-bearing directory.
  Generated folders, tests, and declaration-only folders don't create members.
- A single workspace version comes from `VERSION`. JavaScript and Python
  manifests reproduce it during synthesis.
- Python Node bindings support public functions and representable TypeScript
  types. Generation fails with a property path when a type can't be converted
  safely.
- Source synchronization requires a pinned Git source for reproducible
  publication. Branches and tags require a network lookup to detect movement.
- Release commands commit and push changes, tags, and selected publication
  artifacts. Review release options before you run `bun run release`.

## Use package modules

- `project` - `DBXToolsNodeProject`, `DBXToolsTypeScriptProject`, package naming,
  compiler/task helpers.
- `mixin` / `projectPredicate` - constructs mixin factory and package
  predicates.
- `tags` - built-in runtime tag mixins and compiler floors.
- `packages` - filesystem discovery and recorded package metadata.
- `pnpmWorkspace` - generated pnpm workspace file and catalog model.
- `barrels` / `moduleExports` - public entrypoint generation.
- `codegen` - `.d.ts` to zod schema generation.
- `bunApp` / `tsconfig` / `vscode` - generated support files/components.
- `generated` / `clean` / `devWatch` - read-only file ownership, cleanup, and
  development-command restarts.
- `publish` - packaging and tag-based release helpers.
- `engineRoot` - engine package root resolution for bootstrapped repos.

The engine registers its commands as Projen tasks on the workspace root, so run
them with `bun run <task>`, including `sync`, `barrels`, `clean`, and the configured
`python-node-bindings:*` and `python-node-runtime:*` lifecycles.
[@dbx-tools/cli](../packages/js/cli/dbx-tools/README.md) is only needed to
bootstrap a folder that has no `.projenrc.ts` or toolchain yet.

## Lint with Oxlint

Every root gets the `Oxlint` component: a generated `.oxlintrc.json`, `oxlint` and
`oxlint-tsgolint` dev dependencies, and the `lint` (check-only) and `lint:fix`
tasks. One type-aware Oxlint process lints every package root, so there is no
per-package task splitting or result cache. Projen's built-in ESLint stays off.

Rules Oxlint does not implement natively come from the engine's JS plugin,
`@dbx-tools/projen/oxlint-plugin`, under the `dbx-tools/` prefix. Each rule reads
the nearest `package.json`, so it needs no per-package configuration:

| Rule                                   | Checks                                                   |
| -------------------------------------- | -------------------------------------------------------- |
| `dbx-tools/no-relative-packages`       | Relative imports that cross into another package         |
| `dbx-tools/no-self-package-imports`    | A package importing itself by name instead of relatively |
| `dbx-tools/no-extraneous-dependencies` | Value imports missing from the nearest manifest          |
| `dbx-tools/no-restricted-syntax`       | ESLint-style `{ selector, message }` AST selectors       |

The plugin ships as plain ESM because Node does not strip TypeScript types
beneath `node_modules`, which is where consumers install it. Extend the
configuration from a root projenrc:

```ts
import { oxlint } from "@dbx-tools/projen";

const lint = oxlint.Oxlint.of(root)!;
lint.addLintPattern("scripts");
lint.addRules({ "typescript/no-explicit-any": "warn" });
lint.addOverride({
  files: ["**/*.test.ts"],
  excludeFiles: ["**/*.smoke.test.ts"],
  rules: {
    "dbx-tools/no-restricted-syntax": [
      "error",
      { selector: "CallExpression[callee.name='setTimeout']", message: "Use a fake clock." },
    ],
  },
});
```

Oxlint's default rule category is off, so only configured rules run. Type-aware
rules run on the TypeScript 7 compiler, which rejects removed options such as
`baseUrl`; the generated tsconfigs resolve `paths` without it.

## Run tasks from the root

Every repo-wide task lives on the root. `compile` runs one incremental
`tsc --build`. The root `build` runs package pre-compile and post-compile
lifecycles around its validation lanes.
`test` runs lint, formatting, generated-artifact freshness, Ruff, deterministic
Python tests, JavaScript/TypeScript unit and integration tests, and documentation
checks concurrently with complete failure reporting. `build` adds `compile` to
that parallel group. Both exclude smoke tests. `test:all` is the explicit
all-tier command. Set `DBX_TOOLS_SEQUENTIAL_VALIDATION=1` to change lane ordering
without changing the selected tiers. VS Code starts the continuous sync task on
folder open. Outside VS Code, run `bun run sync -- --watch` for the same behavior
or `bun run sync` for one synthesis. Work from the root:

Bun correctness suites enable the native `--no-orphans` guard, isolate each
file's globals, and disable per-test elapsed deadlines. The guard propagates to
spawned Bun runtimes so test workers exit after losing their parent. Tests that
launch other runtimes or remove Bun's inherited guard still need to own and
verify their process-tree cleanup; the native flag does not guarantee their
termination on signal shutdown. Vitest correctness suites likewise disable test
and hook deadlines.
Use events, controlled promises, or fake clocks for ordering, cancellation, and
expiry assertions; elapsed-time budgets belong in explicit smoke or performance
tests. CI job limits remain the backstop for a stuck validation process.
Tests launching real processes, compilers, package managers, installers, or
network listeners, calling external services, or depending on real clocks use
`.smoke.test.ts` filenames and the separate `test:smoke` tier. Mocked clients,
controlled promises, fixed clocks, and deterministic integrations do not require
smoke classification. Oxlint rejects direct process, listener, and real-clock
primitives in non-smoke tests; reviewers must also check indirect library startup.
Python uses the registered `smoke` marker for the same boundary.

Focused and changed selection defaults to unit tests. Add `--tier smoke`,
`--tier integration`, or `--tier all` to include another tier. An explicit test
file selects only that file; a package name or directory selects its tier's tests,
including colocated tests. These modes read Vitest ownership from the generated
task manifest rather than sending those files through Bun's test runner.
Package `test`, root `test`, and root `build` run deterministic unit and
integration coverage only. Generated `test:smoke` and `py:test:smoke` tasks keep
live coverage explicit. Use `test:all` only for an intentional one-off run of
every deterministic and smoke tier, or run the affected smoke task after
deployment or through a non-blocking schedule.
Generated test tasks set `NODE_ENV=test`, even when the calling shell uses
production mode. Development and production build/deploy environments remain
unchanged.

`bun run slop:review` uses the detector's native hard CI gate and emits its JSON
report. A failing quality verdict returns a nonzero exit code; no local wrapper
or separate interpretation of the report is required.

| Task                                            | What it does                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `bun run build`                                 | synth, compile, and deterministic validation lanes                 |
| `bun run compile`                               | one incremental workspace `tsc --build`                            |
| `bun run test`                                  | run deterministic non-compile validation lanes                     |
| `bun run typecheck:tests`                       | type-check every package's `test/` against its package             |
| `bun run test:unit`                             | run Bun and Vitest unit groups with serial quarantine              |
| `bun run test:integration`                      | run deterministic integration tests                                |
| `bun run test:smoke`                            | run live process, clock, listener, and service checks              |
| `bun run test:all`                              | explicitly run every deterministic and smoke tier                  |
| `bun run py:test`                               | synchronize and run deterministic Python tests                     |
| `bun run py:test:all`                           | explicitly run every Python test tier                              |
| `bun run py:test:unit`                          | run Python tests excluding the smoke marker                        |
| `bun run py:test:smoke`                         | run Python smoke tests                                             |
| `bun run format:check`                          | check maintained files without rewriting them                      |
| `bun run sync`                                  | run one complete Projen synthesis                                  |
| `bun run sync -- --watch`                       | focused generation; synthesize when required                       |
| `bun run barrels`                               | regenerate the read-only `index.ts` barrels                        |
| `bun run workspace:graph`                       | write package dependency and reverse-dependency data               |
| `bun run ui:bundle-sizes`                       | report focused auth, email, and search bundle sizes                |
| `bun run bump`                                  | increment `VERSION` and regenerate version surfaces                |
| `bun run version:check`                         | verify every generated version against `VERSION`                   |
| `bun run release`                               | run the configured release transaction                             |
| `bun run release:verify-publications -- <args>` | verify exact release artifacts against public registries on demand |

In this repository, `bun run docs:check-readme-policy` checks published package
READMEs against the same policy used by documentation generation, without
generating pages, installing documentation dependencies, or building the site.
The root release task runs this fast policy gate first, before dependency
installation, local preparation commits, version bumps, tags, publication, or
deployment, even when `--no-validation` skips the full suite. The release
command then aligns the source branch with its remote, commits pending source
changes locally, and builds the exact candidate that will advance `main`. It
runs the configured `releaseValidationTasks` once on that candidate before any
remote push, version bump, release commit, tag, publication, or deployment. In
this repository `test` runs before `compile`. The deterministic validation
lanes in `test` run concurrently unless
`DBX_TOOLS_SEQUENTIAL_VALIDATION=1` is set. When the release will publish npm
packages to a local registry, the `compile` validation task first runs the clean
publication compile described under
[Local registry publication](#local-registry-publication), so the release
compiles from scratch once.

Run `bun run release` from any branch. When a non-`main` source branch and
`origin/main` have diverged, the command creates a local merge candidate with
`origin/main` as the first parent. A conflict-free candidate is validated, then
the source branch, a clean local `main` worktree, and both remote branches
advance together. A dirty, conflicted, or diverged local `main` worktree stops
the transaction before remote refs move. A merge conflict restores the source
branch and also leaves both remote refs unchanged. From the
validated candidate, the command calls the existing `bump` task, commits the
generated version changes, pushes `main`, and pushes the matching annotated
`vX.Y.Z` tag.
Pass `--no-bump` only to release an existing synchronized local bump. The tag
workflow verifies that the tag points at the exact `origin/main` commit. A newer
tag cancels the previous release run, including leftover publish and docs jobs.
The local task completes local publication and demo deployment first, then
prints the tag-triggered workflow URL and returns without waiting for remote jobs.
Pass `--watch-github-actions` to block through `gh run watch --exit-status`; a
failed remote run then fails the local command and prints failed-step logs.
Local-only releases and repositories without a resolved authenticated GitHub
account cannot print or watch the run. Stopping an opt-in local watcher does not
cancel the remote run.

`validate-release` verifies the tag context and optionally repeats validation.
After it succeeds, `build-npm`, `build-python`, and `build-docs` run
concurrently and upload separate artifacts. Each job has the Bun install cache;
Python and documentation setup stays attached only to jobs that need it.
Install validation prerequisites through `releaseSetupSteps`.
`releaseDocs.prepareSteps` runs in the documentation build job.

Publication jobs download the matching artifact rather than rebuilding the
workspace. Each Python package retains its own publishing environment and waits
for its package dependencies to publish. The npm job uses the bundled archive
publisher without a checkout or workspace install. No job waits for a public
registry to serve what it published. If npm reports that it already accepted a
version that is not public yet, the publisher logs that and continues without
comparing its content; use `release:verify-publications` to check it later. Documentation deployment waits for its
build artifact and the selected publishers.

### Local registry publication

Local npm and Python archives build concurrently into a private directory under
`.tmp/`. Uploads start only after every selected ecosystem has built and checked
its archives, the checkout is still clean at the tagged commit, and the archives
are unchanged since their build finished. A build or check failure therefore
leaves both registries untouched. Editing the checkout while local archives build
also stops the attempt.

- **Compilation:** the npm build deletes the published packages' `lib/` output and
  incremental state, then compiles only published projects in two `tsc --build`
  processes. It uses one process when fewer than two CPUs or less than 12 GiB of
  memory is available, or when `DBX_TOOLS_SEQUENTIAL_VALIDATION=1` is set. A
  customized root `compile` task, or projects that use references or share output
  state, run through `bun run compile` instead. During a release whose validation
  includes `compile`, that clean compile runs before the push, and the npm build
  passes `--reuse-compile` to keep its output and compile incrementally.
- **Packing:** packages are packed one at a time from private copies, so an
  interrupted pack cannot leave manifest or file-mode edits in the checkout.
- **Uploads:** npm uploads up to four packages at a time within each dependency
  layer while the Python upload runs beside it. Local publication does not wait
  for registry propagation.
- **Reuse:** archives are used only by the attempt that built them. A retry
  compiles from scratch and repacks. `--skip-compile` requires `--output` inside GitHub
  Actions, where the archive job compiles in the same fresh checkout just before
  packing. It checks only that the compiled targets exist.

A failure or release termination stops every live child process. An upload failure
names the ecosystems that completed and those that may be partially published. To
finish it, check out the tagged commit and rerun only local publication; do not
bump or tag again:

```bash
bun node_modules/@dbx-tools/projen/tasks/local-publish.ts
```

The retry requires a clean checkout whose `HEAD` is the commit tagged with the
current `VERSION`. npm packages whose registry content already matches are
skipped, and different content under the same version fails. Python files are sent
to devpi again, and devpi applies the index's own overwrite policy.

Measurements on December 28, 2026 used 55 npm packages (50 compiled), an Apple M4
Pro with 14 CPUs and 48 GiB of memory, Bun 1.4.5, and TypeScript 5.9.3. Memory is
the sampled peak of the process tree. Other work was running on the machine, so
treat small differences as noise.

| Phase                                  | Before           | Current          |
| -------------------------------------- | ---------------- | ---------------- |
| Compile, no previous output            | 92 s, 3.2 GiB    | 42 s, 5.4 GiB    |
| Compile, retry after a full compile    | 66 s, 3.3 GiB    | 43 s, 5.0 GiB    |
| Pack and check 55 archives             | 16 s, 0.2 GiB    | 7-8 s, 0.2 GiB   |
| Compile and pack                       | 91-93 s, 3.4 GiB | 48-52 s, 5.3 GiB |
| Compile and pack, then vendor the demo | 131-132 s        | 79-81 s          |

Compiling with one process per package, the layout used before the single root
compile, took 35-37 s and peaked at 12.6 GiB of summed process memory. Release
publication does not use it because the process count grows with the workspace.
Compile and pack with a single compiler took 81 s at 3.0 GiB. A packing
prototype with two or four workers saved about one second over serial packing, so
packing stays serial. Demo vendoring still runs the full root compile and is
slower on its own after the narrower release compile (28-30 s against 15 s); the
combined time is lower. Upload time to a real registry was not measured.

To verify exact npm archives or Python distributions against the public
registries after a release, run the local task explicitly:

```bash
bun run release:verify-publications -- \
  --version "$(cat VERSION)" \
  --npm-directory .release/npm \
  --pypi-directory .release/python
```

The default release publishes npm, Python, and docs, then publishes to
configured local registries. Use `bun run release --help` or the generated
[command reference](#release) for the complete option set. Common workflows:

```bash
bun run release
bun run release --publish pypi --no-docs
bun run release --publish local --install never
bun run release --demo-deploy --profile <profile>
```

Demo deployment is a local post-tag action. It stages locally compiled Node
packages and Python wheels, resolves credentials through
`@dbx-tools/auth`, including `DATABRICKS_CONFIG_PROFILE`, `DATABRICKS_HOST`,
and the other auth options, force-refreshes its token with interactive login
fallback, and deploys it. When auth selects a profile, the deploy passes that
resolved profile explicitly to every bundle command. The deployment selection
and profile are not recorded in the annotated tag. The release has already
validated the commit, so it runs `demo:deploy --no-validation`, which runs
`post-compile` instead of the full `check`.

After validation and bump, release generates `docs/releases/vX.Y.Z.md` with
`dbx genie exec -C "$PWD" --sandbox read-only --ephemeral -o`. It first finds
the newest tag whose GitHub Actions release
workflow succeeded, then asks Genie for cumulative notes from that deployed
baseline through HEAD. Newer failed-release tags and their notes remain source
material instead of shortening the delta to a retry-only workflow fix. The
standard prompt cannot run validation commands. Failures fall back to a short
git-log summary from the same successful baseline. Notes are committed with the
version bump only after validation succeeds, not stored in the annotated tag,
and are omitted for an existing committed bump. Supplied notes skip generation.

Automatic installation retains Projen's manifest-based install trigger; the
other install modes force installation or reuse the current dependency tree.
Local release validation runs by default after local source preparation and
merge-candidate construction, but before remote pushes, release commits, and
version mutation. It executes each selected fail-closed task once without a
mutation pass and preserves the validation tasks' normal caches. The
dbx-tools root runs `test` and then `compile` so that production TypeScript
errors block the tag even when the test environment provides extra types. The
tag-triggered workflow does not repeat those tasks unless `--ci-validation` is
passed. CI rebuilds selected release artifacts instead of checking
generated-source fingerprints.

Scopes select artifacts, not the normal commit and tag-push transaction.
The annotated tag records CI step selections, so publishing a selected scope does
not change the next release's defaults. Local registry URLs stay local.

Members keep only tasks that repository automation invokes, so there is no
second place for a contributor to run the same operation:

- `compile` / `test` - what the root's `--filter '*'` delegation calls.
- `prepack` - standalone-publish safety that compiles one package before packing
  when that package has a compiled publication surface. The workspace release
  driver compiles the published projects from the root and publishes with
  lifecycle scripts disabled.
  AppKit workspace vendoring also compiles once through the root, then runs every
  selected native prepack hook before packing; generated hooks reuse the root
  compile while custom hooks retain their package-owned behavior.
- `watch` - a single-package `tsc --build -w`, for narrowing a long
  edit/compile loop to one package.
- `build` / `package` - a complete compile/test/pack lifecycle when invoked in
  one package. Release preparation validates through the root's filtered tasks,
  and publication uploads archives that were each packed and
  validated once with lifecycle scripts disabled. The package phase also packs
  with `--ignore-scripts` because its build already compiled. `prepack` remains
  available for a standalone publish that did not run `build` first.
- `install` / `install:ci` / `default` / `pre-compile` / `post-compile` -
  projen's lifecycle scaffolding, emitted for every member because its task model
  expects them.

Don't run `projen default` or `bunx projen` from inside a member. Synthesis is a
whole-tree operation driven by the root `.projenrc.ts`, so a member-level run
re-synths the entire workspace from the member's directory. Run `bun run sync`
from the root instead.

Graphiti maintenance adds two repository-specific diagnostics:

- `bun run graphiti:smoke:mastra` exercises the memory plugin through its lazy
  Graphiti fallback.
- `bun run graphiti:sync:verify-tag` verifies that the pinned upstream tag still
  resolves to the synchronized commit before changing the source pin.

## Build and publish the documentation site

The documentation site is generated from the root README, package READMEs, and
direct `docs/*.md` guides. The generator also writes the package catalogue,
API references, `llms.txt`, and the Astro Starlight navigation.

Use the fast generated-Markdown check while editing content:

```sh
bun run docs:link-check
```

Build and preview the complete site with search:

```sh
bun docs/scripts/sync-readmes.mjs
bun install --cwd .docs-build/site
bun docs/scripts/check-source-docs.mjs
bun docs/scripts/generate-api-docs.mjs
bun run --cwd .docs-build/site build
bun run --cwd .docs-build/site check-links
bun run --cwd .docs-build/site preview
```

The API build requires Python 3.11 or newer and Node 22.12 or newer. TypeDoc
and Astro run under Node through `docs/scripts/docs-toolchain.mjs`; do not run
them through npm. Generated files under `.docs-build/` are not committed.

The published site uses `https://docs.dbx.tools` with a root base path. GitHub
Pages owns the custom-domain setting. After setting that domain, configure the
Cloudflare CNAME with a token that has Zone Read and DNS Edit:

```sh
CLOUDFLARE_API_TOKEN=... scripts/configure-pages-dns.sh
```

The script points `docs.dbx.tools` at `reggie-db.github.io` with Cloudflare
proxying disabled for GitHub DNS and TLS verification.

## Commit a registry-neutral lockfile

The root `bun.lock` is committed, and generated CI installs run
`bun install --frozen-lockfile`. A private npm mirror would otherwise appear in
every resolved tarball URL, so the generated `bun-lockfile` task runs after each
root install and as the root `postinstall` script, which also covers `bun add`,
`bun remove`, and `bun update`. It detects the active registry from the same
environment, `.npmrc`, `bunfig.toml`, and pnpm configuration a package manager
reads. When that registry is not public npm, it rewrites every tarball URL under
it and leaves all other URLs unchanged. Bun 1.4.5 has no native setting that
omits registry URLs from `bun.lock`.

The default replacement is an empty tarball field, which Bun resolves through
the installing machine's registry; integrity hashes still pin the content.
Run `bun run bun-lockfile -- --check` to confirm a lockfile is clean without
writing it. Options can also come from `PROJEN_BUN_LOCKFILE_*` environment
variables or `.env`.

Existing Projen projects can add the same ownership without adopting the
dbx-tools project classes:

```ts
import { BunLockfile } from "@dbx-tools/projen";

new BunLockfile(project);
```

Repositories that do not use Projen can invoke the packaged executable from
their existing scripts:

```json
{
  "scripts": {
    "bun-lockfile": "dbx-tools-bun-lockfile",
    "bun-lockfile:check": "dbx-tools-bun-lockfile --check",
    "postinstall": "bun run bun-lockfile"
  }
}
```

Commit `bun.lock` and use `bun install --frozen-lockfile` in CI. The executable
and component use the same normalizer as the generated dbx-tools workspace.

## Manage workspace versions

`VERSION` is the language-neutral version seam. Real package manifests remain
Projen-owned and reproduce it exactly across JavaScript and Python packages.
Release jobs publish the generated workspace inventory in dependency-safe
workflow order without introducing another version owner.

<!-- cli-reference:start -->

## Command reference

### `release`

Prepare an annotated release and select its build and publication steps

```sh
release [options]
```

#### Options

| Option                                 | Description                                                                                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--root <value>`                       | Repository or workspace root (env: PROJEN_RELEASE_ROOT)                                                                                                           |
| `--branch <value>`                     | Release branch (default: "main", env: PROJEN_RELEASE_BRANCH)                                                                                                      |
| `--prefix <value>`                     | Release tag prefix (default: "v", env: PROJEN_RELEASE_PREFIX)                                                                                                     |
| `--remote <value>`                     | Git remote (default: "origin", env: PROJEN_RELEASE_REMOTE)                                                                                                        |
| `--python-root <value>`                | Python package root for local publish (default: "packages/py", env: PROJEN_RELEASE_PYTHON_ROOT)                                                                   |
| `--validate <value>`                   | Repeatable task to run on the merged candidate before remote release side effects (default: [], env: PROJEN_RELEASE_VALIDATE)                                     |
| `--bump`                               | Create and synchronize a patch bump; disable only for an existing committed bump (default: true, env: PROJEN_RELEASE_BUMP)                                        |
| `--no-bump`                            | Disable create and synchronize a patch bump; disable only for an existing committed bump                                                                          |
| `--publish <value>`                    | Publication scope (choices: "auto", "npm", "pypi", "local", "none", default: "auto", env: PROJEN_RELEASE_PUBLISH)                                                 |
| `-i, --install <value>`                | Dependency install mode: auto follows manifests, always installs, never reuses (choices: "auto", "always", "never", default: "auto", env: PROJEN_RELEASE_INSTALL) |
| `-n, --npm`                            | Build and publish npm packages (default: true, env: PROJEN_RELEASE_NPM)                                                                                           |
| `--no-npm`                             | Disable build and publish npm packages                                                                                                                            |
| `--pypi`                               | Build and publish Python packages (default: true, env: PROJEN_RELEASE_PYPI)                                                                                       |
| `--no-pypi`                            | Disable build and publish python packages                                                                                                                         |
| `--docs`                               | Build and deploy documentation (env: PROJEN_RELEASE_DOCS)                                                                                                         |
| `--no-docs`                            | Disable build and deploy documentation                                                                                                                            |
| `--validation`                         | Run release validation tasks locally before remote release side effects (default: true, env: PROJEN_RELEASE_VALIDATION)                                           |
| `--no-validation`                      | Disable run release validation tasks locally before remote release side effects                                                                                   |
| `-c, --ci-validation`                  | Repeat release validation tasks in the tag-triggered GitHub Actions workflow (default: false, env: PROJEN_RELEASE_CI_VALIDATION)                                  |
| `--no-ci-validation`                   | Disable repeat release validation tasks in the tag-triggered github actions workflow                                                                              |
| `-w, --watch-github-actions`           | Wait for the tag-triggered GitHub Actions release to complete (default: false, env: PROJEN_RELEASE_WATCH_GITHUB_ACTIONS)                                          |
| `--no-watch-github-actions`            | Disable wait for the tag-triggered github actions release to complete                                                                                             |
| `--release-notes`                      | Generate and commit release notes for a new version bump (default: true, env: PROJEN_RELEASE_RELEASE_NOTES)                                                       |
| `--no-release-notes`                   | Disable generate and commit release notes for a new version bump                                                                                                  |
| `--release-notes-text <value>`         | Write supplied release-note Markdown without invoking Genie (env: PROJEN_RELEASE_RELEASE_NOTES_TEXT)                                                              |
| `--release-notes-file <value>`         | Copy release-note Markdown from this file without invoking Genie (env: PROJEN_RELEASE_RELEASE_NOTES_FILE)                                                         |
| `--release-notes-instructions <value>` | Append instructions to the Genie release-note prompt (env: PROJEN_RELEASE_RELEASE_NOTES_INSTRUCTIONS)                                                             |
| `--demo-deploy`                        | Run the local-only AppKit demo deployment after tagging and publication (env: PROJEN_RELEASE_DEMO_DEPLOY)                                                         |
| `--no-demo-deploy`                     | Disable run the local-only appkit demo deployment after tagging and publication                                                                                   |
| `--profile <value>`                    | Optional Databricks CLI profile passed to the demo deployment (env: PROJEN_RELEASE_PROFILE)                                                                       |
| `--local-publish`                      | Publish to configured local registries (default: true, env: PROJEN_RELEASE_LOCAL_PUBLISH)                                                                         |
| `--no-local-publish`                   | Disable publish to configured local registries                                                                                                                    |
| `--local-registry <value>`             | Local npm registry selection: auto, false, or URL (default: "auto", env: PROJEN_RELEASE_LOCAL_REGISTRY)                                                           |
| `--local-pypi <value>`                 | Local devpi registry selection: auto, false, or URL (default: "auto", env: PROJEN_RELEASE_LOCAL_PYPI)                                                             |

<!-- cli-reference:end -->
