---
id: TASK-121
title: Lazy-install dbx feature command dependencies and remove cli-full
status: Done
assignee:
  - '@codex'
created_date: '2026-12-16T21:53:55Z'
updated_date: '2026-12-23T18:06:11Z'
labels:
  - cli
  - dependencies
dependencies: []
priority: high
type: refactor
ordinal: 70000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The single @dbx-tools/cli package must stay a lightweight bootstrap (commander, core installer, shared-core, zod). Each feature command (opencode, dev, appkit, auth, brand, tunnel, lakebase-proxy, auth-proxy, model-gateway, genie, graphiti, projen) installs its own runtime packages on first use into the CLI package's own node_modules through @antfu/install-pkg running Bun against the configured corporate registry. dbx-tools packages are pinned to the CLI version and third parties to versions from a Projen-generated manifest. @dbx-tools/cli-full is removed because its complete install pulls unavailable registry packages (for example @aws-sdk/client-cognito-identity@3.1057.0).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Command packages are optional peers only (no hard or optional dependencies), derived by Projen from the CLI-owned FEATURE_PACKAGES table, with versions read from the generated manifest
- [x] #2 Running a feature command installs only that command's missing packages once, under a file lock, and repeated or concurrent invocations reuse the install
- [x] #3 Root help, dbx update, and alias bins work without feature packages installed; compiled service executables never attempt installation
- [x] #4 @dbx-tools/cli-full package, source, and references are removed without compatibility shims
- [x] #5 A packed-tarball test exercises lazy install against the corporate registry and a Bun smoke test against a local fake registry, without the public registry
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep command packages as optional peers derived from FEATURE_PACKAGES (@dbx-tools/cli/features) in projenrc/packages/cli-ui.ts; hard deps limited to the bootstrap runtime.
2. Add src/_install.ts: check installed versions against the manifest peer specifiers, install missing ones with @antfu/install-pkg running Bun in the CLI package root under a file lock, replace published devDependencies on first install, relaunch the invocation once so ESM resolution sees new packages.
3. Route every forwarded command and alias bin through prepareFeature; move the command registry to src/cli/program.ts so feature modules never reach it.
4. Remove @dbx-tools/cli-full, src/service-auth.ts compatibility export, and references; regenerate docs.
5. Validate with unit tests, a Bun smoke test against a local fake registry, and packed-tarball installs (hoisted and isolated linkers).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implementation:
- FEATURE_PACKAGES (src/features/features.ts, subpath @dbx-tools/cli/features) owns per-command packages; projenrc derives optional peers from it. Root devDependency @dbx-tools/cli@workspace:* added so synthesis can import it.
- CLI hard deps: @antfu/install-pkg, @dbx-tools/cli-args, @dbx-tools/core, @dbx-tools/shared-core, clean-stack, commander, semver, zod.
- The CLI manifest carries the workspace overrides (PNPM_OVERRIDES) so lazy installs pin @aws-sdk/client-cognito-identity 3.1090.0; without it dbx opencode hit the unavailable 3.1057.0.
- Bun installs every devDependencies entry of the target project, so the first install replaces the published devDependencies (the full workspace) with the installed set and marks dbxToolsLazyPackages.
- Bun caches missing node_modules lookups per process, so any invocation that found packages missing (including concurrent waiters) relaunches once with DBX_TOOLS_CLI_PACKAGES_RELAUNCHED; a second miss fails instead of looping. The variable is cleared for child processes.
- Compiled service executables have no manifest beside the code, so ensurePackages is a no-op there (verified with a compiled probe).
- src/cli.ts moved to src/cli/program.ts (subpath ./cli) so feature modules importing the root barrel for PACKAGE_VERSION no longer pull every command into service bundles; a test rejects feature imports of the registry.

Validation:
- CLI unit + feature smoke + opencode-import/bun smoke: 182 pass. cli-service unit: 68 pass. docs cli-reference tests: 8 pass. README policy: 12 pass.
- Packed tarball installs from the corporate registry (hoisted and isolated linkers): root help, update help, and first-run help for all 12 commands and alias bins; concurrent graphiti/opencode/brand first runs; repeat run 0.24s with no install.
- tsc (source and changed tests; only pre-existing tunnel-jwt-routes TS18046), eslint, prettier, docs:cli, docs:link-check, docs:check-source, agent-skill check, version:check, bun install --frozen-lockfile, bun-lockfile --check, slop:review (should_fail_build=false).

Unresolved:
- Compiling dbx-lakebase-proxy/dbx-graphiti service executables from a published install fails in bun build on optional imports inside installed dependencies (@vitejs/plugin-react from @databricks/appkit, @dbx-tools/appkit-mastra, @mlflow/core exporters). The same graph applied to cli-full; it is a cli-service compile-externals issue, not lazy installation.
- Registry-installed CLI under an isolated linker with globalStore writes into the shared store entry; only tarball installs were tested.

Installer hardening (round 2):
- CLI root is the nearest manifest named @dbx-tools/cli above the module (works from src/ and lib/src/); compiled executables find none and skip installation (verified in a compiled probe and in compiled service bins).
- Presence check resolves each package entry with createRequire and reads the version from the manifest owning the resolved entry, so a copy without an importable entry counts as missing. The check runs under the file lock so a concurrent install never exposes a partial tree.
- Bun keeps failed lookups and startup directory listings per process: after a wait the decision uses on-disk manifests, and a process started before the latest bun.lock write relaunches. Without a wait, a stored but unresolvable package is reinstalled with --force.
- Installation (and the devDependencies replacement) happens only when the CLI root realpath is under node_modules; a source checkout fails with a message and its manifest is untouched (unit test).

Packed publish-layout verification (lib/ compiled, publishConfig applied, version 0.11.84-lazytest.1 served by a local proxy registry over the corporate registry; isolated linker + globalStore with a per-project BUN_INSTALL_CACHE_DIR; bin run through node):
- One feature per fresh project: auth, appkit, dev, tunnel, genie, brand, opencode, lakebase-proxy, auth-proxy, model-gateway, graphiti each install only their set and print help; repeat runs 0.3-2.3s with no install. CLI lives in the store links directory and lazy installs land there.
- Two projects sharing one store plus a third concurrent invocation: one install, all three succeed; bun install in the second project keeps the lazily installed packages.
- cli-service owner path (resolveServicePackage, dependencies(), absentOptionalPeers(), installServiceRuntime, compileWithBun with compiledServicePackageDefine and external + absent): lakebase-proxy, auth-proxy, graphiti compile and run --version/--help/subcommand help. model-gateway compiles but the executable exits at startup: Cannot find package 'pynect' from /$bunfs/root/dbx-model-gateway. Cause: @dbx-tools/dbx-model-catalog lazily imports a chunk that statically imports its optional peer pynect; Bun --compile hoists external imports of lazily loaded modules to startup (minimal repro confirmed). A Bun.build plugin that resolves absent optional peers to a CommonJS stub throwing on evaluation fixes it: model-gateway then runs --version, --help, --runtime-info.

Validation after the changes: 186 CLI tests pass; source tsc, eslint, prettier clean.

Service compile from a published install: absent optional peers are now stubbed through a programmatic Bun.build plugin (compileWithBun stub parameter) instead of left external, because bun build --compile hoists external imports of lazy modules to startup (dbx-model-catalog loads pynect). Verified from a packed CLI install: model-gateway, lakebase-proxy, auth-proxy, graphiti compile and run. _install.ts hardened: package root is the nearest @dbx-tools/cli manifest, entry resolution checked via createRequire, install and devDependencies clearing only under node_modules, relaunch on stale resolver state.

December 23, 2026 backlog review: 161e2f1b5 and 69deadad9 are on main and first published in v0.11.86. The service compile failure listed under Unresolved was fixed by 69deadad9. Reran feature-install, runtime-dependencies, runtime-commands and the feature-install smoke suite (58 pass) and the cli-service package suite (8 pass).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The CLI installs only its bootstrap packages. Each feature command installs its own packages on first use, under a lock, at the CLI version. @dbx-tools/cli-full is removed. First published in 0.11.86.
<!-- SECTION:FINAL_SUMMARY:END -->
