# Use the dbx CLI and local services

The `dbx` CLI provides Databricks authentication, native OpenCode and Genie Code
launchers, Lakebase proxying, model gateways, Graphiti, gated tunnels, AppKit
environment export, and current-user services. Use it when a local process needs
Databricks identity or a workspace-backed capability without adding that
orchestration to the application itself.

## Resolve the target workspace

Authentication and a configured Databricks profile are resolved automatically.
Use an explicit profile on commands that must target a specific workspace, and
check the resolved identity before starting a long-running local process.

Project configuration can supply the configured profile, so a repository does not
need to repeat it in every script. Explicit command arguments remain useful for
multi-workspace testing and operational commands where the target must be
visible.

## Connect local development tools

Start a model gateway when an OpenAI, Anthropic, embedding, or Codex client
needs workspace models. Repeated profiles provide ordered rate-limit fallback.
Use a Lakebase proxy when a local PostgreSQL client needs a loopback endpoint
for a Databricks Lakebase project.

The [model gateway guide](model-gateway.md) explains the process and identity
choices. The generated CLI package guide owns the runnable commands, target
selection, listener settings, and connection URL formatting.

## Run agent development workflows

Run native OpenCode with Databricks models and AI Decide routing through
`dbx code`. The CLI supplies its installed plugin through a local path. The
launcher uses `bun x` with the configured corporate package registry, and Bun
reuses its native package cache after acquiring the pinned OpenCode runtime.
Interactive sessions default to `databricks/auto`. OpenCode's native standalone
mode gives each launch its own server and plugin configuration. Existing
OpenCode arguments, configuration, tools, MCPs, instructions, permissions,
history, subagents, and compaction remain native. Pass `--no-standalone` before
native OpenCode arguments when an existing background service is intentional.

The Databricks provider exposes compatible real models and the Auto, Prophet,
Elite, Jackal, and Grunt selectors. Real models bypass AI Decide. OpenCode's
native free-model filter removes its bundled free models without reducing the
Databricks catalog. The [@dbx-tools/code guide](../packages/js/node/code/README.md)
describes routing, authentication, native package caching, and the early
model-resolution context limit.

Run Genie Code with dbx-tools model discovery and authentication. Arguments
that the wrapper does not own are forwarded to Genie Code. The CLI
maintains one Genie home per exact Databricks profile, so conversation state and
project trust remain separated by workspace identity.

Start Graphiti when an agent needs graph memory. Use a gated tunnel when an
existing local application needs an authenticated public endpoint. The tunnel
wraps the existing command; it does not replace the application's server or
authorization logic.

## Export the AppKit environment

AppKit environment export is useful for scripts and tools that need the same
resolved Databricks and application configuration without starting the full
AppKit server. Prefer it to reproducing AppKit environment resolution in a
shell script.

## Operate a service

Use a command's `service` group when its local endpoint must continue after the
terminal closes.

Services belong to the current operating-system user. Installation stores
versioned executables and service data under `~/.dbx-tools`, registers login
startup for the host platform, and starts the installed generation. Re-run the
install command after upgrading the CLI. `restart` restarts the installed
generation but does not rebuild it.

Use `status` for structured installation and process state. Use `logs` to print
the log path or pass it to another command. `stop` leaves the service installed,
while `uninstall` stops and removes it.

## Find command details

The [CLI package guide](../packages/js/cli/dbx-tools/README.md) contains the
runnable workflows for each command. Its generated command reference is the
source of truth for arguments, options, defaults, choices, and environment
variables.

See [the CLI service guide](../packages/js/cli/service/README.md) for service
lifecycle, storage, compilation, restart, and platform behavior.
