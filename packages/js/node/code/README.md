# @dbx-tools/code

`@dbx-tools/code` is the native OpenCode plugin used by `dbx code`. It registers
Databricks workspace models and five virtual selectors in OpenCode's Databricks
provider, then sends inference directly to the authenticated workspace Unified
Responses endpoint.

## Run through the dbx CLI

Install the CLI. It includes the dbx-tools plugin, while OpenCode is acquired
only when the command runs.

```sh
bun add --global @dbx-tools/cli
dbx code --profile MY-PROFILE
```

The launcher passes the installed plugin to pinned OpenCode through an absolute
local path. Bun acquires only the OpenCode executable through the configured
corporate registry and reuses its native package cache on later launches.
dbx-tools does not maintain a separate OpenCode installation directory or update
lifecycle. It starts OpenCode in native standalone mode so the private server
receives this launch's Databricks plugin configuration instead of attaching to
an existing background service. Pass `--no-standalone` before the native
OpenCode arguments to use its background service explicitly.

Arguments after the wrapper options are forwarded to OpenCode.

```sh
dbx code --profile MY-PROFILE -- run --model databricks/auto "Review this repository."
dbx code --config-file ~/.databrickscfg
```

The interactive command defaults to `databricks/auto` and retains OpenCode's
native model picker. An explicit inline OpenCode model remains authoritative.
OpenCode 2.4.5 accepts `--model` on its `run` subcommand rather than on the
interactive root command.

The launcher requires a configured corporate package registry for every
installation.

## Configure authentication

Pass `--profile` or `--config-file` to the launcher when an explicit override is
needed. The launcher passes those common options to the plugin. The plugin calls
`@dbx-tools/auth`, which owns normal profile, config-file, host, token, runtime,
and environment resolution. The launcher does not run `dbx auth` or start a
separate authentication flow.

The launcher merges the installed plugin into existing
`OPENCODE_CONFIG_CONTENT`. It preserves other OpenCode fields and plugins and
writes only supplied non-secret profile and config-file options into the plugin
entry. Credentials remain with the auth package and are refreshed at OpenCode's
model and HTTP request boundaries without interactive login.

## Select a model

The Databricks provider exposes compatible real GPT and Claude catalog models
plus these virtual selectors.

`dbx code` enables OpenCode's native free-model filter. The provider continues
to expose every compatible workspace-accessible Databricks model.

| Model                | Setting   | Selection behavior                                                                |
| -------------------- | --------- | --------------------------------------------------------------------------------- |
| `databricks/auto`    | AI Decide | Chooses the model, supported reasoning effort, and route for the current request. |
| `databricks/prophet` | Maximum   | Prioritizes quality for difficult or high-consequence work.                       |
| `databricks/elite`   | Advanced  | Balances quality and execution efficiency for complex implementation and review.  |
| `databricks/jackal`  | Fast      | Prioritizes response time for focused questions, searches, and small changes.     |
| `databricks/grunt`   | Economy   | Prioritizes cost for bounded, repetitive, and routine work.                       |

Selecting a real model bypasses AI Decide. Virtual selectors retain independent
session and child-session affinity through tool loops. Adaptive mode reconsiders
the model at a new persisted user turn.

The plugin keeps bounded process-local activity for each real model. Each new
AI Decide call receives completed call counts, failure counts, and HTTP status
counts from the previous five minutes. Profile fallback attempts are counted
individually, so a recovered 429 remains visible. AI Decide uses this only to
distribute close choices and avoid temporary failures; it does not lower a
model's permanent catalog quality or override required capabilities.

Configure routing through plugin options or the corresponding environment
variables.

| Plugin option      | Environment variable            | Purpose                                                     |
| ------------------ | ------------------------------- | ----------------------------------------------------------- |
| `fallbackProfiles` | `DATABRICKS_FALLBACK_PROFILES`  | Ordered profiles that serve a rate-limited model request.   |
| `routingMode`      | `DATABRICKS_ROUTING_MODE`       | `adaptive`, `turn`, `session`, or `step` routing frequency. |
| `routingTimeoutMs` | `DATABRICKS_ROUTING_TIMEOUT_MS` | AI Decide timeout.                                          |
| `allowedModels`    | `DATABRICKS_ALLOWED_MODELS`     | Restrict eligible real catalog models.                      |
| `auxiliaryModel`   | `DATABRICKS_AUXILIARY_MODEL`    | Real model for title and transient generation requests.     |
| `responsesBaseUrl` | `DATABRICKS_RESPONSES_BASE_URL` | Same-workspace Unified Responses base URL override.         |

## Fall back to other profiles on rate limits

Repeat `--profile` to list profiles in order. The first profile authenticates
the session, and each later profile serves the same model when the previous one
returns HTTP 429.

```sh
dbx code --profile PRIMARY --profile SECOND --profile THIRD
```

The plugin reuses the model gateway's profile fallback, so cooldowns are kept
per workspace and model, `Retry-After` and Databricks error bodies set the
cooldown, and a cooling profile is skipped on later requests. Plugin users set
`profile` and `fallbackProfiles` instead.

AI Decide runs once. With `databricks/auto` the chosen model stays fixed for the
turn: a 429 on profile 1 replays the same model on profile 2, then profile 3,
inside the same OpenCode request. When every profile is limited, OpenCode
receives the real 429 with a `Retry-After` for the earliest recovery and applies
its native retry policy. Other HTTP errors, including 401 and 400, return to
OpenCode unchanged. A profile whose credentials or connection fail before any
response is skipped for a short time and the next profile serves the request.

Limits: cooldowns are kept per workspace, so profiles should point at different
workspaces. The AI Decide routing call itself uses the primary profile.

## Use the plugin directly

Applications that already own an OpenCode installation can install
`@dbx-tools/code` and register the `@dbx-tools/code/plugin` export through
OpenCode's native plugin configuration.

```json
{
  "plugins": [
    {
      "package": "@dbx-tools/code/plugin",
      "options": {
        "profile": "MY-PROFILE"
      }
    }
  ]
}
```

The plugin uses published dbx-tools and OpenCode APIs and runs inside the
existing OpenCode process through native hooks.

## Runtime boundaries

OpenCode continues to own files, shell commands, tools, MCP servers,
instructions, permissions, history, subagents, and compaction. The plugin changes
model registration, selection, authentication, and the direct inference request.
The original native inference messages and request body pass through unchanged.

Title and transient generation requests use a configured or inexpensive eligible
real model without an AI Decide call. A configured real compaction model remains
authoritative. If compaction still references a virtual selector, the plugin
chooses a quality-ranked real model independently from the primary session
affinity.

OpenCode 2.4.5 resolves the model before the current request exposes every live
tool detail to the plugin. Routing therefore uses persisted session messages and
catalog tool capability at that boundary. The full native tool set remains
available after resolution.
