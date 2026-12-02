# Use the dbx CLI and local services

The `dbx` CLI provides Databricks authentication, Lakebase proxying, Genie
Code, model gateways, Graphiti, gated tunnels, AppKit environment export, and
current-user services.

## Install and choose a command

```sh
bun add --global @dbx-tools/cli
dbx --help
```

The [CLI package guide](../packages/js/cli/dbx-tools/README.md) owns the
runnable workflows for each command. Its generated command reference owns
arguments, options, defaults, choices, and environment variables.

## Operate a service

Commands with a `service` group can install themselves under `~/.dbx-tools`:

```sh
dbx model-gateway service install --profile <profile>
dbx model-gateway service status
```

See [the CLI service guide](../packages/js/cli/service/README.md) for lifecycle,
storage, compilation, and platform behavior.
