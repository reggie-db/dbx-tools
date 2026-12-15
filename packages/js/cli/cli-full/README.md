# `@dbx-tools/cli-full`

Complete distribution of the dbx CLI, including every optional feature command.

## Run one-off commands

Use it for one-off commands:

```bash
bunx @dbx-tools/cli-full@latest brand --help
```

## Install the complete CLI

Or install it in a workspace:

```bash
bun add -D @dbx-tools/cli-full
bun run dbx-full --help
```

<!-- cli-reference:start -->

## Command reference

### `dbx`

Databricks developer tools: workspace lifecycle, AppKit env, auth, brand generation, tunnels, and local proxies

```sh
dbx [command]
```

#### Commands

| Command                    | Description                                                             |
| -------------------------- | ----------------------------------------------------------------------- |
| `projen [projenArgs...]`   | Bootstrap or repair a dbx-tools workspace, then forward to projen       |
| `opencode [args...]`       | Run native OpenCode with Databricks models and AI Decide routing        |
| `update [args...]`         | Upgrade the globally installed dbx CLI                                  |
| `dev [args...]`            | Discover, link, and supervise local development packages                |
| `appkit [args...]`         | AppKit helpers (env: print the environment an AppKit app resolves)      |
| `auth [args...]`           | Authenticate to Databricks and manage OAuth tokens                      |
| `brand [args...]`          | Research and export a portable brand package                            |
| `tunnel [args...]`         | Run a public portr tunnel with an email-OTP gate                        |
| `lakebase-proxy [args...]` | Run the Node Databricks Lakebase PostgreSQL proxy                       |
| `auth-proxy [args...]`     | Run a local proxy that adds Databricks credentials to upstream requests |
| `model-gateway [args...]`  | Run the foreground AppKit Databricks model gateway                      |
| `genie [args...]`          | Run managed Genie Code through a local Databricks model gateway         |
| `graphiti [args...]`       | Run Graphiti or manage its current-user desktop service                 |

### `dbx projen`

Bootstrap or repair a dbx-tools workspace, then forward to projen

```sh
dbx projen [projenArgs...]
```

#### Arguments

| Argument     | Description                                 |
| ------------ | ------------------------------------------- |
| `projenArgs` | Projen task and arguments, for example sync |

### `dbx opencode`

Run native OpenCode with Databricks models and AI Decide routing

```sh
dbx opencode [args...]
```

#### Arguments

| Argument | Description                     |
| -------- | ------------------------------- |
| `args`   | arguments forwarded to opencode |

### `dbx update`

Upgrade the globally installed dbx CLI

```sh
dbx update [args...]
```

#### Arguments

| Argument | Description                   |
| -------- | ----------------------------- |
| `args`   | arguments forwarded to update |

### `dbx dev`

Discover, link, and supervise local development packages

```sh
dbx dev [args...]
```

#### Arguments

| Argument | Description                |
| -------- | -------------------------- |
| `args`   | arguments forwarded to dev |

### `dbx appkit`

AppKit helpers (env: print the environment an AppKit app resolves)

```sh
dbx appkit [args...]
```

#### Arguments

| Argument | Description                   |
| -------- | ----------------------------- |
| `args`   | arguments forwarded to appkit |

### `dbx auth`

Authenticate to Databricks and manage OAuth tokens

```sh
dbx auth [args...]
```

#### Arguments

| Argument | Description                 |
| -------- | --------------------------- |
| `args`   | arguments forwarded to auth |

### `dbx brand`

Research and export a portable brand package

```sh
dbx brand [args...]
```

#### Arguments

| Argument | Description                  |
| -------- | ---------------------------- |
| `args`   | arguments forwarded to brand |

### `dbx tunnel`

Run a public portr tunnel with an email-OTP gate

```sh
dbx tunnel [args...]
```

#### Arguments

| Argument | Description                   |
| -------- | ----------------------------- |
| `args`   | arguments forwarded to tunnel |

### `dbx lakebase-proxy`

Run the Node Databricks Lakebase PostgreSQL proxy

```sh
dbx lakebase-proxy [args...]
```

#### Arguments

| Argument | Description                           |
| -------- | ------------------------------------- |
| `args`   | arguments forwarded to lakebase-proxy |

### `dbx auth-proxy`

Run a local proxy that adds Databricks credentials to upstream requests

```sh
dbx auth-proxy [args...]
```

#### Arguments

| Argument | Description                       |
| -------- | --------------------------------- |
| `args`   | arguments forwarded to auth-proxy |

### `dbx model-gateway`

Run the foreground AppKit Databricks model gateway

```sh
dbx model-gateway [args...]
```

#### Arguments

| Argument | Description                          |
| -------- | ------------------------------------ |
| `args`   | arguments forwarded to model-gateway |

### `dbx genie`

Run managed Genie Code through a local Databricks model gateway

```sh
dbx genie [args...]
```

#### Arguments

| Argument | Description                  |
| -------- | ---------------------------- |
| `args`   | arguments forwarded to genie |

### `dbx graphiti`

Run Graphiti or manage its current-user desktop service

```sh
dbx graphiti [args...]
```

#### Arguments

| Argument | Description                     |
| -------- | ------------------------------- |
| `args`   | arguments forwarded to graphiti |

<!-- cli-reference:end -->
