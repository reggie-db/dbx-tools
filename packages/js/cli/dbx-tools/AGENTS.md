# AGENTS.md

Package-scoped rules. The repository-wide rules in the root [AGENTS.md](../../../../AGENTS.md) also apply. Update this file first when these behaviors change.

## Keep commands thin

The package that provides a capability owns its Zod option schemas, defaults, and a
function that runs it. This package owns:

- Commander wiring: command names, descriptions, arguments, and `addArgs` / `parseArgs` binding.
- The lazy import and first-use installation of each command's packages.
- Service definitions: the bin name, tray icon, menu, and serialized arguments.
- The process boundary: bins, exit codes, and what is written to stdout and stderr.
- The workspace bootstrap (`_bootstrap.ts`, `bun.ts`, `root.ts`, `_install.ts`), which runs before any workspace package is installed.

Put servers, proxies, stores, installers, supervisors, config writers, and output
shaping in the owning package. A capability with no owner gets its own package.
The owner must not depend on Commander or this package. Pass values only this
package knows, such as paths to its sibling bins, as arguments.

The README's "Use a command's runtime from Node" table lists each command's owning
entrypoint. Two owners need care when editing:

- The optional standalone model gateway registers `modelGatewayHttpRoutes()`.
  In-process inference uses `@dbx-tools/model-runtime` directly and never starts a listener.
- `@dbx-tools/genie-code` runs managed Genie Code. `@dbx-tools/genie` is the
  separate Genie Spaces driver.

Exceptions:

- `update` keeps its options here because it upgrades this package.
- `dev` forwards to the Commander program in `@dbx-tools/dev`, which also has its own bins (`decision-4`).

## Change a command's packages

`src/features/features.ts` lists the packages each command installs on first use,
and Projen derives this package's optional peers from it. List what the command's
modules import, plus optional peers of those packages that the command reaches.
Do not list packages the owner already depends on.
A command with listed packages always runs under Bun: a bin that starts under Node
relaunches itself, so command modules and their packages may use Bun APIs. Run `bunx projen` after editing it.

`test/runtime-dependencies.test.ts` enforces these rules. Run `bun run docs:cli`
after changing a schema or description, and review the generated command reference.
