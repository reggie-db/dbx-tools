# @dbx-tools/core

Use shared Node and Bun helpers for layered configuration, binary installation,
process execution, locking, and project discovery. Browser-safe utilities live in
[@dbx-tools/shared-core](../../shared/core).

## Quick start

Resolve a schema's options through the shared environment and project-file rules:

```ts
import { configUtils } from "@dbx-tools/core";
import { positiveIntSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

const SearchConfigSchema = z.object({
  endpoint: z.string().trim().min(1).optional().meta({ env: "SEARCH_ENDPOINT" }),
  timeoutMs: positiveIntSchema.default(30_000).meta({ env: "SEARCH_TIMEOUT_MS" }),
});

const config = configUtils.resolveOpts(SearchConfigSchema, options, configUtils.ENV_ONLY);
```

Use this package for:

- Async and sync process execution with consistent stdio handling.
- AbortSignal support for long-running subprocesses.
- Small shell-like argument splitting for command strings that must become argv
  arrays.
- Workspace/project root discovery from package-manager files, git metadata, and
  the current working directory.
- Asynchronous Databricks bundle App-resource streaming with native filesystem
  traversal and CLI-resolved configuration.
- Safe filesystem stat, host-path containment, and project naming helpers for
  CLIs and projen synth.
- Layered config from process env, environment-specific `.env` files, and the
  Databricks bundle's App `config.env`.
- YAML/JSON brand-context discovery and loading with shared Zod validation.
- Idempotent executable downloads with zip/tar extraction and atomic installs.
- Cross-process file locks with one portable, stale-reclaiming lock-directory
  protocol shared by Bun and Node.
- Keyed mutual exclusion across the main thread and its worker threads.
- npm dependency resolution from an in-memory `package.json` against the
  configured registry.

## Install a binary

```ts
import { join } from "node:path";

import { bin } from "@dbx-tools/core";

const executable = await bin.ensure("tool", releaseUrl, {
  autoUnpackage: true,
  minVersion: "1.2",
  selector: ({ source }) => join(source, "tool"),
});
```

`bin.ensure()` installs to `$HOME/.<name>/bin/<name>` and returns its `root`,
`binDir`, and executable `path`. Pass `destination` to supply those exact paths
for a different layout. An existing executable returns immediately, so
a URL resolver is only called when installation is necessary. Concurrent
callers use a file lock with a check-lock-check-load sequence, preventing
duplicate downloads across processes and worker threads.

After the lock, a function URL receives `{ tempDir }` so a local installer can
write under that directory. Direct HTTP downloads are selected by default. A `file://` URL is
copied without fetching or unpacking. Zip, tar, tar.gz, and tgz archives can
be unpacked automatically. A single-file archive needs no selector, while a
selector can choose a binary from a larger archive. The selected file is
normalized to mode `0755` and must report an acceptable version before it is
atomically moved into place. The final renamed path runs the same validation
again before returning.

Package-mode installation preserves relative symbolic links verbatim. This
keeps package-local executable wrappers and dependency links portable after the
temporary extraction directory is removed.

Every candidate runs with `--version` before it is accepted. Set
`versionArgument` for a different argument and `minVersion` to require a partial
or complete numeric floor such as `1`, `1.2`, or `1.3.5`. The default parser
searches stdout first, then stderr. It accepts one to three numeric components
with common npm/Python suffixes such as `1.2.3-rc.1`, `1.2.3rc1`, or
`1.2.3.patchdev`. Candidates with more components rank first, then the highest
numeric candidate wins. Supply `versionParser({ stdout, stderr })` for another
output format.

Successful installs log an info event with the source URL and destination path.
Credentials, query parameters, and fragments are removed from the URL. Set
`LOG_LEVEL=debug` to trace access checks, version decisions, locking, downloads,
archive extraction, and selection.

## Load brand context

```ts
import { brandFiles } from "@dbx-tools/core";

const context = await brandFiles.loadBrandContext();
```

`loadBrandContext()` searches known npm/git project roots for
`branding/brand.yaml`, `.yml`, or `.json`, followed by equivalent root-level
files. Missing files return the full dbx-tools default context. Malformed
files fail validation. Use `loadBrandContextFile(path)` for an explicit file and
`resolveBrandAssetPath(path, asset)` for relative asset references.

## Resolve configuration

Declare each option once in a Zod object schema, then resolve it:

```ts
import { configUtils } from "@dbx-tools/core";
import { positiveIntSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

const TunnelSchema = z.object({
  publicDomain: z.string().trim().min(1).optional(),
  timeoutMs: positiveIntSchema.default(30_000),
  allow: z.array(z.string()).default([]).meta({ env: "AUTH_ALLOW", merge: "union" }),
});

const tunnel = configUtils.resolveOpts(TunnelSchema, explicit, { prefix: "TUNNEL" });
```

Each field takes the caller's explicit value first (blank text counts as
absent), then the first configured value, then the schema's `.default()` or
`.catch()`. `.meta({ env })` sets exact names in order; other fields use the
field key's exact, uppercase, and `UPPER_SNAKE` forms. Both expand through the
scope and prefix rules below. Configuration text is coerced to the field's
type: booleans through `toBoolean`, numbers through `toNumber`, lists through
`parseList`, and objects through JSON. An invalid value throws an error that
names the field, key, and source without the value. Declare `.catch(default)`
on fields that should fall back instead. List fields with
`.meta({ merge: "union" })` combine the explicit value with the first
configured source.

Lookups stay lazy per field, so an earlier answer never triggers bundle
validation. Use `resolveOptsAsync()` when the sources include Databricks
Secrets. `resolveOptField()` resolves one field without validation, as
`@dbx-tools/cli-args` does for help defaults. For one-off values, `text()`,
`textAsync()`, `resolveValue()`, and `name()` remain available.

Resolution is lazy and follows constant `data`, process env, `.env`, Databricks
bundle configuration, then `app.yaml` / `app.yml` env values. The default
`DBX_TOOLS` scope and an optional capability prefix produce names such as
`DBX_TOOLS_TUNNEL_PUBLIC_DOMAIN`, then
`TUNNEL_PUBLIC_DOMAIN`, then `PUBLIC_DOMAIN`. `.env.production` and `.env.prod`
are checked before `.env` when `NODE_ENV=production`. Development uses
`.env.development` and `.env.dev`.

Pass one config map or an array of maps through `data`. The first matching value
wins before environment lookup by default. When a custom `sources` order omits
`config`, passed data is still read and is appended last. This lets a caller put
env first without accidentally discarding its fallback config:

```ts
const endpoint = config.resolveValue("lakebaseEndpoint", {
  data: { LAKEBASE_ENDPOINT: flags.endpoint },
  sources: ["env", "dotenv", "bundle", "app"],
});
```

### Read Databricks Secrets

Secrets are excluded from the defaults unless `secretScope` is supplied, which
appends secrets after normal configuration fallbacks. Use `sources: "secret"` for
secret-only lookup. An explicit `sources` list controls the exact precedence:
`["secret", "env"]` tries secrets first; `["env", "secret"]` tries env first.
Supplying `secretScope` does not insert secrets into an explicit source selection.
As with other custom lists, omitted `config` is appended when `data` is supplied.

Secret reads use the async API. Ordinary synchronous configuration APIs remain
unchanged and throw if lookup reaches a secret source that needs an async read.

```ts
const signingKey = await configUtils.resolveValueAsync("SIGNING_KEY", {
  secretScope: "shared-secrets",
});
const sharedKey = await configUtils.resolveValueAsync("signing.key", {
  sources: "secret",
  scope: [],
});
```

The Databricks scope comes from explicit `secretScope`, then
`DBX_TOOLS_CONFIG_SECRET_SCOPE` / `CONFIG_SECRET_SCOPE` through normal config
lookup, including file/data fallbacks, without recursing into secrets.
The final fallback is `projectUtils.name(cwd)`, tokenized, lowercased,
and joined with dashes: `@Acme/CustomerApp` becomes `acme-customer-app`.
Each normal scope/prefix candidate is tried as a
key within that Databricks scope, so `DBX_TOOLS_SIGNING_KEY` precedes
`SIGNING_KEY`. Set `scope: []` to omit the configuration namespace.
Dots remain literal in key names; they do not select a different scope.
Scope and key names are lowercased for lookup and deduplicated
case-insensitively. Secret values retain their case.

The source lazily loads the optional `@dbx-tools/auth` peer and uses its
`createAuthClient()` and `headers()` APIs with native fetch. Authentication
uses that package's existing environment, profile, and deployed App behavior;
the secret reader does not invoke the Databricks CLI. The selected principal
needs `READ` on the scope. OAuth scopes are distinct from secret scopes and
configuration key namespaces.

If the optional auth package is absent or cannot load, lookup warns once per process and
continues to later sources. Invalid scope names, missing scopes/keys, and empty
values are also misses. Unavailable credentials, denied access, offline/timeout
failures, and unsuccessful HTTP responses also fall through to later sources.
Each candidate read accepts only HTTP 200 with a non-empty body. Redirects are
rejected and treated as unavailable. Malformed non-empty HTTP 200 responses throw
sanitized errors. Secret bytes must decode as UTF-8 and use normal configuration
whitespace rules.

Secret values are not cached, logged, or persisted. Ordinary configuration
lookup does not load the optional peer or make secret requests.

### Local configuration files

`resolveValue()` tries the exact, uppercase, and tokenized-uppercase forms from
`environmentKeys()` in `@dbx-tools/shared-core` before applying normal scope and
prefix expansion.

Bundle lookup runs `databricks bundle validate --output json` only after earlier
sources miss. It reads literal values from the single App's `config.env`, accepts
usable partial JSON from a failed validation, and honors the active Databricks
profile. Parsed dotenv records are cached by file path. Parsed bundle output is
cached by bundle path plus profile. App YAML lookup runs only if the bundle did
not resolve the key and reads `env[].value` entries. Bundle `value_from` and App
YAML `valueFrom` references resolve supported fields from their named
`sql_warehouse`, `genie_space`, or `postgres` resource.

Config-file discovery and parsed results are single-attempt per source key:
found paths, missing files, empty records, invalid records, and `undefined`
results all cache. Root bundle `variables` are not a config source. They are
authoring inputs interpolated into the bundle's targets, resources, and paths,
so reading one as a process setting resolves names the deployed App never sees.
Reference a variable from `config.env` to make it one.

Bundle lookup is not coupled to AppKit installation or execution context. If
earlier sources miss during local development, the configured working directory
contains a bundle, and bundle reads are enabled, validation runs. This keeps
pre-boot callers such as `@dbx-tools/appkit` auto-configuration on the same
deterministic path as CLIs and ordinary Node consumers.

Deployed Apps skip dotenv, bundle, and app YAML lookup after
`environmentUtils.isDatabricksAppEnv()` from `@dbx-tools/shared-core` recognizes
the required App name, HTTP(S) host, and valid port, or the Apps container source
tree. Set `DBX_TOOLS_DATABRICKS_APP_ENV=true` or `false` to force that result.
Unrecognized values leave automatic detection in place.

`DBX_TOOLS_CONFIG_DOTENV`, `DBX_TOOLS_CONFIG_BUNDLE`, and
`DBX_TOOLS_CONFIG_APP` independently force those file sources on or off. A
recognized boolean takes precedence over App
runtime detection, so `true` can enable a local source inside an App and `false`
can suppress it during local development. Absent or unrecognized values keep
the default: read files outside an App and skip them inside one. Bundle reads
also default off when `NODE_ENV=production`. Set
`DBX_TOOLS_CONFIG_BUNDLE=true` to opt into bundle validation there.

`configUtils.ENV_ONLY` disables file fallbacks and the scope for exact
environment reads. `getBundlePath()` reads one value from already-parsed bundle
data.

## Discover bundle App resources

```ts
import { bundle } from "@dbx-tools/core";

for await (const resource of bundle.appResources(projectRoot, cwd)) {
  consume(resource);
}
```

`appResources()` returns an async generator. It checks bundle files in the
optional working directory's ancestor chain first, then traverses the project
boundary with Node's asynchronous native filesystem APIs. It yields each `resources.apps` entry from
`databricks bundle validate --output json`, so includes, targets, variables,
and relative source paths are resolved by the Databricks CLI. It does not
require `app.yml` or `app.yaml`. Each resource includes its App `config` and the
complete resolved bundle `data`.

A failed validation that still returns partial App resources attaches
`bundleFailure` to those resources. Failed bundles with no App resources yield
nothing. Missing, invalid, or out-of-bound project paths also yield nothing.
Malformed successful CLI output throws while the generator is consumed.

## Run commands

```ts
import { exec } from "@dbx-tools/core";

const result = await exec.spawn("git", ["status", "--short"], {
  stdout: "capture",
  stderr: "capture",
});

if (result.exitCode !== 0) {
  throw new Error(result.stderr);
}
```

`exec.spawn()` supports inherited, piped, ignored, captured, and line-callback
stdio. It accepts string stdin and abort signals, making it useful for CLIs and
watch tasks. The returned live child is also awaitable and exposes a memoized
`shutdown()` method that asks the operating system to terminate its process
tree, waits 8 seconds, then force-kills survivors and polls for 4 more seconds.
Callers may override those timeouts but not the platform signal policy. Parent
termination signals are forwarded through one process-global trap unless
`forwardTerminationSignals: false` is set. Subscribe with
`exec.onParentTerminationSignal` instead of adding another `process` listener.
Extra listeners change whether that trap re-raises the signal after children
exit.

For a supervisor's emergency shutdown, `exec.shutdownChildProcesses()` stops
the current process's descendants, including detached children, using the same
process snapshots and termination policy. A zero `terminateTimeout` skips the
graceful phase and escalates shutdowns already in progress, retaining their
process identities even after a child's parent exits.
`exec.onParentExit(callback)` observes launcher death without
keeping the caller alive; its return value removes the observer. Neither API
uses persisted PIDs or provides cleanup after the supervisor itself receives
`SIGKILL`.

When an executable is missing, `spawn()` and `spawnSync()` return
`exec.COMMAND_NOT_FOUND_EXIT_CODE` (`127`) unless `check: true` is set. With
`check: true`, they throw like any other non-zero exit.

Prefer `spawn()` over ad hoc `child_process` calls when command output needs to
be captured, streamed line-by-line, or aborted consistently from higher-level
tooling.

## Run synchronously

```ts
const rev = exec
  .spawnSync("git", ["rev-parse", "HEAD"], {
    stdout: "capture",
  })
  .stdout.trim();
```

Use `spawnSync()` during projen synthesis or config discovery where async
control flow is not available. Synchronous children remain in the parent's
process group so terminal signals reach both processes. JavaScript signal traps
cannot run while the parent is blocked in `spawnSync()`.

## Split shell-like commands

```ts
const argv = exec.shlex('pnpm exec prettier --write "README.md"');
```

`shlex()` is a small parser for command strings that need to become argv arrays.
Prefer explicit argv arrays when possible.

## Serialize work across threads

```ts
import { processLock } from "@dbx-tools/core";

await processLock.withProcessLock(["cache", name], async () => {
  if (!(await exists(name))) await build(name);
});
```

`withProcessLock()` runs the callback while holding the named lock, releasing it
when the callback settles. Callers sharing a key are serialized. Distinct keys
run concurrently. The key is any value with a stable identity, such as a string,
an `["invoice", id]` tuple, or a config object. `object.toStableKey`
canonicalizes it, so structure counts: `["invoice", 7]` and `"invoice_7"` are
different locks.

Use it instead of a module-level promise chain when worker threads are involved.
A promise chain only serializes the thread it lives on, so a worker pool runs one
callback per thread. The coordinator here is shared, so the key admits one
callback for the whole process.

Workers opt in when they are constructed:

```ts
import { Worker } from "node:worker_threads";

new Worker(url, processLock.processLockWorkerOptions({ workerData: { tenant } }));
```

That preserves your own `workerData` and `transferList`, and lets the worker
lock during module initialization. For a worker you did not construct, call
`attachProcessLock(worker)` and have the worker `await processLockAttached()`
first. The port arrives by message, so it is not available as early.

A thread that exits while holding a lock releases it, so a crashed worker cannot
hold a key indefinitely. Locks are held only as long as the callback runs, and
an idle lock never keeps the process from exiting.

The lock scope is the threads of one process. `withProcessLock` shares nothing
with a second `node` invocation or another replica. When the critical section
spans a deployment, use [@dbx-tools/postgres](../postgres)'s `withAdvisoryLock`,
which puts the arbiter in PostgreSQL where every replica can see it.

## Serialize work across processes

```ts
import { fileLock } from "@dbx-tools/core";

await fileLock.withFileLock(["cache", name], async () => {
  if (!(await exists(name))) await build(name);
});
```

`withFileLock()` serializes processes on the same machine or shared filesystem.
[loqkit](https://github.com/regbo/lfp-common/tree/main/packages/js/loqkit) provides
the lock: Bun and Node share its polling file protocol, with heartbeats and
stale-lock reclamation. Set `timeout` in milliseconds to throw instead of waiting
indefinitely. Processes sharing a key must use the same writable, absolute
`lockDirectory`. `LOQKIT_LOCK_DIR` sets the default directory. Native `flock`
stays disabled during the rolling upgrade from loqkit 1.1.1.

Releases through 0.11.106 used a different lock file. Stop processes running
those releases, including installed services, before starting a newer one against
the same state, because the two do not wait for each other.

Use `processLock.withProcessLock()` when only threads in one process compete,
`fileLock.withFileLock()` when local processes compete, and Postgres advisory
locks when multiple app replicas need one arbiter.

## Discover project roots

```ts
import { projectUtils } from "@dbx-tools/core";

const root = projectUtils.root();
const name = projectUtils.name();
const origins = [...projectUtils.resolveProjectRoots(process.cwd())];
const cwd = projectUtils.resolveWorkingDirectory("");
```

`projectUtils.root()` checks npm/pnpm workspace roots, git top-level, and cwd.
`projectUtils.name()` prefers package metadata, then git remote name, then directory
basename. `projectUtils.resolveWorkingDirectory()` normalizes blank, null, omitted,
relative, and absolute cwd values for cache decisions. Project subprocess probes
share a command/argument result cache only when that resolved path is the live
process cwd. Another directory runs directly. Empty command results are
cached too.

## Resolve npm dependencies

```ts
import { readFile } from "node:fs/promises";

import { json } from "@dbx-tools/shared-core";
import { dependencyResolver } from "@dbx-tools/core";

const manifest = json.parseRecord(await readFile("package.json", "utf8"));
if (!manifest) throw new Error("package.json is not a JSON object");
const missing = await dependencyResolver.missingDependencies(manifest);
const leftpad = await dependencyResolver.resolveVersion({ name: "leftpad", range: "^1.0.0" });
const also = await dependencyResolver.resolveVersion("leftpad@^1.0.0");
const resolved = await dependencyResolver.resolveDependencies({
  dependencies: {
    leftpad: "^1.0.0",
    typescript: { version: "5.8.3" },
  },
});
```

`missingDependencies()` walks declared registry specifiers and each reachable
packument `dependencies` map through HTTP GETs. `resolveVersion()` accepts a
package name, `name@version` / `name@range`, a second specifier string, or
`{ name, version?, range? }` (`semver` is an alias for `version`). An exact
version that exists is unchanged, and a range is kept when a published version
satisfies it.

`resolveDependencies()` copies the record and pins unavailable registry
packages, or their parents, until that graph is complete. No installer is
invoked. Dependency maps may use raw strings or the same structured objects.
Each returned map entry is `{ name, version, range? }`. The input object is
unchanged. Workspace, catalog, file, and git specifiers are left alone. Use
this when a mirror or delayed proxy 404s versions that public npm already has.

## Modules

- `exec` - async/sync process spawning, stdio handling, abort wiring, and shlex.
- `bin` - executable download, local `file://` copy, optional archive
  extraction, selection, and atomic installation. URL thunks receive `{ tempDir }`
  after the install lock.
- `bundle` - asynchronous streaming of CLI-resolved Databricks bundle App resources.
- `project` - cwd normalization, root discovery, project naming, git-remote
  parsing, and memoized npm registry resolution (env, npmrc, bunfig, pnpm yaml,
  then public npm).
- `dependencyResolver` - HTTP packument missing-graph walk, single-package
  version resolution, and resolvable `{ name, version, range? }` maps from a
  parsed `package.json`. `registryUrl` defaults to `projectUtils.npmRegistry()`.
- `file` - best-effort stat and parsed-record caching by caller-defined source key.
- `brand` - YAML/JSON discovery, parsing, validation, and asset path resolution.
- `config` - scoped environment, dotenv, and validated Databricks bundle lookup,
  including runtime detection and typed coercion helpers.
- `fileLock` - portable cross-process lock directories shared by Bun and Node,
  with an explicit `flock` option.
- `processLock` - keyed mutual exclusion across the main thread and its workers,
  with worker wiring (`processLockWorkerOptions`, `attachProcessLock`,
  `processLockAttached`).
