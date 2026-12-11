# @dbx-tools/cli-service

Add current-user service installation, lifecycle commands, optional uv-managed
Python dependencies, and a tray menu to a Commander CLI. The managed command
continues after its terminal closes on macOS, Linux, and Windows.

## Add service commands

```ts
import {
  buildConfiguredServiceCommand,
  buildServiceCommand,
  defineService,
} from "@dbx-tools/cli-service";
import { Command } from "commander";

const program = new Command("example");
program.addCommand(
  buildServiceCommand(
    defineService(import.meta.url, {
      command: { arguments: ["serve"] },
      menu: [{ type: "url", label: "Open App", url: "http://127.0.0.1:4400" }],
    }),
  ),
);
await program.parseAsync(process.argv);
```

`defineService` uses the owning package's name, version, and default executable.
Use `command.binName` when the package has multiple executable entries. Set
`command.executable` to run an existing external program instead of compiling a
package entrypoint. Managed commands default `NODE_ENV` to `production`. An
explicit `command.environment.NODE_ENV` overrides it.

When executing a service command, the host captures its current
`NODE_ENV` in `DBX_TOOLS_SERVICE_START_NODE_ENV` before applying command overrides.
The saved variable is omitted when `NODE_ENV` was absent; an empty value is preserved.
Services that launch development tools can restore that original runtime mode for
a child without changing their own production environment:

```ts
import { serviceStartEnv } from "@dbx-tools/cli-service";
import { spawn } from "node:child_process";

spawn("node", ["worker.js"], { env: serviceStartEnv() });
```

`serviceStartEnv` returns a copy with the original `NODE_ENV` restored, or removed
when no saved value exists, and removes the transport variable. Other variables,
including `UV_*`, are unchanged.

Set `pythonPackage` when the compiled service command needs a Python runtime:

```ts
defineService(import.meta.url, {
  pythonPackage: { name: "example-runtime" },
  command: { arguments: ["serve"] },
});
```

During installation, the service creates an isolated uv environment under its
data directory, installs the Python distribution at the service version, and
sets `PYTHON` to that environment's interpreter. `pythonPackage.python` selects
the Python version uv manages and defaults to `3.11`. uv must be available on
`PATH` during installation. Uninstalling the service removes the environment
with the rest of the service-owned data.

Local-project installations preserve package extras and companion dependencies.
Offline installations resolve only from uv's cache and fail immediately when a
required artifact is unavailable.

`command.options` accepts either a concrete option object or a Zod object
schema. Objects serialize their current values. Schemas parse `{}` and serialize
their defaults. Boolean values become positive or negated flags, arrays become
repeated flags, and `undefined` values are omitted:

```ts
defineService(import.meta.url, {
  command: {
    arguments: ["serve"],
    options: {
      host: "127.0.0.1",
      port: 4400,
      telemetry: false,
    },
  },
});
```

When service installation needs options owned by the consuming CLI, use
`buildConfiguredServiceCommand`. It adds the schema to `service install` and
passes the parsed values to the definition factory:

```ts
program.addCommand(
  buildConfiguredServiceCommand(
    defineService(import.meta.url, {}),
    OptionsSchema,
    (options, serviceOptions) => serviceDefinition(options, serviceOptions),
  ),
);
```

The first argument is the stable service definition used to locate installed
state. Its ID, owning package, and data directory must match the configured
definition. Lifecycle commands, including `reinstall`, do not parse the install
schema or require its original flags. For options already bound to a parent
Commander command, use `buildServiceCommand({ definition, configure })`; only
`install` calls `configure`.

## Install and manage the service

For the example program above:

```sh
example service install
example service reinstall
example service status
example service logs -- tail -f
example service uninstall
```

Arguments after `--` run as a command with the service log path appended, so
`logs -- cat` prints the log and `logs -- tail -f` follows it.

The service belongs to the current user. Login startup uses a LaunchAgent on
macOS, an XDG autostart entry on Linux, and a Startup command on Windows. Package
entrypoints are compiled with Bun into versioned, per-install generations under
`~/.dbx-tools/bin`; Python environments use the same versioned generation under
the service data directory, and each host generation carries its matching tray
executable. Installing on macOS unloads any stale LaunchAgent definition, clears
any persisted disabled override, and starts the current generation through
launchd. Concurrent service installs serialize both service replacement and
updates to the shared runtime dependency directory.

Services may provide an authentication preflight that runs before their managed
command. The install-time `waitForAuth` mode defaults to `auto`: the owning CLI
decides whether an applicable auth source exists, `true` requires a preflight,
and `false` skips it. The host stays responsive to status and stop requests while
the preflight waits.

The startup entries do not supervise the host, so the host restarts a preflight
or managed command whenever it exits on its own, waiting 1s, 2s, 5s, 10s, 30s,
then 60s between consecutive failures. Each restart is recorded in `host.log`.
Quitting from the tray or running `stop` ends the host without a restart.

`restart` stops and starts the installed executable. It does not rebuild it.
After upgrading a consuming package, run `reinstall` to rebuild it using the
previous installation settings. It preserves the managed command's arguments,
configured environment, working directory, authentication preflight, tray menu, and Python
installation settings. Package-owned executable paths are resolved against the
current package location, and unpinned Python distributions use its current
version. The service data directory and logs are not uninstalled.

Each successful installation saves a versioned rebuild receipt inside
`service.json`, alongside the installed runtime definition. The receipt contains
the original uncompiled service definition and installer settings, rather than
the shell invocation or the entire environment. Service definitions remain
responsible for keeping credentials out of arguments and using secret-file
references where available. The file is written with owner-only permissions.

Omitted reinstall options retain their saved values, including an installation
that did not start the service. Explicit installer overrides become the defaults
for subsequent reinstalls:

```sh
example service reinstall --no-start --offline
```

Runtime options and authentication readiness mode are preserved during reinstall.
Use `install` with the complete desired configuration to change them. Reinstall
rejects explicitly supplied parent-command flags rather than ignoring them.

Installations created before receipt support need one `install` with their
original options before `reinstall` can be used. Missing receipts are reported
without changing the installation; runtime configuration is not reverse-parsed
to guess the missing installer inputs.

## Customize the tray menu

The default tray menu shows the program name and version and offers `Quit`.
Add URL, command, or separator items through the service definition. Custom
command items can select a package binary or an external executable in the same
way as the main service command.

Use this package when adding service support to another CLI so users get the
same installation, lifecycle commands, and tray behavior. The generated
reference uses `<cli>` as a placeholder for the consuming program's name.

<!-- cli-reference:start -->

## Command reference

### `<cli> service`

Install and manage the <cli> desktop service

```sh
<cli> service [command]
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

### `<cli> service install`

Install the service for the current user and start it

```sh
<cli> service install [options]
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

### `<cli> service reinstall`

Rebuild the service with the current package and saved installation settings

```sh
<cli> service reinstall [options]
```

#### Options

| Option                     | Description                                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `--start`                  | Start the service after installation.                                     |
| `--no-start`               | Disable start the service after installation.                             |
| `--python-project <value>` | Local Python project installed instead of the registry package.           |
| `--offline`                | Install Python packages from the uv cache without network access.         |
| `--no-offline`             | Disable install python packages from the uv cache without network access. |

### `<cli> service start`

Start the installed service

```sh
<cli> service start
```

### `<cli> service stop`

Stop the running service

```sh
<cli> service stop
```

### `<cli> service restart`

Restart the installed service

```sh
<cli> service restart
```

### `<cli> service status`

Print service installation and process state as JSON

```sh
<cli> service status
```

### `<cli> service logs`

Print the service log path or append it to a command

```sh
<cli> service logs [command...]
```

#### Arguments

| Argument  | Description                                              |
| --------- | -------------------------------------------------------- |
| `command` | Command and arguments to run before the service log path |

### `<cli> service uninstall`

Stop and remove the service for the current user

```sh
<cli> service uninstall
```

<!-- cli-reference:end -->
