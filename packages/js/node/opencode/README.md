# @dbx-tools/opencode

Installs the supported OpenCode CLI globally, updates it when `dbx opencode` runs,
and idempotently adds the dbx-tools model-provider and AI Decide plugins to the
user's global OpenCode configuration.

The package contains no provider or routing implementation. Those live in
`@dbx-tools/opencode-model-provider` and `@dbx-tools/opencode-ai-decide`, which
can also be installed and configured independently.

## Install and configure OpenCode

Use the owning `dbx opencode` command. It installs or updates the supported global
OpenCode version and upserts both plugin paths without replacing unrelated
global settings.

```sh
dbx opencode --profile MY-PROFILE -- models
```

Existing options for each plugin survive later launches, including a plain
`dbx opencode` invocation. Explicit profile or config-file arguments replace
only those saved fields; they do not reset routing or model-discovery settings.
Each upsert replaces prior dbx-tools capsule generations instead of loading
multiple provider and AI Decide versions together.
Once configured, bare `opencode` uses the same global plugins without this
launcher.

For background-service launches with `--no-standalone`, the launcher restarts
OpenCode once when the managed plugin installation changes. Later launches with
the same installation issue OpenCode's supported configuration reload before
continuing. Installed plugins are referenced through their immutable,
content-addressed plugin capsule rather than mutable global `node_modules`
paths. The capsule reconstructs the installed runtime dependency graph from
immutable Bun cache packages and exact local snapshots when the cache differs.
It materializes package contents as real files while linking dependencies
within the capsule, so OpenCode loads the capsule path instead of canonicalizing
plugin entrypoints back to Bun's package cache.

This lets an externally managed, long-running OpenCode server load one
consistent provider and AI Decide module graph after a dbx-tools upgrade
without requiring that server process to restart.

`dbx update` upgrades the global CLI only. The next `dbx opencode` launch
applies the new plugins through the process described above. Servers that watch
the global configuration, including Paseo's, load the changed capsule paths
without an explicit reload.

Repeat `--profile` to publish profile-scoped model IDs.

```sh
dbx opencode --profile PRIMARY --profile SECONDARY -- models
```

## Launch native OpenCode arguments

Arguments after `--` pass to OpenCode unchanged. Standalone mode is the default.

```sh
dbx opencode --profile MY-PROFILE -- run --model databricks/auto "Review this repository."
```

## Embed the launcher

Import `OpenCodeOptionsSchema` from `@dbx-tools/opencode/options` to parse
launcher options without loading installation or configuration code. Load
`runOpenCode` from `@dbx-tools/opencode` when ready to launch. The launcher
resolves plugin paths without importing either plugin's runtime.
