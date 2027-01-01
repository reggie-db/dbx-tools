# @dbx-tools/cli

Use `dbx` to authenticate with Databricks, connect local PostgreSQL tools to
Lakebase, expose workspace models to local clients, run graph memory, and share
an application through an access-controlled public URL.

## Install and connect

```sh
bun add --global @dbx-tools/cli
```

The CLI installs only a small bootstrap runtime. Each command installs the
packages it needs the first time it runs, so `bunx @dbx-tools/cli brand --help`
and the global install behave the same way. Packages come from the configured
npm registry into this package's own `node_modules`, with `@dbx-tools/*`
packages at the CLI's exact version and third-party packages at the range its
manifest declares. Later runs reuse them without contacting the registry. A
newer CLI version reinstalls only the packages whose version no longer matches.

Commands that install packages run under Bun. The `dbx` launcher may start under
Node, for example after an npm install, and switches to Bun by itself. Bun must
be on your `PATH`.

Concurrent invocations install once. `dbx update` and `dbx --help` need no
additional packages. The service-installing commands compile their binaries
after their packages are installed, so installed services do not install
anything at startup.

`dbx-tools` is an alias for `dbx`. Authentication and a configured Databricks
profile are resolved automatically. Examples that use `MY-PROFILE` show an
explicit override.

For `dbx auth`, a selected profile supplies its host and credentials together.
Ambient `DATABRICKS_*` credential values do not override that profile. Without a
selected profile, the auth package resolves ambient credentials normally.

Operational failures print a concise message without an internal stack trace.
Set `LOG_LEVEL=debug` when rerunning a command to include a cleaned stack trace.

## Update the global CLI

```sh
dbx update
dbx update --version 0.11.83
```

The command installs `@dbx-tools/cli` globally through the configured corporate
npm registry, even when run inside a workspace, and does not change workspace
dependencies. Each command picks up the new installation the next time it runs.

## Export a brand package

```sh
dbx brand "A neighborhood coffee company for morning commuters"
```

The command researches the broader web for brand facts and design direction,
then visits matching iOS App Store and Google Play pages for supplemental
visual references. It uses the downloaded icons and screenshots during
multimodal synthesis without treating the mobile designs as the full brand.
Plain status lines report web searches, store-page reads, image review, source
fetches, and synthesis as they happen.

By default, the command creates a unique operating-system temporary directory
and prints its paths when generation completes. The directory contains:

- `brand.yaml`, compatible with the shared dbx-tools brand context.
- `brand-package.json`, with source provenance and visual-reference metadata.
- `showcase.html`, a self-contained responsive brand presentation with desktop
  and mobile website mockups.
- `references/ios/` and `references/android/`, with the mobile images used for
  visual research.

For a persistent package with known brand coordinates:

```sh
dbx brand "Retail analytics for store operators" \
  --name "Acme Retail" \
  --website https://acme.example \
  --output branding/acme-retail
```

## Build a slide deck

```sh
dbx slides "A 12 slide plan for Acme's store launch" --profile <name> \
  --brand ./acme --file plan.md --export pptx --output ./acme-deck
```

The command builds the deck on this computer and prints where the slide images, contact
sheet and exports are. `--brand` takes the directory `dbx brand` wrote. Without it the
builder researches the brand first. A deck takes several minutes.

## Serve models to local tools

```sh
dbx model-gateway \
  --profile PRIMARY-PROFILE \
  --profile FALLBACK-PROFILE \
  --listen tcp://127.0.0.1:4000
```

Repeated profiles form an ordered failover list. A request tries the profiles
that advertise the selected model in declaration order. An HTTP 429 cools down
that workspace and model id, and the gateway returns to the first profile after
the retry interval expires. The
[model gateway guide](../../node/model-gateway) describes routing,
AI Decide, and failover.

Point an OpenAI-compatible client at
[http://127.0.0.1:4000/v1](http://127.0.0.1:4000/v1). The generated
command reference includes all gateway and desktop-service options.

Every request needs the gateway bearer token, including requests from the same
machine. The gateway creates it in `~/.dbx-tools/model-gateway/token` on first
use. Print it with `dbx model-gateway token` and set it as the client's API key.
Pass `--allow-loopback` only when local clients cannot send a token.

Requests may omit `model` to select the best available chat endpoint. Clients
can select a catalog tier per request with the `x-dbx-tools-model-tier`
header.

Run the gateway in the foreground for one terminal session. Install its
current-user service when local tools need the endpoint after the terminal
closes:

```sh
dbx model-gateway service install
dbx model-gateway service status
```

Use [@dbx-tools/model-runtime](../../node/model-runtime) in applications that
need model inference without an HTTP listener.

## Run Genie Code

`dbx genie` runs the Databricks Genie Code CLI with dbx-tools model discovery,
authentication, and configuration. It removes the setup steps normally required
before the first non-interactive Genie command:

- No Genie onboarding or separate `genie` initialization.
- No Genie configuration profile to create or pass.
- No manual provider URL, token command, workspace header, or `config.toml`.
- No explicit profile selection when dbx-tools discovers a configured
  Databricks profile.
- No restriction to Genie Code's default model. Select any compatible model
  available in the workspace, including GPT, Grok, Claude, Gemini, and custom
  serving endpoints.

With no model selection, dbx-tools chooses the best available tool-capable chat
model. Selection accepts a fuzzy or exact endpoint name or a catalog tier:

```sh
dbx genie
dbx genie --model-tier fast
dbx genie --profile MY-PROFILE --model databricks-gpt-5-6-sol
```

`dbx-genie` is the equivalent installed binary:

```sh
dbx-genie --model gpt
```

The command installs the pinned Genie Code package under `~/.dbx-tools` and
creates one persistent home per exact Databricks profile. Models share that
home's conversation state and project trust, while each invocation receives a
model-specific overlay with an independent local gateway port and credential.

Unknown flags, prompts, and extra arguments are forwarded to Genie Code:

```sh
dbx genie --model gpt "Summarize the changes since the latest release."
dbx genie --model claude -- exec --ephemeral "Review this repository."
```

Select `ai-decide-auto` to let AI Decide choose a concrete workspace model for
each request. Tier-specific AI Decide IDs restrict selection to a catalog tier:

```sh
dbx genie --model ai-decide-auto
```

Use `--` only when a wrapper option such as `--model` must be sent to Genie
instead of being consumed by `dbx genie`.

## Connect to Lakebase

```sh
dbx lakebase-proxy --profile MY-PROFILE --listen tcp://127.0.0.1:5432
```

Connect your PostgreSQL client to the loopback listener. The command reference
includes target selection, connection URLs, and service commands.

## Add memory or share an app

```sh
dbx graphiti --profile MY-PROFILE
dbx tunnel --allow example.com -- bun src/server.ts
```

`graphiti` provides graph memory for agents. `tunnel` adds a public URL with
passwordless access to an existing process.

### Expose an existing port

```sh
dbx tunnel http 6767 --subdomain my-app --portr-server apps.example.com --allow example.com
```

The upstream can be any local HTTP or WebSocket application. The CLI starts
its own proxy and tunnel client without booting AppKit, starting the upstream,
or requesting Databricks credentials. It protects all upstream paths and
returns HTTP 502 while the upstream is offline. Restarting the upstream does
not unregister the public route.

The proxy preserves the public Host and Origin by default, while forwarding
the configured public route's hostname, scheme, and port in
`x-forwarded-host`, `x-forwarded-proto`, and `x-forwarded-port`. HTTP requests and
WebSocket upgrades use the same metadata, so an HTTPS route remains HTTPS even
when the local connection is plain HTTP. Client-supplied forwarded values cannot
override it. `x-forwarded-for` describes the immediate socket peer, not a verified
internet client IP.

For development servers such as Vite that reject the public Host, opt into
rewriting Host and same-origin Origin to loopback:

```sh
dbx tunnel http 5173 --subdomain my-app --rewrite-upstream-host --allow example.com
```

### Keep multiple Portr routes registered

Point the CLI at a private SQLite file or PostgreSQL URL. Inspect or start a
single saved route by selecting its subdomain:

```sh
dbx tunnel status --route-store "$HOME/.local/share/dbx.tools/tunnels/routes.sqlite" --subdomain my-app
dbx tunnel --route-store "$HOME/.local/share/dbx.tools/tunnels/routes.sqlite" --subdomain my-app
```

To keep multiple routes registered independently of their upstream apps, run
one long-lived service and add or remove routes from another terminal:

```sh
dbx tunnel serve --route-store "$HOME/.local/share/dbx.tools/tunnels/routes.sqlite" --portr-server apps.example.com --allow example.com
dbx tunnel register my-app 8686 --route-store "$HOME/.local/share/dbx.tools/tunnels/routes.sqlite"
dbx tunnel unregister my-app --route-store "$HOME/.local/share/dbx.tools/tunnels/routes.sqlite"
```

Use `dbx tunnel register review 8686 --route-store <path> --restrict-to 'a@example.com,b@example.com'`
to limit a route to specific email addresses. This list replaces shared and environment
allow lists for that route. It accepts exact addresses, domains, globs, or slash-delimited
regular expressions. Restricted routes require a user session and disallow machine JWT
access. Re-registering a route preserves its restrictions unless you replace the list.
Unregister the route to remove its policy.

The foreground service polls the route store and supervises one Portr
client per saved route. Changing a registration restarts the clients;
upstream restarts do not. It retries failed starts and dropped registrations.
Only one service can own a given route store on the same machine. Saved routes
must share a Portr server, SSH endpoint, and token. The multi-route service is
Portr-only; individual tunnels also support FRP.

Standalone authentication uses SQLite and a private signing-key file beside
the authentication database, so sessions survive proxy restarts. A PostgreSQL
route store stores registrations, not authentication sessions. Standalone mode
does not discover an AppKit Lakebase pool; explicit Lakebase authentication
storage requires the in-process plugin. The passwordless gate needs SMTP
delivery. Portr registration also requires `PORTR_TOKEN`, including when the
gate is disabled.

The route store holds the local app port, optional public domain, Portr server,
and authentication allow-list. Supply `PORTR_TOKEN` from the environment or a
secret manager, never from the route database. Keep the SQLite directory private (0700)
and file private (0600), or restrict PostgreSQL access to the local operator.
`status` reports whether a token is configured without printing it. A configured
route store does not require a saved subdomain for a direct port or FRP tunnel.

Programmatic callers can validate route registrations and storage configuration
with `TunnelRouteSchema` and `TunnelStoreConfigSchema` from
`@dbx-tools/tunnel/standalone`. `TunnelOptionsSchema` reuses the authentication and
transport schemas; `ResolvedTunnelOptionsSchema` validates resolved settings.
The exported contract types are inferred from those schemas.

### Use an existing Azure FRP endpoint

```sh
dbx tunnel http 5173 --transport frp --frp-public-domain tunnel.example.com --frp-path / --allow example.com
```

The CLI uses the existing FRP resolver, installer, path proxy, and supervisor.
Existing WSS control endpoints, authentication tokens, and path-prefix settings
remain valid. For a path-based deployment, the edge must also route the absolute
`/api/email/auth` endpoints to this listener for passwordless sign-in; use a
dedicated root-path host when that routing is unavailable. Applications with
root-relative asset URLs also need their own base-path configuration.

### Keep the AppKit plugin

AppKit apps can continue using the in-process tunnel interceptor and auth-gate
plugin. The plugin and standalone CLI share transport, authentication, and
supervision implementations in `@dbx-tools/tunnel`; the CLI does not create an
AppKit application. Use the external CLI when the tunnel should outlive the
application process.

## Export AppKit configuration

```sh
eval "$(dbx appkit env --quiet)"
```

Use the resolved AppKit environment before starting another process.

## Bootstrap a workspace

```sh
dbx dev sync
```

In an empty folder, this creates and initializes a Bun/Projen workspace. In a
cloned workspace, it installs missing tooling before running the requested task.
Arguments after `dev` are forwarded to Projen.

Once the workspace is initialized, use its tasks directly:

```sh
bun run sync
bun run barrels
```

See [@dbx-tools/projen](../../../../projen) for workspace configuration and
generation.

## Use a command's runtime from Node

Each command is a thin parser over a package you can import directly:

| Command          | Package entrypoint                                                        |
| ---------------- | ------------------------------------------------------------------------- |
| `appkit env`     | [`@dbx-tools/appkit/auto-configure`](../../node/appkit)                   |
| `auth`           | [`@dbx-tools/auth`](../../node/auth)                                      |
| `auth-proxy`     | [`@dbx-tools/auth-fetch/server`](../../node/auth-fetch)                   |
| `brand`          | [`@dbx-tools/appkit-generator/brand-export`](../../node/appkit-generator) |
| `genie`          | [`@dbx-tools/genie-code`](../../node/genie-code)                          |
| `graphiti`       | [`@dbx-tools/appkit-memory/graphiti`](../../node/appkit-memory)           |
| `lakebase-proxy` | [`@dbx-tools/lakebase/proxy`](../../node/lakebase)                        |
| `model-gateway`  | [`@dbx-tools/model-gateway`](../../node/model-gateway)                    |
| `slides`         | [`@dbx-tools/appkit-slides/deck-build`](../../node/appkit-slides)         |
| `tunnel`         | [`@dbx-tools/tunnel/standalone`](../../node/tunnel)                       |

To embed a command's Commander parser instead, import `buildProgram` from the
matching `@dbx-tools/cli` subpath, such as `@dbx-tools/cli/tunnel`.

<!-- cli-reference:start -->

## Command reference

### `dbx`

Databricks developer tools: workspace lifecycle, AppKit env, auth, brand generation, tunnels, and local proxies

```sh
dbx [command]
```

#### Commands

| Command                          | Description                                                                        |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| `projen [projenArgs...]`         | Bootstrap or repair a dbx-tools workspace, then forward to projen                  |
| `update [options]`               | Upgrade the globally installed dbx CLI                                             |
| `dev [options] [command...]`     | Discover local packages, link a backend Bun command, and supervise changes         |
| `appkit`                         | AppKit helpers: resolve the environment an AppKit app would start with.            |
| `auth [options]`                 | Authenticate to Databricks with user or machine OAuth                              |
| `brand [options] <prompt>`       | Research a brand brief and export brand.yaml with web and mobile visual references |
| `slides [options] <request>`     | Build a branded slide deck from a request                                          |
| `tunnel [options] [command...]`  | Expose a local HTTP port or command through a public tunnel and passwordless auth  |
| `lakebase-proxy [options]`       | Run a loopback PostgreSQL proxy for Databricks Lakebase                            |
| `auth-proxy [options]`           | Run a local proxy that adds Databricks credentials to upstream requests            |
| `model-gateway [options]`        | Run or manage the Databricks model gateway HTTP proxy                              |
| `model-local [options]`          | Install and serve local Ollama models                                              |
| `genie [options] [genieArgs...]` | Run Genie Code through an authenticated local Databricks model gateway             |
| `graphiti [options]`             | Run Graphiti or manage its current-user desktop service                            |

### `dbx projen`

Bootstrap or repair a dbx-tools workspace, then forward to projen

```sh
dbx projen [projenArgs...]
```

#### Arguments

| Argument     | Description                                 |
| ------------ | ------------------------------------------- |
| `projenArgs` | Projen task and arguments, for example sync |

### `dbx update`

Upgrade the globally installed dbx CLI

```sh
dbx update [options]
```

#### Options

| Option              | Description                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `--version <value>` | Version or dist-tag of the globally installed @dbx-tools/cli package. (default: "latest", env: UPDATE_VERSION) |

### `dbx dev`

Discover local packages, link a backend Bun command, and supervise changes

```sh
dbx dev [options] [packages] -- <actual command...>
```

#### Arguments

| Argument  | Description                                      |
| --------- | ------------------------------------------------ |
| `command` | actual command and arguments, specified after -- |

#### Options

| Option                               | Description                                                                                                                                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--link`                             | Preload exact local package mappings into the backend Bun command (default: false, env: DEV_LINK)                                                                                            |
| `--no-link`                          | Disable preload exact local package mappings into the backend bun command                                                                                                                    |
| `--watch`                            | Restart the command after relevant workspace changes (default: false, env: DEV_WATCH)                                                                                                        |
| `--no-watch`                         | Disable restart the command after relevant workspace changes                                                                                                                                 |
| `--link-root <value>`                | Root directory to scan; repeat to scan multiple roots; defaults to the home directory (env: DEV_PACKAGE_ROOT)                                                                                |
| `--link-include <value>`             | Manifest-path glob to include after ignored directories are pruned; repeatable (default: [], env: DEV_PACKAGE_INCLUDE)                                                                       |
| `--link-exclude <value>`             | Additional manifest-path or directory glob to exclude; repeatable (default: [], env: DEV_PACKAGE_EXCLUDE)                                                                                    |
| `--link-default-ignores`             | Enable the default package discovery ignore profile (default: true, env: DEV_PACKAGE_DEFAULT_IGNORES)                                                                                        |
| `--no-link-default-ignores`          | Disable enable the default package discovery ignore profile                                                                                                                                  |
| `--link-ignore-dependencies`         | Ignore dependency directories such as node_modules and virtual environments (env: DEV_PACKAGE_IGNORE_DEPENDENCIES)                                                                           |
| `--no-link-ignore-dependencies`      | Disable ignore dependency directories such as node_modules and virtual environments                                                                                                          |
| `--link-ignore-build-outputs`        | Ignore generated outputs, caches, coverage, and build directories (env: DEV_PACKAGE_IGNORE_BUILD_OUTPUTS)                                                                                    |
| `--no-link-ignore-build-outputs`     | Disable ignore generated outputs, caches, coverage, and build directories                                                                                                                    |
| `--link-ignore-system-data`          | Ignore operating-system metadata and application-data directories (env: DEV_PACKAGE_IGNORE_SYSTEM_DATA)                                                                                      |
| `--no-link-ignore-system-data`       | Disable ignore operating-system metadata and application-data directories                                                                                                                    |
| `--link-ignore-hidden-paths`         | Ignore dot-prefixed files and directories (env: DEV_PACKAGE_IGNORE_HIDDEN_PATHS)                                                                                                             |
| `--no-link-ignore-hidden-paths`      | Disable ignore dot-prefixed files and directories                                                                                                                                            |
| `--link-ignore-temporary-paths`      | Ignore temporary and scratch directories (env: DEV_PACKAGE_IGNORE_TEMPORARY_PATHS)                                                                                                           |
| `--no-link-ignore-temporary-paths`   | Disable ignore temporary and scratch directories                                                                                                                                             |
| `--link-ignore-tests`                | Ignore test directories and test-named files (env: DEV_PACKAGE_IGNORE_TESTS)                                                                                                                 |
| `--no-link-ignore-tests`             | Disable ignore test directories and test-named files                                                                                                                                         |
| `--link-respect-ignore`              | Honor .gitignore, .ignore, and .rgignore files during discovery (default: false, env: DEV_PACKAGE_RESPECT_IGNORE)                                                                            |
| `--no-link-respect-ignore`           | Disable honor .gitignore, .ignore, and .rgignore files during discovery                                                                                                                      |
| `--link-cache`                       | Read and update the persistent package discovery cache (default: true, env: DEV_PACKAGE_CACHE)                                                                                               |
| `--no-link-cache`                    | Disable read and update the persistent package discovery cache                                                                                                                               |
| `--link-cache-directory <value>`     | Directory containing settings-keyed package discovery snapshots; defaults to ~/.dbx-tools/dev/cache (env: DEV_PACKAGE_CACHE_DIRECTORY)                                                       |
| `--link-refresh-interval-ms <value>` | Milliseconds a checked cache snapshot remains fresh (default: 10000, env: DEV_PACKAGE_REFRESH_INTERVAL_MS)                                                                                   |
| `--link-force-refresh`               | Refresh even when the current cache snapshot is fresh (default: false, env: DEV_PACKAGE_FORCE_REFRESH)                                                                                       |
| `--no-link-force-refresh`            | Disable refresh even when the current cache snapshot is fresh                                                                                                                                |
| `--link-jobs <value>`                | Maximum concurrent package manifest reads; defaults to min(32, max(4, cores * 4)) (env: DEV_PACKAGE_JOBS)                                                                                    |
| `--link-threads <value>`             | Ripgrep discovery worker threads; defaults to min(8, cores) (env: DEV_PACKAGE_THREADS)                                                                                                       |
| `--link-scan-timeout-ms <value>`     | Maximum milliseconds for filesystem discovery and manifest reads; defaults to clamp(60s, 30s + 5s * cores, 180s) (env: DEV_PACKAGE_SCAN_TIMEOUT_MS)                                          |
| `--link-lock-timeout-ms <value>`     | Maximum milliseconds to wait for another package-cache refresh; defaults to the scan timeout plus 30s (env: DEV_PACKAGE_LOCK_TIMEOUT_MS)                                                     |
| `--link-consumer-packages <value>`   | Package names whose exact exports must resolve from the consuming application (default: [], env: DEV_LINK_CONSUMER_PACKAGE)                                                                  |
| `--link-duplicate-policy <value>`    | How to handle duplicate local package names (choices: "warn", "error", default: "warn", env: DEV_LINK_DUPLICATE_POLICY)                                                                      |
| `--watch-debounce-ms <value>`        | Quiet period before restarting the command (default: 300, env: DEV_WATCH_DEBOUNCE_MS)                                                                                                        |
| `--watch-restart-key <value>`        | Interactive immediate-restart key (default: "r", env: DEV_WATCH_RESTART_KEY)                                                                                                                 |
| `--watch-pause`                      | Start with backend restarts held; UI updates stay live and pending changes are listed (default: false, env: DEV_WATCH_PAUSE)                                                                 |
| `--no-watch-pause`                   | Disable start with backend restarts held; ui updates stay live and pending changes are listed                                                                                                |
| `--watch-include <value>`            | Glob patterns to watch; replaces the default workspace-package directories (default: [], env: DEV_WATCH_INCLUDE)                                                                             |
| `--watch-exclude <value>`            | Glob patterns to ignore after the include set is chosen (default: [], env: DEV_WATCH_EXCLUDE)                                                                                                |
| `--watch-backend <value>`            | Additional directories to watch as backend input, including editor assets built by sidecars; appends to normal watch paths and still honors exclusions (default: [], env: DEV_WATCH_BACKEND) |
| `--watch-service <value>`            | Persistent service modules (`<module>[#export]`) started once and kept across backend restarts (default: [], env: DEV_WATCH_SERVICE)                                                         |

#### Commands

| Command              | Description                                |
| -------------------- | ------------------------------------------ |
| `packages [options]` | Inspect or refresh the local package index |

### `dbx dev packages`

Inspect or refresh the local package index

```sh
dbx dev packages [options]
```

#### Options

| Option                          | Description                                                                                                                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--root <value>`                | Root directory to scan; repeat to scan multiple roots; defaults to the home directory (env: DEV_PACKAGE_ROOT)                                       |
| `--include <value>`             | Manifest-path glob to include after ignored directories are pruned; repeatable (default: [], env: DEV_PACKAGE_INCLUDE)                              |
| `-e, --exclude <value>`         | Additional manifest-path or directory glob to exclude; repeatable (default: [], env: DEV_PACKAGE_EXCLUDE)                                           |
| `-d, --default-ignores`         | Enable the default package discovery ignore profile (default: true, env: DEV_PACKAGE_DEFAULT_IGNORES)                                               |
| `--no-default-ignores`          | Disable enable the default package discovery ignore profile                                                                                         |
| `--ignore-dependencies`         | Ignore dependency directories such as node_modules and virtual environments (env: DEV_PACKAGE_IGNORE_DEPENDENCIES)                                  |
| `--no-ignore-dependencies`      | Disable ignore dependency directories such as node_modules and virtual environments                                                                 |
| `--ignore-build-outputs`        | Ignore generated outputs, caches, coverage, and build directories (env: DEV_PACKAGE_IGNORE_BUILD_OUTPUTS)                                           |
| `--no-ignore-build-outputs`     | Disable ignore generated outputs, caches, coverage, and build directories                                                                           |
| `--ignore-system-data`          | Ignore operating-system metadata and application-data directories (env: DEV_PACKAGE_IGNORE_SYSTEM_DATA)                                             |
| `--no-ignore-system-data`       | Disable ignore operating-system metadata and application-data directories                                                                           |
| `--ignore-hidden-paths`         | Ignore dot-prefixed files and directories (env: DEV_PACKAGE_IGNORE_HIDDEN_PATHS)                                                                    |
| `--no-ignore-hidden-paths`      | Disable ignore dot-prefixed files and directories                                                                                                   |
| `--ignore-temporary-paths`      | Ignore temporary and scratch directories (env: DEV_PACKAGE_IGNORE_TEMPORARY_PATHS)                                                                  |
| `--no-ignore-temporary-paths`   | Disable ignore temporary and scratch directories                                                                                                    |
| `--ignore-tests`                | Ignore test directories and test-named files (env: DEV_PACKAGE_IGNORE_TESTS)                                                                        |
| `--no-ignore-tests`             | Disable ignore test directories and test-named files                                                                                                |
| `--respect-ignore`              | Honor .gitignore, .ignore, and .rgignore files during discovery (default: false, env: DEV_PACKAGE_RESPECT_IGNORE)                                   |
| `--no-respect-ignore`           | Disable honor .gitignore, .ignore, and .rgignore files during discovery                                                                             |
| `--cache`                       | Read and update the persistent package discovery cache (default: true, env: DEV_PACKAGE_CACHE)                                                      |
| `--no-cache`                    | Disable read and update the persistent package discovery cache                                                                                      |
| `--cache-directory <value>`     | Directory containing settings-keyed package discovery snapshots; defaults to ~/.dbx-tools/dev/cache (env: DEV_PACKAGE_CACHE_DIRECTORY)              |
| `--refresh-interval-ms <value>` | Milliseconds a checked cache snapshot remains fresh (default: 10000, env: DEV_PACKAGE_REFRESH_INTERVAL_MS)                                          |
| `-f, --force-refresh`           | Refresh even when the current cache snapshot is fresh (default: false, env: DEV_PACKAGE_FORCE_REFRESH)                                              |
| `--no-force-refresh`            | Disable refresh even when the current cache snapshot is fresh                                                                                       |
| `-j, --jobs <value>`            | Maximum concurrent package manifest reads; defaults to min(32, max(4, cores * 4)) (env: DEV_PACKAGE_JOBS)                                           |
| `-t, --threads <value>`         | Ripgrep discovery worker threads; defaults to min(8, cores) (env: DEV_PACKAGE_THREADS)                                                              |
| `-s, --scan-timeout-ms <value>` | Maximum milliseconds for filesystem discovery and manifest reads; defaults to clamp(60s, 30s + 5s * cores, 180s) (env: DEV_PACKAGE_SCAN_TIMEOUT_MS) |
| `-l, --lock-timeout-ms <value>` | Maximum milliseconds to wait for another package-cache refresh; defaults to the scan timeout plus 30s (env: DEV_PACKAGE_LOCK_TIMEOUT_MS)            |

### `dbx appkit`

AppKit helpers: resolve the environment an AppKit app would start with.

```sh
dbx appkit [command]
```

#### Commands

| Command         | Description                                            |
| --------------- | ------------------------------------------------------ |
| `env [options]` | Run AppKit auto-config and print new/changed env vars. |

### `dbx appkit env`

Run AppKit auto-config and print new/changed env vars.

```sh
dbx appkit env [options]
```

#### Options

| Option                 | Description                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `-f, --format <value>` | Output format: export, windows, or json. (choices: "export", "windows", "json", default: "export", env: FORMAT) |
| `-q, --quiet`          | Suppress auto-config log output. (default: false, env: QUIET)                                                   |
| `--no-quiet`           | Disable suppress auto-config log output.                                                                        |

### `dbx auth`

Authenticate to Databricks with user or machine OAuth

```sh
dbx auth [options] [command]
```

#### Options

| Option                            | Description                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--profile <value>`               | Databricks CLI profile. (env: DATABRICKS_CONFIG_PROFILE)                                                                                                                                                     |
| `-s, --scopes <value>`            | OAuth scopes. (default: [], env: SCOPES)                                                                                                                                                                     |
| `-t, --target <value>`            | OAuth target. (choices: "workspace", "account", "unified", env: TARGET)                                                                                                                                      |
| `--lock-timeout-ms <value>`       | Credential lock timeout in milliseconds. (default: 0, env: LOCK_TIMEOUT_MS)                                                                                                                                  |
| `--login-timeout-ms <value>`      | Browser login timeout in milliseconds. (default: 900000, env: LOGIN_TIMEOUT_MS)                                                                                                                              |
| `-r, --refresh-buffer-ms <value>` | Token refresh buffer in milliseconds. (default: 300000, env: REFRESH_BUFFER_MS)                                                                                                                              |
| `--prefer-auth-type <value>`      | Ordered auth types for ambient same-target profile selection; repeat or separate with commas. An empty list disables preference. (default: ["databricks-cli","oauth-m2m","pat"], env: AUTH_PREFER_AUTH_TYPE) |
| `--prefer-user-to-machine`        | Deprecated: false disables auth-type preference; use preferAuthType instead. (env: PREFER_USER_TO_MACHINE)                                                                                                   |
| `--no-prefer-user-to-machine`     | Disable deprecated: false disables auth-type preference; use preferauthtype instead.                                                                                                                         |

#### Commands

| Command           | Description                                            |
| ----------------- | ------------------------------------------------------ |
| `login`           | Force browser login and return an access token         |
| `token [options]` | Return a valid access token, logging in when needed    |
| `headers`         | Return current Databricks authentication headers       |
| `profile`         | Print the configured or automatically detected profile |
| `logout`          | Delete the stored credential for the selected profile  |
| `status`          | Show the resolved authentication client configuration  |

### `dbx auth login`

Force browser login and return an access token

```sh
dbx auth login
```

### `dbx auth token`

Return a valid access token, logging in when needed

```sh
dbx auth token [options]
```

#### Options

| Option               | Description                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `--force-refresh`    | Refresh the token before returning it. (default: false, env: FORCE_REFRESH)                                        |
| `--no-force-refresh` | Disable refresh the token before returning it.                                                                     |
| `-l, --login`        | Log in when credentials are missing or invalid. (default: true, env: LOGIN)                                        |
| `--no-login`         | Disable log in when credentials are missing or invalid.                                                            |
| `--format <value>`   | Output structured token metadata or only the access token. (choices: "json", "text", default: "json", env: FORMAT) |

### `dbx auth headers`

Return current Databricks authentication headers

```sh
dbx auth headers
```

### `dbx auth profile`

Print the configured or automatically detected profile

```sh
dbx auth profile
```

### `dbx auth logout`

Delete the stored credential for the selected profile

```sh
dbx auth logout
```

### `dbx auth status`

Show the resolved authentication client configuration

```sh
dbx auth status
```

### `dbx brand`

Research a brand brief and export brand.yaml with web and mobile visual references

```sh
dbx brand [options] <prompt>
```

#### Arguments

| Argument | Description                                          |
| -------- | ---------------------------------------------------- |
| `prompt` | brand, company, product, or design brief to research |

#### Options

| Option                        | Description                                                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `-p, --profile <value>`       | Databricks CLI profile. (env: DATABRICKS_CONFIG_PROFILE)                                                                                |
| `-n, --name <value>`          | Known canonical brand name. (env: NAME)                                                                                                 |
| `-w, --website <value>`       | Known official HTTPS website. (env: WEBSITE)                                                                                            |
| `-o, --output <value>`        | Persistent output directory for brand.yaml, showcase, provenance, and visual references. Omit for a temporary directory. (env: OUTPUT)  |
| `--model <value>`             | Optional Databricks model preference for brand synthesis. (env: MODEL)                                                                  |
| `--max-sources <value>`       | Maximum general web sources to read. (default: 4, env: MAX_SOURCES)                                                                     |
| `--source-max-length <value>` | Maximum characters retained from each source page. (default: 8000, env: SOURCE_MAX_LENGTH)                                              |
| `-e, --embed-fonts`           | Embed verified font faces whose license records permit embedding; other faces stay remote. (default: false, env: GENERATOR_EMBED_FONTS) |
| `--no-embed-fonts`            | Disable embed verified font faces whose license records permit embedding; other faces stay remote.                                      |
| `--showcase`                  | Responsive HTML brand presentation and website mockups. (default: true, env: SHOWCASE)                                                  |
| `--no-showcase`               | Disable responsive html brand presentation and website mockups.                                                                         |
| `-f, --force`                 | Replace files in an existing output directory. (default: false, env: FORCE)                                                             |
| `--no-force`                  | Disable replace files in an existing output directory.                                                                                  |

### `dbx slides`

Build a branded slide deck from a request

```sh
dbx slides [options] <request>
```

#### Arguments

| Argument  | Description                                                   |
| --------- | ------------------------------------------------------------- |
| `request` | what the deck should say, for whom, and how long it should be |

#### Options

| Option                     | Description                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `-p, --profile <value>`    | Databricks CLI profile. (env: DATABRICKS_CONFIG_PROFILE)                                                                             |
| `-b, --brand <value>`      | Brand to use: a brand-package.json from `dbx brand`, its directory, or a saved brand entry. Omit to research the brand. (env: BRAND) |
| `-f, --file <value>`       | Image, PDF or text file to build from. Repeat for more files. (default: [], env: FILE)                                               |
| `-o, --output <value>`     | Directory for the deck, its images and exports. Omit for a temporary directory. (env: OUTPUT)                                        |
| `-m, --model <value>`      | Model that builds the deck. Omit for the deck builder's defaults. (env: MODEL)                                                       |
| `-e, --export <value>`     | Also export the deck as PowerPoint or PDF. Needs Chrome or Chromium. (default: [], env: EXPORT)                                      |
| `-s, --slides-url <value>` | Use a slides server that is already running instead of starting one. (env: SLIDES_URL)                                               |

### `dbx tunnel`

Expose a local HTTP port or command through a public tunnel and passwordless auth

```sh
dbx tunnel [options] [command] [command...]
```

#### Arguments

| Argument  | Description                     |
| --------- | ------------------------------- |
| `command` | the command to wrap, after `--` |

#### Options

| Option                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-t, --transport <value>`        | Public tunnel transport. (choices: "portr", "frp", "both", env: TUNNEL_TRANSPORT)                                                                                                                                                                                                                                                                                                                                                                                            |
| `--public-domain <value>`        | Public tunnel domain. (env: TUNNEL_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--subdomain <value>`            | Portr subdomain. (env: SUBDOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--route-store <value>`          | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE)                                                                                                                                                                                                                                                                                                                                                                         |
| `--portr-token <value>`          | Portr token supplied by a secret manager or environment. (env: PORTR_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--portr-server <value>`         | Portr server supplied by a saved route store. (env: PORTR_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--port <value>`                 | Public listener port. (env: DATABRICKS_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--app-port <value>`             | Private wrapped application port. (env: TUNNEL_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--allow <value>`                | Email allow-list patterns. (env: TUNNEL_AUTH_ALLOW)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--subject <value>`              | Verification email subject. (env: TUNNEL_AUTH_SUBJECT)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--brand-name <value>`           | Verification email brand name. (env: TUNNEL_AUTH_BRAND_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `--passkeys`                     | Passkey sign-in and enrollment. (env: TUNNEL_AUTH_PASSKEYS)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--no-passkeys`                  | Disable passkey sign-in and enrollment.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--passkey-name-prefix <value>`  | Prefix for humanized tunnel passkey names. (env: TUNNEL_AUTH_PASSKEY_NAME_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                            |
| `-m, --message <value>`          | Verification email message. (env: TUNNEL_AUTH_MESSAGE)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--session-ttl-seconds <value>`  | Session lifetime in seconds. (env: TUNNEL_AUTH_SESSION_TTL)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-c, --code-ttl-seconds <value>` | One-time-code lifetime in seconds. (env: TUNNEL_AUTH_CODE_TTL)                                                                                                                                                                                                                                                                                                                                                                                                               |
| `--session-cutoff <value>`       | Invalidate sessions issued before this value. (env: TUNNEL_AUTH_SESSION_CUTOFF)                                                                                                                                                                                                                                                                                                                                                                                              |
| `--storage <value>`              | Authentication database mode. (choices: "auto", "lakebase", "sqlite", env: TUNNEL_AUTH_STORAGE)                                                                                                                                                                                                                                                                                                                                                                              |
| `--sqlite-path <value>`          | Local authentication SQLite file. (env: TUNNEL_AUTH_SQLITE_PATH)                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--schema-name <value>`          | PostgreSQL schema for authentication tables and migrations. (env: TUNNEL_AUTH_SCHEMA)                                                                                                                                                                                                                                                                                                                                                                                        |
| `--forward-headers <value>`      | Additional forwarded request header patterns. (env: TUNNEL_FORWARD_HEADERS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-g, --gate-paths <value>`       | Additional path prefixes requiring authentication. (env: TUNNEL_GATE_PATHS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-j, --jwt-secret-name <value>`  | Databricks secret name for a UTF-8 signing key (at least 32 bytes) for Authorization: Bearer JWT bypass. Reads only configUtils' secret source using workspace authentication. Tries the tunnel subdomain's scope, then CONFIG_SECRET_SCOPE or the dash-tokenized project scope. Missing keys leave session authentication enabled without JWT bypass. Accepts HS256 JWTs with exp; malformed keys fail startup. Cannot combine with insecure. (env: TUNNEL_JWT_SECRET_NAME) |
| `--bind-hosts <value>`           | Interface IPs the gate listens on. (env: BIND_HOSTS)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `-i, --insecure`                 | Run without an authentication gate. (env: TUNNEL_INSECURE)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--no-insecure`                  | Disable run without an authentication gate.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-server <value>`           | FRP control host. (env: FRP_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--frp-public-domain <value>`    | FRP public HTTP domain. (env: TUNNEL_FRP_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--frp-server-port <value>`      | FRP control port. (env: FRP_SERVER_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--frp-protocol <value>`         | FRP transport protocol. (env: FRP_PROTOCOL)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-token <value>`            | FRP authentication token. (env: FRP_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--frp-proxy-name <value>`       | FRP proxy registration name. (env: FRP_PROXY_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--rewrite-upstream-host`        | Rewrite the upstream Host and same-origin Origin to loopback for development servers (default: false). (env: REWRITE_UPSTREAM_HOST)                                                                                                                                                                                                                                                                                                                                          |
| `--no-rewrite-upstream-host`     | Disable rewrite the upstream host and same-origin origin to loopback for development servers (default: false).                                                                                                                                                                                                                                                                                                                                                               |
| `--frp-path <value>`             | FRP path location. (env: FRP_PATH)                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--frp-strip-prefix`             | Strip the FRP path before forwarding. (env: FRP_STRIP_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                                                |
| `--no-frp-strip-prefix`          | Disable strip the frp path before forwarding.                                                                                                                                                                                                                                                                                                                                                                                                                                |

#### Commands

| Command                                     | Description                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| `run [options] <command...>`                | Wrap a command (the default action)                                        |
| `http [options] <app-port>`                 | Expose an existing HTTP or WebSocket port without starting its application |
| `status [options]`                          | Resolve the configuration and print it                                     |
| `register [options] <subdomain> <app-port>` | Save an upstream port for the multi-route tunnel service                   |
| `unregister [options] <subdomain>`          | Remove a saved Portr route                                                 |
| `routes [options]`                          | List saved Portr routes                                                    |
| `serve [options]`                           | Keep every saved Portr route registered and retried                        |
| `install [transport]`                       | Install public tunnel client binaries and exit                             |

### `dbx tunnel run`

Wrap a command (the default action)

```sh
dbx tunnel run [options] <command...>
```

#### Arguments

| Argument  | Description                     |
| --------- | ------------------------------- |
| `command` | the command to wrap, after `--` |

#### Options

| Option                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-t, --transport <value>`        | Public tunnel transport. (choices: "portr", "frp", "both", env: TUNNEL_TRANSPORT)                                                                                                                                                                                                                                                                                                                                                                                            |
| `--public-domain <value>`        | Public tunnel domain. (env: TUNNEL_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--subdomain <value>`            | Portr subdomain. (env: SUBDOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--route-store <value>`          | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE)                                                                                                                                                                                                                                                                                                                                                                         |
| `--portr-token <value>`          | Portr token supplied by a secret manager or environment. (env: PORTR_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--portr-server <value>`         | Portr server supplied by a saved route store. (env: PORTR_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--port <value>`                 | Public listener port. (env: DATABRICKS_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--app-port <value>`             | Private wrapped application port. (env: TUNNEL_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--allow <value>`                | Email allow-list patterns. (env: TUNNEL_AUTH_ALLOW)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--subject <value>`              | Verification email subject. (env: TUNNEL_AUTH_SUBJECT)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--brand-name <value>`           | Verification email brand name. (env: TUNNEL_AUTH_BRAND_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `--passkeys`                     | Passkey sign-in and enrollment. (env: TUNNEL_AUTH_PASSKEYS)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--no-passkeys`                  | Disable passkey sign-in and enrollment.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--passkey-name-prefix <value>`  | Prefix for humanized tunnel passkey names. (env: TUNNEL_AUTH_PASSKEY_NAME_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                            |
| `-m, --message <value>`          | Verification email message. (env: TUNNEL_AUTH_MESSAGE)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--session-ttl-seconds <value>`  | Session lifetime in seconds. (env: TUNNEL_AUTH_SESSION_TTL)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-c, --code-ttl-seconds <value>` | One-time-code lifetime in seconds. (env: TUNNEL_AUTH_CODE_TTL)                                                                                                                                                                                                                                                                                                                                                                                                               |
| `--session-cutoff <value>`       | Invalidate sessions issued before this value. (env: TUNNEL_AUTH_SESSION_CUTOFF)                                                                                                                                                                                                                                                                                                                                                                                              |
| `--storage <value>`              | Authentication database mode. (choices: "auto", "lakebase", "sqlite", env: TUNNEL_AUTH_STORAGE)                                                                                                                                                                                                                                                                                                                                                                              |
| `--sqlite-path <value>`          | Local authentication SQLite file. (env: TUNNEL_AUTH_SQLITE_PATH)                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--schema-name <value>`          | PostgreSQL schema for authentication tables and migrations. (env: TUNNEL_AUTH_SCHEMA)                                                                                                                                                                                                                                                                                                                                                                                        |
| `--forward-headers <value>`      | Additional forwarded request header patterns. (env: TUNNEL_FORWARD_HEADERS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-g, --gate-paths <value>`       | Additional path prefixes requiring authentication. (env: TUNNEL_GATE_PATHS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-j, --jwt-secret-name <value>`  | Databricks secret name for a UTF-8 signing key (at least 32 bytes) for Authorization: Bearer JWT bypass. Reads only configUtils' secret source using workspace authentication. Tries the tunnel subdomain's scope, then CONFIG_SECRET_SCOPE or the dash-tokenized project scope. Missing keys leave session authentication enabled without JWT bypass. Accepts HS256 JWTs with exp; malformed keys fail startup. Cannot combine with insecure. (env: TUNNEL_JWT_SECRET_NAME) |
| `--bind-hosts <value>`           | Interface IPs the gate listens on. (env: BIND_HOSTS)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `-i, --insecure`                 | Run without an authentication gate. (env: TUNNEL_INSECURE)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--no-insecure`                  | Disable run without an authentication gate.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-server <value>`           | FRP control host. (env: FRP_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--frp-public-domain <value>`    | FRP public HTTP domain. (env: TUNNEL_FRP_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--frp-server-port <value>`      | FRP control port. (env: FRP_SERVER_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--frp-protocol <value>`         | FRP transport protocol. (env: FRP_PROTOCOL)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-token <value>`            | FRP authentication token. (env: FRP_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--frp-proxy-name <value>`       | FRP proxy registration name. (env: FRP_PROXY_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--rewrite-upstream-host`        | Rewrite the upstream Host and same-origin Origin to loopback for development servers (default: false). (env: REWRITE_UPSTREAM_HOST)                                                                                                                                                                                                                                                                                                                                          |
| `--no-rewrite-upstream-host`     | Disable rewrite the upstream host and same-origin origin to loopback for development servers (default: false).                                                                                                                                                                                                                                                                                                                                                               |
| `--frp-path <value>`             | FRP path location. (env: FRP_PATH)                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--frp-strip-prefix`             | Strip the FRP path before forwarding. (env: FRP_STRIP_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                                                |
| `--no-frp-strip-prefix`          | Disable strip the frp path before forwarding.                                                                                                                                                                                                                                                                                                                                                                                                                                |

### `dbx tunnel http`

Expose an existing HTTP or WebSocket port without starting its application

```sh
dbx tunnel http [options] <app-port>
```

#### Arguments

| Argument   | Description         |
| ---------- | ------------------- |
| `app-port` | Local upstream port |

#### Options

| Option                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-t, --transport <value>`        | Public tunnel transport. (choices: "portr", "frp", "both", env: TUNNEL_TRANSPORT)                                                                                                                                                                                                                                                                                                                                                                                            |
| `--public-domain <value>`        | Public tunnel domain. (env: TUNNEL_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--subdomain <value>`            | Portr subdomain. (env: SUBDOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--route-store <value>`          | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE)                                                                                                                                                                                                                                                                                                                                                                         |
| `--portr-token <value>`          | Portr token supplied by a secret manager or environment. (env: PORTR_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--portr-server <value>`         | Portr server supplied by a saved route store. (env: PORTR_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--port <value>`                 | Public listener port. (env: DATABRICKS_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--app-port <value>`             | Private wrapped application port. (env: TUNNEL_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--allow <value>`                | Email allow-list patterns. (env: TUNNEL_AUTH_ALLOW)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--subject <value>`              | Verification email subject. (env: TUNNEL_AUTH_SUBJECT)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--brand-name <value>`           | Verification email brand name. (env: TUNNEL_AUTH_BRAND_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `--passkeys`                     | Passkey sign-in and enrollment. (env: TUNNEL_AUTH_PASSKEYS)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--no-passkeys`                  | Disable passkey sign-in and enrollment.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--passkey-name-prefix <value>`  | Prefix for humanized tunnel passkey names. (env: TUNNEL_AUTH_PASSKEY_NAME_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                            |
| `-m, --message <value>`          | Verification email message. (env: TUNNEL_AUTH_MESSAGE)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--session-ttl-seconds <value>`  | Session lifetime in seconds. (env: TUNNEL_AUTH_SESSION_TTL)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-c, --code-ttl-seconds <value>` | One-time-code lifetime in seconds. (env: TUNNEL_AUTH_CODE_TTL)                                                                                                                                                                                                                                                                                                                                                                                                               |
| `--session-cutoff <value>`       | Invalidate sessions issued before this value. (env: TUNNEL_AUTH_SESSION_CUTOFF)                                                                                                                                                                                                                                                                                                                                                                                              |
| `--storage <value>`              | Authentication database mode. (choices: "auto", "lakebase", "sqlite", env: TUNNEL_AUTH_STORAGE)                                                                                                                                                                                                                                                                                                                                                                              |
| `--sqlite-path <value>`          | Local authentication SQLite file. (env: TUNNEL_AUTH_SQLITE_PATH)                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--schema-name <value>`          | PostgreSQL schema for authentication tables and migrations. (env: TUNNEL_AUTH_SCHEMA)                                                                                                                                                                                                                                                                                                                                                                                        |
| `--forward-headers <value>`      | Additional forwarded request header patterns. (env: TUNNEL_FORWARD_HEADERS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-g, --gate-paths <value>`       | Additional path prefixes requiring authentication. (env: TUNNEL_GATE_PATHS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-j, --jwt-secret-name <value>`  | Databricks secret name for a UTF-8 signing key (at least 32 bytes) for Authorization: Bearer JWT bypass. Reads only configUtils' secret source using workspace authentication. Tries the tunnel subdomain's scope, then CONFIG_SECRET_SCOPE or the dash-tokenized project scope. Missing keys leave session authentication enabled without JWT bypass. Accepts HS256 JWTs with exp; malformed keys fail startup. Cannot combine with insecure. (env: TUNNEL_JWT_SECRET_NAME) |
| `--bind-hosts <value>`           | Interface IPs the gate listens on. (env: BIND_HOSTS)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `-i, --insecure`                 | Run without an authentication gate. (env: TUNNEL_INSECURE)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--no-insecure`                  | Disable run without an authentication gate.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-server <value>`           | FRP control host. (env: FRP_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--frp-public-domain <value>`    | FRP public HTTP domain. (env: TUNNEL_FRP_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--frp-server-port <value>`      | FRP control port. (env: FRP_SERVER_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--frp-protocol <value>`         | FRP transport protocol. (env: FRP_PROTOCOL)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-token <value>`            | FRP authentication token. (env: FRP_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--frp-proxy-name <value>`       | FRP proxy registration name. (env: FRP_PROXY_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--rewrite-upstream-host`        | Rewrite the upstream Host and same-origin Origin to loopback for development servers (default: false). (env: REWRITE_UPSTREAM_HOST)                                                                                                                                                                                                                                                                                                                                          |
| `--no-rewrite-upstream-host`     | Disable rewrite the upstream host and same-origin origin to loopback for development servers (default: false).                                                                                                                                                                                                                                                                                                                                                               |
| `--frp-path <value>`             | FRP path location. (env: FRP_PATH)                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--frp-strip-prefix`             | Strip the FRP path before forwarding. (env: FRP_STRIP_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                                                |
| `--no-frp-strip-prefix`          | Disable strip the frp path before forwarding.                                                                                                                                                                                                                                                                                                                                                                                                                                |

### `dbx tunnel status`

Resolve the configuration and print it

```sh
dbx tunnel status [options]
```

#### Options

| Option                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-t, --transport <value>`        | Public tunnel transport. (choices: "portr", "frp", "both", env: TUNNEL_TRANSPORT)                                                                                                                                                                                                                                                                                                                                                                                            |
| `--public-domain <value>`        | Public tunnel domain. (env: TUNNEL_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--subdomain <value>`            | Portr subdomain. (env: SUBDOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--route-store <value>`          | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE)                                                                                                                                                                                                                                                                                                                                                                         |
| `--portr-token <value>`          | Portr token supplied by a secret manager or environment. (env: PORTR_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--portr-server <value>`         | Portr server supplied by a saved route store. (env: PORTR_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `--port <value>`                 | Public listener port. (env: DATABRICKS_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--app-port <value>`             | Private wrapped application port. (env: TUNNEL_APP_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--allow <value>`                | Email allow-list patterns. (env: TUNNEL_AUTH_ALLOW)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--subject <value>`              | Verification email subject. (env: TUNNEL_AUTH_SUBJECT)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--brand-name <value>`           | Verification email brand name. (env: TUNNEL_AUTH_BRAND_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `--passkeys`                     | Passkey sign-in and enrollment. (env: TUNNEL_AUTH_PASSKEYS)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--no-passkeys`                  | Disable passkey sign-in and enrollment.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--passkey-name-prefix <value>`  | Prefix for humanized tunnel passkey names. (env: TUNNEL_AUTH_PASSKEY_NAME_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                            |
| `-m, --message <value>`          | Verification email message. (env: TUNNEL_AUTH_MESSAGE)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--session-ttl-seconds <value>`  | Session lifetime in seconds. (env: TUNNEL_AUTH_SESSION_TTL)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-c, --code-ttl-seconds <value>` | One-time-code lifetime in seconds. (env: TUNNEL_AUTH_CODE_TTL)                                                                                                                                                                                                                                                                                                                                                                                                               |
| `--session-cutoff <value>`       | Invalidate sessions issued before this value. (env: TUNNEL_AUTH_SESSION_CUTOFF)                                                                                                                                                                                                                                                                                                                                                                                              |
| `--storage <value>`              | Authentication database mode. (choices: "auto", "lakebase", "sqlite", env: TUNNEL_AUTH_STORAGE)                                                                                                                                                                                                                                                                                                                                                                              |
| `--sqlite-path <value>`          | Local authentication SQLite file. (env: TUNNEL_AUTH_SQLITE_PATH)                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--schema-name <value>`          | PostgreSQL schema for authentication tables and migrations. (env: TUNNEL_AUTH_SCHEMA)                                                                                                                                                                                                                                                                                                                                                                                        |
| `--forward-headers <value>`      | Additional forwarded request header patterns. (env: TUNNEL_FORWARD_HEADERS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-g, --gate-paths <value>`       | Additional path prefixes requiring authentication. (env: TUNNEL_GATE_PATHS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-j, --jwt-secret-name <value>`  | Databricks secret name for a UTF-8 signing key (at least 32 bytes) for Authorization: Bearer JWT bypass. Reads only configUtils' secret source using workspace authentication. Tries the tunnel subdomain's scope, then CONFIG_SECRET_SCOPE or the dash-tokenized project scope. Missing keys leave session authentication enabled without JWT bypass. Accepts HS256 JWTs with exp; malformed keys fail startup. Cannot combine with insecure. (env: TUNNEL_JWT_SECRET_NAME) |
| `--bind-hosts <value>`           | Interface IPs the gate listens on. (env: BIND_HOSTS)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `-i, --insecure`                 | Run without an authentication gate. (env: TUNNEL_INSECURE)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--no-insecure`                  | Disable run without an authentication gate.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-server <value>`           | FRP control host. (env: FRP_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--frp-public-domain <value>`    | FRP public HTTP domain. (env: TUNNEL_FRP_PUBLIC_DOMAIN)                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--frp-server-port <value>`      | FRP control port. (env: FRP_SERVER_PORT)                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--frp-protocol <value>`         | FRP transport protocol. (env: FRP_PROTOCOL)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--frp-token <value>`            | FRP authentication token. (env: FRP_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--frp-proxy-name <value>`       | FRP proxy registration name. (env: FRP_PROXY_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--rewrite-upstream-host`        | Rewrite the upstream Host and same-origin Origin to loopback for development servers (default: false). (env: REWRITE_UPSTREAM_HOST)                                                                                                                                                                                                                                                                                                                                          |
| `--no-rewrite-upstream-host`     | Disable rewrite the upstream host and same-origin origin to loopback for development servers (default: false).                                                                                                                                                                                                                                                                                                                                                               |
| `--frp-path <value>`             | FRP path location. (env: FRP_PATH)                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `--frp-strip-prefix`             | Strip the FRP path before forwarding. (env: FRP_STRIP_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                                                |
| `--no-frp-strip-prefix`          | Disable strip the frp path before forwarding.                                                                                                                                                                                                                                                                                                                                                                                                                                |

### `dbx tunnel register`

Save an upstream port for the multi-route tunnel service

```sh
dbx tunnel register [options] <subdomain> <app-port>
```

#### Arguments

| Argument    | Description         |
| ----------- | ------------------- |
| `subdomain` | Portr subdomain     |
| `app-port`  | Local upstream port |

#### Options

| Option                        | Description                                                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `--route-store <value>`       | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE)                                |
| `-p, --public-domain <value>` | Public tunnel domain.                                                                                                               |
| `--rewrite-upstream-host`     | Rewrite the upstream Host and same-origin Origin to loopback for development servers (default: false). (env: REWRITE_UPSTREAM_HOST) |
| `--no-rewrite-upstream-host`  | Disable rewrite the upstream host and same-origin origin to loopback for development servers (default: false).                      |
| `--restrict-to <value>`       | Exclusive email patterns for this route; replaces shared and ambient allow lists.                                                   |

### `dbx tunnel unregister`

Remove a saved Portr route

```sh
dbx tunnel unregister [options] <subdomain>
```

#### Arguments

| Argument    | Description     |
| ----------- | --------------- |
| `subdomain` | Portr subdomain |

#### Options

| Option                      | Description                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------- |
| `-r, --route-store <value>` | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE) |

### `dbx tunnel routes`

List saved Portr routes

```sh
dbx tunnel routes [options]
```

#### Options

| Option                      | Description                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------- |
| `-r, --route-store <value>` | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE) |

### `dbx tunnel serve`

Keep every saved Portr route registered and retried

```sh
dbx tunnel serve [options]
```

#### Options

| Option                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-t, --transport <value>`        | Public tunnel transport. (choices: "portr", "frp", "both", env: TUNNEL_TRANSPORT)                                                                                                                                                                                                                                                                                                                                                                                            |
| `-r, --route-store <value>`      | SQLite database path or PostgreSQL connection URL for saved tunnel routes. (env: TUNNEL_ROUTE_STORE)                                                                                                                                                                                                                                                                                                                                                                         |
| `--portr-token <value>`          | Portr token supplied by a secret manager or environment. (env: PORTR_TOKEN)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--portr-server <value>`         | Portr server supplied by a saved route store. (env: PORTR_SERVER)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `-a, --allow <value>`            | Email allow-list patterns. (env: TUNNEL_AUTH_ALLOW)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `--subject <value>`              | Verification email subject. (env: TUNNEL_AUTH_SUBJECT)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `-b, --brand-name <value>`       | Verification email brand name. (env: TUNNEL_AUTH_BRAND_NAME)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `--passkeys`                     | Passkey sign-in and enrollment. (env: TUNNEL_AUTH_PASSKEYS)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `--no-passkeys`                  | Disable passkey sign-in and enrollment.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `--passkey-name-prefix <value>`  | Prefix for humanized tunnel passkey names. (env: TUNNEL_AUTH_PASSKEY_NAME_PREFIX)                                                                                                                                                                                                                                                                                                                                                                                            |
| `-m, --message <value>`          | Verification email message. (env: TUNNEL_AUTH_MESSAGE)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `--session-ttl-seconds <value>`  | Session lifetime in seconds. (env: TUNNEL_AUTH_SESSION_TTL)                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-c, --code-ttl-seconds <value>` | One-time-code lifetime in seconds. (env: TUNNEL_AUTH_CODE_TTL)                                                                                                                                                                                                                                                                                                                                                                                                               |
| `--session-cutoff <value>`       | Invalidate sessions issued before this value. (env: TUNNEL_AUTH_SESSION_CUTOFF)                                                                                                                                                                                                                                                                                                                                                                                              |
| `--storage <value>`              | Authentication database mode. (choices: "auto", "lakebase", "sqlite", env: TUNNEL_AUTH_STORAGE)                                                                                                                                                                                                                                                                                                                                                                              |
| `--sqlite-path <value>`          | Local authentication SQLite file. (env: TUNNEL_AUTH_SQLITE_PATH)                                                                                                                                                                                                                                                                                                                                                                                                             |
| `--schema-name <value>`          | PostgreSQL schema for authentication tables and migrations. (env: TUNNEL_AUTH_SCHEMA)                                                                                                                                                                                                                                                                                                                                                                                        |
| `-f, --forward-headers <value>`  | Additional forwarded request header patterns. (env: TUNNEL_FORWARD_HEADERS)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `-j, --jwt-secret-name <value>`  | Databricks secret name for a UTF-8 signing key (at least 32 bytes) for Authorization: Bearer JWT bypass. Reads only configUtils' secret source using workspace authentication. Tries the tunnel subdomain's scope, then CONFIG_SECRET_SCOPE or the dash-tokenized project scope. Missing keys leave session authentication enabled without JWT bypass. Accepts HS256 JWTs with exp; malformed keys fail startup. Cannot combine with insecure. (env: TUNNEL_JWT_SECRET_NAME) |
| `-i, --insecure`                 | Run without an authentication gate. (env: TUNNEL_INSECURE)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--no-insecure`                  | Disable run without an authentication gate.                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### `dbx tunnel install`

Install public tunnel client binaries and exit

```sh
dbx tunnel install [transport]
```

#### Arguments

| Argument    | Description                            |
| ----------- | -------------------------------------- |
| `transport` | portr, frp, or both (default: "portr") |

### `dbx lakebase-proxy`

Run a loopback PostgreSQL proxy for Databricks Lakebase

```sh
dbx lakebase-proxy [options] [command]
```

#### Options

| Option                                  | Description                                                             |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `-V, --version`                         | output the version number                                               |
| `--postgres-role <value>`               | PostgreSQL role assumed after authentication. (env: POSTGRES_ROLE)      |
| `-l, --listen <value>`                  | Loopback listener address. (default: tcp://localhost:5432, env: LISTEN) |
| `-s, --startup-timeout-seconds <value>` | Startup timeout in seconds. (default: 30, env: STARTUP_TIMEOUT_SECONDS) |
| `--profile <value>`                     | Exact Databricks profile. (env: DATABRICKS_CONFIG_PROFILE)              |

#### Commands

| Command         | Description                                               |
| --------------- | --------------------------------------------------------- |
| `url [options]` | Format a local PostgreSQL URL for a Lakebase target       |
| `service`       | Install and manage the dbx lakebase proxy desktop service |

### `dbx lakebase-proxy url`

Format a local PostgreSQL URL for a Lakebase target

```sh
dbx lakebase-proxy url [options]
```

#### Options

| Option                 | Description                                                       |
| ---------------------- | ----------------------------------------------------------------- |
| `-t, --target <value>` | Lakebase project, resource path, host, or URL. (env: TARGET)      |
| `--listen <value>`     | Local proxy address. (default: tcp://localhost:5432, env: LISTEN) |

### `dbx lakebase-proxy service`

Install and manage the dbx lakebase proxy desktop service

```sh
dbx lakebase-proxy service [command]
```

#### Commands

| Command               | Description                                                                  |
| --------------------- | ---------------------------------------------------------------------------- |
| `install [options]`   | Install the service for the current user and start it                        |
| `reinstall [options]` | Rebuild the service with the current package and saved installation settings |
| `start`               | Start the installed service                                                  |
| `stop`                | Stop the running service                                                     |
| `restart`             | Restart the installed service                                                |
| `status`              | Print service installation and process state as JSON                         |
| `logs [command...]`   | Print the service log path or append it to a command                         |
| `uninstall`           | Stop and remove the service for the current user                             |

### `dbx lakebase-proxy service install`

Install the service for the current user and start it

```sh
dbx lakebase-proxy service install [options]
```

#### Options

| Option                                  | Description                                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--start`                               | Start the service after installation. (default: true)                                                                                                                                       |
| `--no-start`                            | Disable start the service after installation.                                                                                                                                               |
| `--python-project <value>`              | Local Python project installed instead of the registry package.                                                                                                                             |
| `--offline`                             | Install Python packages from the uv cache without network access. (default: false)                                                                                                          |
| `--no-offline`                          | Disable install python packages from the uv cache without network access.                                                                                                                   |
| `--wait-for-auth <value>`               | Authentication readiness mode: auto waits when the service provides an applicable auth preflight, true requires it, and false skips it. (choices: "auto", "true", "false", default: "auto") |
| `--postgres-role <value>`               | PostgreSQL role assumed after authentication. (env: POSTGRES_ROLE)                                                                                                                          |
| `-l, --listen <value>`                  | Loopback listener address. (default: tcp://localhost:5432, env: LISTEN)                                                                                                                     |
| `-s, --startup-timeout-seconds <value>` | Startup timeout in seconds. (default: 30, env: STARTUP_TIMEOUT_SECONDS)                                                                                                                     |
| `--profile <value>`                     | Exact Databricks profile. (env: DATABRICKS_CONFIG_PROFILE)                                                                                                                                  |

### `dbx lakebase-proxy service reinstall`

Rebuild the service with the current package and saved installation settings

```sh
dbx lakebase-proxy service reinstall [options]
```

#### Options

| Option                     | Description                                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `--start`                  | Start the service after installation.                                     |
| `--no-start`               | Disable start the service after installation.                             |
| `--python-project <value>` | Local Python project installed instead of the registry package.           |
| `--offline`                | Install Python packages from the uv cache without network access.         |
| `--no-offline`             | Disable install python packages from the uv cache without network access. |

### `dbx lakebase-proxy service start`

Start the installed service

```sh
dbx lakebase-proxy service start
```

### `dbx lakebase-proxy service stop`

Stop the running service

```sh
dbx lakebase-proxy service stop
```

### `dbx lakebase-proxy service restart`

Restart the installed service

```sh
dbx lakebase-proxy service restart
```

### `dbx lakebase-proxy service status`

Print service installation and process state as JSON

```sh
dbx lakebase-proxy service status
```

### `dbx lakebase-proxy service logs`

Print the service log path or append it to a command

```sh
dbx lakebase-proxy service logs [command...]
```

#### Arguments

| Argument  | Description                                              |
| --------- | -------------------------------------------------------- |
| `command` | Command and arguments to run before the service log path |

### `dbx lakebase-proxy service uninstall`

Stop and remove the service for the current user

```sh
dbx lakebase-proxy service uninstall
```

### `dbx auth-proxy`

Run a local proxy that adds Databricks credentials to upstream requests

```sh
dbx auth-proxy [options] [command]
```

#### Options

| Option                           | Description                                                                                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `-v, --version`                  | output the version number                                                                                                                                                                                    |
| `--listen <value>`               | Auth-proxy listener address. (default: tcp://127.0.0.1:8787, env: LISTEN)                                                                                                                                    |
| `--profile <value>`              | Static Databricks profile for every credentialed request; overrides host matching. (env: AUTH_PROXY_PROFILE)                                                                                                 |
| `-f, --fallback-profile <value>` | Profile used only when no explicit profile, host override, host, or workspace id selects one. (env: DATABRICKS_CONFIG_PROFILE)                                                                               |
| `--prefer-auth-type <value>`     | Ordered auth types for ambient same-target profile selection; repeat or separate with commas. An empty list disables preference. (default: ["databricks-cli","oauth-m2m","pat"], env: AUTH_PREFER_AUTH_TYPE) |
| `-u, --upstream <value>`         | Static HTTPS upstream; every request is forwarded to it. (env: AUTH_PROXY_UPSTREAM)                                                                                                                          |
| `--path-host`                    | Route /<databricks-host>/<path> requests; defaults on when no upstream or routes are set. (env: AUTH_PROXY_PATH_HOST)                                                                                        |
| `--no-path-host`                 | Disable route /<databricks-host>/<path> requests; defaults on when no upstream or routes are set.                                                                                                            |
| `--subdomain`                    | Route <databricks-host>.localhost requests for clients that accept only a host. (default: false, env: AUTH_PROXY_SUBDOMAIN)                                                                                  |
| `--no-subdomain`                 | Disable route <databricks-host>.localhost requests for clients that accept only a host.                                                                                                                      |
| `--policy <value>`               | Credential handling: preserve keeps caller-supplied authorization, replace always overwrites it. (choices: "replace", "preserve", default: "preserve", env: AUTH_PROXY_POLICY)                               |
| `--strip <value>`                | Inbound header names removed before credentials are applied; `identity` adds the identity preset. (default: [], env: AUTH_PROXY_STRIP)                                                                       |
| `-a, --allow-loopback`           | Admit direct loopback peers without the bearer token. (default: true, env: AUTH_PROXY_ALLOW_LOOPBACK)                                                                                                        |
| `--no-allow-loopback`            | Disable admit direct loopback peers without the bearer token.                                                                                                                                                |
| `--verify`                       | Confirm each static upstream accepts its profile before listening. (default: false, env: AUTH_PROXY_VERIFY)                                                                                                  |
| `--no-verify`                    | Disable confirm each static upstream accepts its profile before listening.                                                                                                                                   |
| `--login`                        | Allow interactive Databricks login when a profile has no usable token. (default: false, env: AUTH_PROXY_LOGIN)                                                                                               |
| `--no-login`                     | Disable allow interactive databricks login when a profile has no usable token.                                                                                                                               |
| `--config <value>`               | JSON file with routes, hosts, and any other option; flags override it. (env: AUTH_PROXY_CONFIG)                                                                                                              |
| `--bearer-token-file <value>`    | File containing the listener bearer token; created when missing or empty. (env: AUTH_PROXY_BEARER_TOKEN_FILE)                                                                                                |

#### Commands

| Command   | Description                                           |
| --------- | ----------------------------------------------------- |
| `service` | Install and manage the dbx auth proxy desktop service |

### `dbx auth-proxy service`

Install and manage the dbx auth proxy desktop service

```sh
dbx auth-proxy service [command]
```

#### Commands

| Command               | Description                                                                  |
| --------------------- | ---------------------------------------------------------------------------- |
| `install [options]`   | Install the service for the current user and start it                        |
| `reinstall [options]` | Rebuild the service with the current package and saved installation settings |
| `start`               | Start the installed service                                                  |
| `stop`                | Stop the running service                                                     |
| `restart`             | Restart the installed service                                                |
| `status`              | Print service installation and process state as JSON                         |
| `logs [command...]`   | Print the service log path or append it to a command                         |
| `uninstall`           | Stop and remove the service for the current user                             |

### `dbx auth-proxy service install`

Install the service for the current user and start it

```sh
dbx auth-proxy service install [options]
```

#### Options

| Option                     | Description                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--start`                  | Start the service after installation. (default: true)                                                                                                                                       |
| `--no-start`               | Disable start the service after installation.                                                                                                                                               |
| `--python-project <value>` | Local Python project installed instead of the registry package.                                                                                                                             |
| `--offline`                | Install Python packages from the uv cache without network access. (default: false)                                                                                                          |
| `--no-offline`             | Disable install python packages from the uv cache without network access.                                                                                                                   |
| `--wait-for-auth <value>`  | Authentication readiness mode: auto waits when the service provides an applicable auth preflight, true requires it, and false skips it. (choices: "auto", "true", "false", default: "auto") |

### `dbx auth-proxy service reinstall`

Rebuild the service with the current package and saved installation settings

```sh
dbx auth-proxy service reinstall [options]
```

#### Options

| Option                     | Description                                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `--start`                  | Start the service after installation.                                     |
| `--no-start`               | Disable start the service after installation.                             |
| `--python-project <value>` | Local Python project installed instead of the registry package.           |
| `--offline`                | Install Python packages from the uv cache without network access.         |
| `--no-offline`             | Disable install python packages from the uv cache without network access. |

### `dbx auth-proxy service start`

Start the installed service

```sh
dbx auth-proxy service start
```

### `dbx auth-proxy service stop`

Stop the running service

```sh
dbx auth-proxy service stop
```

### `dbx auth-proxy service restart`

Restart the installed service

```sh
dbx auth-proxy service restart
```

### `dbx auth-proxy service status`

Print service installation and process state as JSON

```sh
dbx auth-proxy service status
```

### `dbx auth-proxy service logs`

Print the service log path or append it to a command

```sh
dbx auth-proxy service logs [command...]
```

#### Arguments

| Argument  | Description                                              |
| --------- | -------------------------------------------------------- |
| `command` | Command and arguments to run before the service log path |

### `dbx auth-proxy service uninstall`

Stop and remove the service for the current user

```sh
dbx auth-proxy service uninstall
```

### `dbx model-gateway`

Run or manage the Databricks model gateway HTTP proxy

```sh
dbx model-gateway [options] [command]
```

#### Options

| Option                                             | Description                                                                                                                                                                                                                              |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-v, --version`                                    | output the version number                                                                                                                                                                                                                |
| `--model <value>`                                  | Optional fuzzy or exact model name. (env: MODEL)                                                                                                                                                                                         |
| `--model-tier <value>`                             | Optional catalog-owned model tier used when selecting a default model. (choices: "frontier", "advanced", "fast", "economy", env: MODEL_TIER)                                                                                             |
| `--ai-decide <value>`                              | AI Decide mode: auto advertises ai-decide-* when available or when aiDecideFailOpen can serve them, true requires it, and false disables it. (choices: "auto", "true", "false", default: "auto", env: AI_DECIDE)                         |
| `--ai-decide-affinity <value>`                     | AI Decide reuse: session keeps the model until it is unavailable or upgraded, turn re-decides on each new user message, request decides every time. (choices: "session", "turn", "request", default: "session", env: AI_DECIDE_AFFINITY) |
| `--ai-decide-subagent-scope <value>`               | Subagent AI Decide scope: session shares the lead's affinity, upgrades and records, agent gives each subagent its own. (choices: "session", "agent", default: "session", env: AI_DECIDE_SUBAGENT_SCOPE)                                  |
| `--ai-decide-timeout-ms <value>`                   | Total milliseconds for one AI Decide decision, across every profile tried. (default: 10000, env: AI_DECIDE_TIMEOUT_MS)                                                                                                                   |
| `--ai-decide-max-candidates <value>`               | Maximum model menu size before the AI Decide choice and byte budgets apply. (default: 24, env: AI_DECIDE_MAX_CANDIDATES)                                                                                                                 |
| `--ai-decide-max-decisions <value>`                | AI Decide decisions per request, including one fresh decision after alternatives fail. (default: 2, env: AI_DECIDE_MAX_DECISIONS)                                                                                                        |
| `--ai-decide-fail-open`                            | Use the tier's default model when AI Decide fails instead of failing the request. (default: true, env: AI_DECIDE_FAIL_OPEN)                                                                                                              |
| `--no-ai-decide-fail-open`                         | Disable use the tier's default model when ai decide fails instead of failing the request.                                                                                                                                                |
| `--ai-decide-probability-margin <value>`           | Maximum top-two aggregate model probability gap that favors stronger catalog capability membership; zero disables this trigger. (default: 0.1, env: AI_DECIDE_UNCERTAINTY_MARGIN)                                                        |
| `--ai-decide-confidence-threshold <value>`         | Service confidence below this threshold favors stronger catalog capability membership among the top two aggregate models; zero disables this trigger. (default: 0.6, env: AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD)                    |
| `--ai-decide-session-ttl-ms <value>`               | Idle milliseconds an AI Decide session keeps its model and upgrade floor. (default: 7200000, env: AI_DECIDE_SESSION_TTL_MS)                                                                                                              |
| `--ai-decide-session-max-entries <value>`          | Most AI Decide sessions kept in memory; least recently used go first. (env: AI_DECIDE_SESSION_MAX_ENTRIES)                                                                                                                               |
| `--ai-decide-decision-ttl-ms <value>`              | Milliseconds an AI Decide decision record, with its presented context, is kept. (default: 86400000, env: AI_DECIDE_DECISION_TTL_MS)                                                                                                      |
| `--ai-decide-decision-max-entries <value>`         | Most AI Decide decision records kept in memory; least recently used go first. (env: AI_DECIDE_DECISION_MAX_ENTRIES)                                                                                                                      |
| `--ai-decide-decisions-per-session <value>`        | Most recent AI Decide decisions kept for one session. (default: 50, env: AI_DECIDE_DECISIONS_PER_SESSION)                                                                                                                                |
| `--router-probe-ttl-ms <value>`                    | Milliseconds a successful router availability probe stays valid. (default: 300000, env: ROUTER_PROBE_TTL_MS)                                                                                                                             |
| `--router-probe-refresh-ms <value>`                | Milliseconds between background refreshes of cached router probes. (default: 3600000, env: ROUTER_PROBE_REFRESH_MS)                                                                                                                      |
| `--router-probe-negative-ttl-ms <value>`           | Milliseconds a failed router availability probe stays cached. (default: 30000, env: ROUTER_PROBE_NEGATIVE_TTL_MS)                                                                                                                        |
| `--retry-max <value>`                              | Retries per request after the first attempt, failovers included. (default: 3, env: RETRY_MAX)                                                                                                                                            |
| `--retry-budget-ms <value>`                        | Total recovery milliseconds per request, measured from the first failure. (default: 30000, env: RETRY_BUDGET_MS)                                                                                                                         |
| `--retry-same-model-wait-ms <value>`               | Longest upstream retry hint waited out on the same model before failing over. (default: 15000, env: RETRY_SAME_MODEL_WAIT_MS)                                                                                                            |
| `--retry-same-model-waits <value>`                 | Same-model waits per request; they keep the prompt cache. (default: 2, env: RETRY_SAME_MODEL_WAITS)                                                                                                                                      |
| `--retry-pool-waits <value>`                       | Waits per request when every candidate is cooling down. (default: 1, env: RETRY_POOL_WAITS)                                                                                                                                              |
| `--retry-backoff-ms <value>`                       | First local backoff when a retryable failure has no upstream hint; it doubles. (default: 1000, env: RETRY_BACKOFF_MS)                                                                                                                    |
| `--retry-backoff-max-ms <value>`                   | Longest local backoff when a retryable failure has no upstream hint. (default: 5000, env: RETRY_BACKOFF_MAX_MS)                                                                                                                          |
| `--failure-cooldown-ms <value>`                    | Milliseconds a model that failed with a non-429 availability error is skipped. (default: 60000, env: FAILURE_COOLDOWN_MS)                                                                                                                |
| `--profile-failure-cooldown-ms <value>`            | Milliseconds a profile whose credential or connection failed is skipped. (default: 30000, env: PROFILE_FAILURE_COOLDOWN_MS)                                                                                                              |
| `--failover-profiles`                              | Try later configured profiles for the same model after a failure. (default: true, env: FAILOVER_PROFILES)                                                                                                                                |
| `--no-failover-profiles`                           | Disable try later configured profiles for the same model after a failure.                                                                                                                                                                |
| `--failover-models`                                | Try later candidates (chain members or AI Decide alternatives) after a model fails. (default: true, env: FAILOVER_MODELS)                                                                                                                |
| `--no-failover-models`                             | Disable try later candidates (chain members or ai decide alternatives) after a model fails.                                                                                                                                              |
| `-s, --skip-cooling`                               | Skip cooling targets instead of waiting before trying the next candidate. (default: true, env: SKIP_COOLING)                                                                                                                             |
| `--no-skip-cooling`                                | Disable skip cooling targets instead of waiting before trying the next candidate.                                                                                                                                                        |
| `--rate-limit-cooldown-ms <value>`                 | Cooldown for an unclassified HTTP 429 without an upstream retry hint. (default: 15000, env: RATE_LIMIT_COOLDOWN_MS)                                                                                                                      |
| `--rate-limit-workspace-token-cooldown-ms <value>` | Cooldown for a recognized Databricks workspace token-window limit without a hint. (default: 60000, env: RATE_LIMIT_WORKSPACE_TOKEN_COOLDOWN_MS)                                                                                          |
| `--rate-limit-min-cooldown-ms <value>`             | Minimum accepted cooldown after resolving local policy and upstream hints. (default: 0, env: RATE_LIMIT_MIN_COOLDOWN_MS)                                                                                                                 |
| `--rate-limit-max-cooldown-ms <value>`             | Maximum accepted cooldown after resolving local policy and upstream hints. (default: 3600000, env: RATE_LIMIT_MAX_COOLDOWN_MS)                                                                                                           |
| `--rate-limit-upstream-hints <value>`              | Prefer Retry-After and retry_after hints, or ignore them in favor of local policy. (choices: "prefer", "ignore", default: "prefer", env: RATE_LIMIT_UPSTREAM_HINTS)                                                                      |
| `--prefer-system-models`                           | Prefer system.ai services over serving endpoints for non-exact model selection. (default: false, env: PREFER_SYSTEM_MODELS)                                                                                                              |
| `--no-prefer-system-models`                        | Disable prefer system.ai services over serving endpoints for non-exact model selection.                                                                                                                                                  |
| `-l, --listen <value>`                             | Model-gateway listener address. (default: tcp://0.0.0.0:4000, env: LISTEN)                                                                                                                                                               |
| `--allow-loopback`                                 | Allow unauthenticated requests from a direct loopback connection. (default: false, env: MODEL_GATEWAY_ALLOW_LOOPBACK)                                                                                                                    |
| `--no-allow-loopback`                              | Disable allow unauthenticated requests from a direct loopback connection.                                                                                                                                                                |
| `--profile <value>`                                | Ordered Databricks profiles used for model discovery, routing and failover. (env: DATABRICKS_CONFIG_PROFILE)                                                                                                                             |
| `--fallback-chain <value>`                         | Repeat as name:model1,model2 to expose ordered fallback chains; names accept provider/name and preserve explicit providers in discovery. (env: MODEL_GATEWAY_FALLBACK_CHAIN)                                                             |
| `--events`                                         | Enable the authenticated, memory-only gateway event feed. (default: false, env: MODEL_GATEWAY_EVENTS)                                                                                                                                    |
| `--no-events`                                      | Disable enable the authenticated, memory-only gateway event feed.                                                                                                                                                                        |
| `--body-limit <value>`                             | Maximum JSON request body size. (default: "100mb", env: BODY_LIMIT)                                                                                                                                                                      |
| `--runtime-info`                                   | Print runtime implementation metadata. (default: false, env: RUNTIME_INFO)                                                                                                                                                               |
| `--no-runtime-info`                                | Disable print runtime implementation metadata.                                                                                                                                                                                           |
| `--bearer-token-file <value>`                      | File containing the model-gateway bearer token; created when missing or empty. Uses ~/.dbx-tools/model-gateway/token when no token source is set. (env: MODEL_GATEWAY_BEARER_TOKEN_FILE)                                                 |

#### Commands

| Command   | Description                                                         |
| --------- | ------------------------------------------------------------------- |
| `token`   | Print the model-gateway bearer token, creating its file when needed |
| `service` | Install and manage the dbx model gateway desktop service            |

### `dbx model-gateway token`

Print the model-gateway bearer token, creating its file when needed

```sh
dbx model-gateway token
```

### `dbx model-gateway service`

Install and manage the dbx model gateway desktop service

```sh
dbx model-gateway service [command]
```

#### Commands

| Command               | Description                                                                  |
| --------------------- | ---------------------------------------------------------------------------- |
| `install [options]`   | Install the service for the current user and start it                        |
| `reinstall [options]` | Rebuild the service with the current package and saved installation settings |
| `start`               | Start the installed service                                                  |
| `stop`                | Stop the running service                                                     |
| `restart`             | Restart the installed service                                                |
| `status`              | Print service installation and process state as JSON                         |
| `logs [command...]`   | Print the service log path or append it to a command                         |
| `uninstall`           | Stop and remove the service for the current user                             |

### `dbx model-gateway service install`

Install the service for the current user and start it

```sh
dbx model-gateway service install [options]
```

#### Options

| Option                     | Description                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--start`                  | Start the service after installation. (default: true)                                                                                                                                       |
| `--no-start`               | Disable start the service after installation.                                                                                                                                               |
| `--python-project <value>` | Local Python project installed instead of the registry package.                                                                                                                             |
| `--offline`                | Install Python packages from the uv cache without network access. (default: false)                                                                                                          |
| `--no-offline`             | Disable install python packages from the uv cache without network access.                                                                                                                   |
| `--wait-for-auth <value>`  | Authentication readiness mode: auto waits when the service provides an applicable auth preflight, true requires it, and false skips it. (choices: "auto", "true", "false", default: "auto") |

### `dbx model-gateway service reinstall`

Rebuild the service with the current package and saved installation settings

```sh
dbx model-gateway service reinstall [options]
```

#### Options

| Option                     | Description                                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `--start`                  | Start the service after installation.                                     |
| `--no-start`               | Disable start the service after installation.                             |
| `--python-project <value>` | Local Python project installed instead of the registry package.           |
| `--offline`                | Install Python packages from the uv cache without network access.         |
| `--no-offline`             | Disable install python packages from the uv cache without network access. |

### `dbx model-gateway service start`

Start the installed service

```sh
dbx model-gateway service start
```

### `dbx model-gateway service stop`

Stop the running service

```sh
dbx model-gateway service stop
```

### `dbx model-gateway service restart`

Restart the installed service

```sh
dbx model-gateway service restart
```

### `dbx model-gateway service status`

Print service installation and process state as JSON

```sh
dbx model-gateway service status
```

### `dbx model-gateway service logs`

Print the service log path or append it to a command

```sh
dbx model-gateway service logs [command...]
```

#### Arguments

| Argument  | Description                                              |
| --------- | -------------------------------------------------------- |
| `command` | Command and arguments to run before the service log path |

### `dbx model-gateway service uninstall`

Stop and remove the service for the current user

```sh
dbx model-gateway service uninstall
```

### `dbx model-local`

Install and serve local Ollama models

```sh
dbx model-local [options] [command]
```

#### Options

| Option                             | Description                                                                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `-l, --listen <value>`             | Ollama address. A non-loopback host is only connected to. (default: tcp://127.0.0.1:11434, env: OLLAMA_HOST)                 |
| `--models-directory <value>`       | Where Ollama stores models. Defaults to ~/.ollama/models. (env: OLLAMA_MODELS)                                               |
| `-c, --context-length <value>`     | Context length for fit estimates and for a server started here. (default: 8192, env: OLLAMA_CONTEXT_LENGTH)                  |
| `-k, --keep-alive <value>`         | How long a server started here keeps an idle model loaded. (default: 300000, env: MODEL_LOCAL_KEEP_ALIVE)                    |
| `-i, --idle-timeout <value>`       | Stop a server started here after this long with no leases or loaded models. (default: 600000, env: MODEL_LOCAL_IDLE_TIMEOUT) |
| `--min-version <value>`            | Oldest installed Ollama version to reuse. (default: "0.40.0", env: MODEL_LOCAL_MIN_VERSION)                                  |
| `-d, --disk-reserve-bytes <value>` | Disk space that downloads must leave free. (default: 10000000000, env: MODEL_LOCAL_DISK_RESERVE_BYTES)                       |

#### Commands

| Command                       | Description                                                           |
| ----------------------------- | --------------------------------------------------------------------- |
| `status`                      | Show the server, hardware, disk and downloaded models                 |
| `check <model>`               | Report whether a model is downloaded and fits, without downloading it |
| `ensure [options] <model...>` | Download Ollama and models that are missing, then exit                |
| `serve [options] <model...>`  | Make models ready and keep the server until interrupted               |
| `unload [model]`              | Unload one model, or every loaded model, from memory                  |

### `dbx model-local status`

Show the server, hardware, disk and downloaded models

```sh
dbx model-local status
```

### `dbx model-local check`

Report whether a model is downloaded and fits, without downloading it

```sh
dbx model-local check <model>
```

#### Arguments

| Argument | Description       |
| -------- | ----------------- |
| `model`  | Ollama model name |

### `dbx model-local ensure`

Download Ollama and models that are missing, then exit

```sh
dbx model-local ensure [options] <model...>
```

#### Arguments

| Argument | Description        |
| -------- | ------------------ |
| `model`  | Ollama model names |

#### Options

| Option         | Description                                                                        |
| -------------- | ---------------------------------------------------------------------------------- |
| `--install`    | Downloads of a missing runtime or model. (default: true, env: MODEL_LOCAL_INSTALL) |
| `--no-install` | Disable downloads of a missing runtime or model.                                   |
| `--force`      | Override of the memory fit check. (default: false, env: MODEL_LOCAL_FORCE)         |
| `--no-force`   | Disable override of the memory fit check.                                          |

### `dbx model-local serve`

Make models ready and keep the server until interrupted

```sh
dbx model-local serve [options] <model...>
```

#### Arguments

| Argument | Description        |
| -------- | ------------------ |
| `model`  | Ollama model names |

#### Options

| Option         | Description                                                                        |
| -------------- | ---------------------------------------------------------------------------------- |
| `--install`    | Downloads of a missing runtime or model. (default: true, env: MODEL_LOCAL_INSTALL) |
| `--no-install` | Disable downloads of a missing runtime or model.                                   |
| `--force`      | Override of the memory fit check. (default: false, env: MODEL_LOCAL_FORCE)         |
| `--no-force`   | Disable override of the memory fit check.                                          |

### `dbx model-local unload`

Unload one model, or every loaded model, from memory

```sh
dbx model-local unload [model]
```

#### Arguments

| Argument | Description       |
| -------- | ----------------- |
| `model`  | Ollama model name |

### `dbx genie`

Run Genie Code through an authenticated local Databricks model gateway

```sh
dbx genie [options] [genieArgs...]
```

#### Arguments

| Argument    | Description                                                                           |
| ----------- | ------------------------------------------------------------------------------------- |
| `genieArgs` | Arguments and unknown flags forwarded to Genie Code. Separate wrapper options with -- |

#### Options

| Option                         | Description                                                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--model <value>`              | Optional fuzzy or exact model name. (env: MODEL)                                                                                                  |
| `--model-tier <value>`         | Optional catalog-owned chat model tier used when selecting a default model. (choices: "frontier", "advanced", "fast", "economy", env: MODEL_TIER) |
| `-p, --profile <value>`        | Databricks profile used by the model-gateway sidecar. (env: DATABRICKS_CONFIG_PROFILE)                                                            |
| `-g, --gateway-listen <value>` | Loopback listener allocated for the model-gateway sidecar. (default: tcp://127.0.0.1:0, env: GATEWAY_LISTEN)                                      |

### `dbx graphiti`

Run Graphiti or manage its current-user desktop service

```sh
dbx graphiti [options] [command]
```

#### Options

| Option                             | Description                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-v, --version`                    | output the version number                                                                                                                         |
| `--profile <value>`                | Databricks profile used for model discovery and authentication. (env: DATABRICKS_CONFIG_PROFILE)                                                  |
| `-b, --bearer <value>`             | Optional bearer token required by every Graphiti HTTP endpoint. (env: GRAPHITI_TOKEN)                                                             |
| `-g, --graphiti-home <value>`      | Application-owned Graphiti runtime directory. (env: GRAPHITI_HOME)                                                                                |
| `-m, --model-tier <value>`         | Optional catalog-owned chat model tier used when selecting a default model. (choices: "frontier", "advanced", "fast", "economy", env: MODEL_TIER) |
| `-t, --temperature <value>`        | Sampling temperature forwarded to the Graphiti LLM client. (default: 1, env: TEMPERATURE)                                                         |
| `--structured-output-mode <value>` | Structured-output mode forwarded to Graphiti's OpenAI provider. (default: "json_object", env: LLM_STRUCTURED_OUTPUT_MODE)                         |
| `--startup-timeout-ms <value>`     | Maximum milliseconds allowed for the Graphiti runtime to become ready. (default: 180000, env: GRAPHITI_STARTUP_TIMEOUT_MS)                        |
| `-l, --listen <value>`             | Graphiti HTTP listener. (default: tcp://127.0.0.1:7272, env: GRAPHITI_LISTEN)                                                                     |
| `--database-url <value>`           | PostgreSQL URL or Lakebase target. Omit it to use persistent embedded PostgreSQL. (env: LAKEBASE_ENDPOINT)                                        |
| `--database-schema <value>`        | PostgreSQL schema used for Lakebase graph tables. (default: "dbx_tools_graphiti", env: GRAPHITI_DATABASE_SCHEMA)                                  |
| `--postgres-role <value>`          | PostgreSQL role assumed after authentication. (env: POSTGRES_ROLE)                                                                                |

#### Commands

| Command   | Description                                         |
| --------- | --------------------------------------------------- |
| `service` | Install and manage the dbx graphiti desktop service |

### `dbx graphiti service`

Install and manage the dbx graphiti desktop service

```sh
dbx graphiti service [command]
```

#### Commands

| Command               | Description                                                                  |
| --------------------- | ---------------------------------------------------------------------------- |
| `install [options]`   | Install the service for the current user and start it                        |
| `reinstall [options]` | Rebuild the service with the current package and saved installation settings |
| `start`               | Start the installed service                                                  |
| `stop`                | Stop the running service                                                     |
| `restart`             | Restart the installed service                                                |
| `status`              | Print service installation and process state as JSON                         |
| `logs [command...]`   | Print the service log path or append it to a command                         |
| `uninstall`           | Stop and remove the service for the current user                             |

### `dbx graphiti service install`

Install the service for the current user and start it

```sh
dbx graphiti service install [options]
```

#### Options

| Option                             | Description                                                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--start`                          | Start the service after installation. (default: true)                                                                                                                                       |
| `--no-start`                       | Disable start the service after installation.                                                                                                                                               |
| `--python-project <value>`         | Local Python project installed instead of the registry package.                                                                                                                             |
| `--offline`                        | Install Python packages from the uv cache without network access. (default: false)                                                                                                          |
| `--no-offline`                     | Disable install python packages from the uv cache without network access.                                                                                                                   |
| `--wait-for-auth <value>`          | Authentication readiness mode: auto waits when the service provides an applicable auth preflight, true requires it, and false skips it. (choices: "auto", "true", "false", default: "auto") |
| `--profile <value>`                | Databricks profile used for model discovery and authentication. (env: DATABRICKS_CONFIG_PROFILE)                                                                                            |
| `-b, --bearer <value>`             | Optional bearer token required by every Graphiti HTTP endpoint. (env: GRAPHITI_TOKEN)                                                                                                       |
| `-g, --graphiti-home <value>`      | Application-owned Graphiti runtime directory. (env: GRAPHITI_HOME)                                                                                                                          |
| `-m, --model-tier <value>`         | Optional catalog-owned chat model tier used when selecting a default model. (choices: "frontier", "advanced", "fast", "economy", env: MODEL_TIER)                                           |
| `-t, --temperature <value>`        | Sampling temperature forwarded to the Graphiti LLM client. (default: 1, env: TEMPERATURE)                                                                                                   |
| `--structured-output-mode <value>` | Structured-output mode forwarded to Graphiti's OpenAI provider. (default: "json_object", env: LLM_STRUCTURED_OUTPUT_MODE)                                                                   |
| `--startup-timeout-ms <value>`     | Maximum milliseconds allowed for the Graphiti runtime to become ready. (default: 180000, env: GRAPHITI_STARTUP_TIMEOUT_MS)                                                                  |
| `-l, --listen <value>`             | Graphiti HTTP listener. (default: tcp://127.0.0.1:7272, env: GRAPHITI_LISTEN)                                                                                                               |
| `--database-url <value>`           | PostgreSQL URL or Lakebase target. Omit it to use persistent embedded PostgreSQL. (env: LAKEBASE_ENDPOINT)                                                                                  |
| `--database-schema <value>`        | PostgreSQL schema used for Lakebase graph tables. (default: "dbx_tools_graphiti", env: GRAPHITI_DATABASE_SCHEMA)                                                                            |
| `--postgres-role <value>`          | PostgreSQL role assumed after authentication. (env: POSTGRES_ROLE)                                                                                                                          |

### `dbx graphiti service reinstall`

Rebuild the service with the current package and saved installation settings

```sh
dbx graphiti service reinstall [options]
```

#### Options

| Option                     | Description                                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `--start`                  | Start the service after installation.                                     |
| `--no-start`               | Disable start the service after installation.                             |
| `--python-project <value>` | Local Python project installed instead of the registry package.           |
| `--offline`                | Install Python packages from the uv cache without network access.         |
| `--no-offline`             | Disable install python packages from the uv cache without network access. |

### `dbx graphiti service start`

Start the installed service

```sh
dbx graphiti service start
```

### `dbx graphiti service stop`

Stop the running service

```sh
dbx graphiti service stop
```

### `dbx graphiti service restart`

Restart the installed service

```sh
dbx graphiti service restart
```

### `dbx graphiti service status`

Print service installation and process state as JSON

```sh
dbx graphiti service status
```

### `dbx graphiti service logs`

Print the service log path or append it to a command

```sh
dbx graphiti service logs [command...]
```

#### Arguments

| Argument  | Description                                              |
| --------- | -------------------------------------------------------- |
| `command` | Command and arguments to run before the service log path |

### `dbx graphiti service uninstall`

Stop and remove the service for the current user

```sh
dbx graphiti service uninstall
```

<!-- cli-reference:end -->
