# @dbx-tools/dev

Discover local JavaScript packages, map their exact exports into Bun during
development, and supervise development commands with `@dbx-tools/dev`.

## Discover local packages

```ts
import { discoverPackages, packageDiscoveryCachePath } from "@dbx-tools/dev/packages";

const snapshot = await discoverPackages({
  root: [process.env.HOME!],
  include: ["Projects/**"],
  exclude: ["**/archived/**"],
});

console.log(packageDiscoveryCachePath({ root: [process.env.HOME!] }));
console.log(snapshot.packages);
console.log(snapshot.duplicates);
```

Discovery defaults to the home directory. It prunes dependencies, generated
outputs, hidden paths, and operating-system application data while retaining
source-oriented paths such as `lib`, `tests`, `examples`, and non-hidden
`scratch` directories.

Snapshots are cached for 10 seconds under
`~/.dbx-tools/dev/cache/<settings-hash>/index.json`. A stale snapshot first
compares manifest paths and filesystem stats. It does not reread manifests when
that inventory is unchanged. Cache refreshes use a settings-scoped interprocess
lock and atomic publication.

## Link local packages in Bun

Install the package so Bun can resolve the preload before local mappings exist:

```sh
bun add --dev @dbx-tools/dev
```

Run an application with local packages:

```sh
NODE_ENV=development dbx dev \
  --link \
  --link-root "$HOME/Projects/github-reggie-db/dbx-tools" \
  --link-root "$HOME/Projects/github-reggie-db/dbx-slides" \
  --link-consumer-packages "@databricks/appkit" \
  -- bun --cwd packages/server/api src/server.ts
```

Or configure the preload directly:

```toml
# bunfig.toml
preload = ["@dbx-tools/dev/register"]
```

```sh
export NODE_ENV=development
export DBX_TOOLS_DEV_LINK=true
export DBX_TOOLS_DEV_PACKAGE_ROOT="$HOME/Projects"
bun run app.ts
```

The linker registers exact root and explicit subpath exports with Bun's
`builder.module()` API. It resolves runtime conditions in `bun`,
`development`, `import`, then `default` order. Wildcard exports are reported
but not registered. Duplicate package names select the shortest directory path
and then lexical order unless duplicate handling is configured to fail.

The preload remains inactive unless `NODE_ENV=development` and development
linking is enabled.

## Supervise a development command

```sh
dbx dev --watch -- bun server/server.ts
```

Linking and watching compose around the same backend command:

```sh
NODE_ENV=development dbx dev \
  --link \
  --link-root "$HOME/Projects/github-reggie-db/dbx-tools" \
  --link-root "$HOME/Projects/github-reggie-db/dbx-slides" \
  --link-consumer-packages "@databricks/appkit" \
  --watch \
  --watch-service ./scripts/dev-services.ts \
  -- bun --cwd packages/server/api src/server.ts
```

The `dbx-dev-watch` executable provides the same runtime directly:

```sh
dbx-dev-watch bun server/server.ts
```

For AppKit applications, the supervisor traces the backend module graph. Client
and UI-only changes remain with Vite HMR, while backend graph changes restart
the command. Persistent development services remain active across backend
restarts. Pause mode records pending backend changes for the terminal and the
`devLoopPlugin()` browser status client.

Generated AppKit Vite configuration imports the plugin from
`@dbx-tools/dev/watch`.

## Operational limits

- Package discovery requires `rg` on `PATH`.
- Directory symlinks are not followed.
- Includes filter results after enabled ignore groups prune traversal.
- The linker supports exact exports only; wildcard export expansion remains the
  package manager's responsibility.
- Linking applies to the backend Bun command after `--`. Bun package scripts,
  watcher services, browser bundlers, and nested Bun processes do not inherit
  the runtime mapping. Pass the backend entrypoint directly when it needs local
  package mappings.
- The watcher delegates process-tree shutdown and repeated-interrupt escalation
  to `@dbx-tools/core`.
