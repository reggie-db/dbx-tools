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
`dbx opencode`. The launcher installs or updates the supported OpenCode CLI
globally, then upserts the independently installable Databricks model-provider
and AI Decide plugins in the global OpenCode configuration.
Interactive sessions default to `databricks/auto`. OpenCode's native standalone
mode gives each launch its own server and plugin configuration. Existing
OpenCode arguments, configuration, tools, MCPs, instructions, permissions,
history, subagents, and compaction remain native. Pass `--no-standalone` before
native OpenCode arguments when an existing background service is intentional.

The provider plugin exposes compatible real models. One profile uses
`databricks/<model>`; multiple profiles use explicit dash-cased model prefixes.
The separate AI Decide plugin adds AI Decide - Auto, AI Decide - Prophet,
AI Decide - Elite, AI Decide - Jackal, and AI Decide - Grunt and routes once
per user turn by default. It builds dynamic family and catalog-class ladders
from active tool-capable text models with a Unified Responses service identity
and catalog or native OpenCode limits, then uses the
selector objective, catalog quality profiles, rankings, task benchmarks,
release and update dates, latency, price, and recent outcome evidence. No model
name, version floor, or publisher list defines a selector tier. Each decision
publishes a native durable OpenCode session metadata event with readable
selection text and the structured routing result. See the
[@dbx-tools/opencode guide](../packages/js/node/opencode/README.md),
[@dbx-tools/opencode-model-provider guide](../packages/js/node/opencode-model-provider/README.md),
and [@dbx-tools/opencode-ai-decide guide](../packages/js/node/opencode-ai-decide/README.md).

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
