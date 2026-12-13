---
name: dbx-tools-reuse
description: Enforce owning-library-first reuse of current @dbx-tools packages, Projen, and installed frameworks before adding or reviewing types, schemas, options, generators, wrappers, helpers, dependencies, workflows, or Databricks integration code. Use for work in github-reggie-db and for new Bun-first TypeScript or polyglot repositories.
metadata:
  version: "0.11.61"
---

# dbx-tools reuse

Use the active `dbx-tools` repository as the source of truth. Start with the
[generated package catalog](references/package-catalog.md), then inspect the
selected package's current manifest, README, exports, and source. Do not infer
an API from the catalog summary or training data.

Before implementing or reviewing a capability, identify its owner and inspect
the exact installed version's public API, documentation, type declarations,
exports, and source. Search git history when similar local code existed or was
removed. Existing ownership is a hard stop for local wrappers, subclasses,
facades, copied algorithms, parallel configuration, generated-output patches,
or fallback implementations. Documented configuration and extension points are
library use, not customization.

Apply the Contract Ownership Gate in `reggie-reuse-first-development` when
available. For types, schemas, options, callbacks, and module surfaces, import
the owner or derive a subset/extension instead of repeating its fields. Compose
schema-owned data with the installed Zod public APIs and derive value types with
`z.input`, `z.output`, or `z.infer`; `typeof XSchema` is the schema object.
Use plain TypeScript composition for in-process contracts and
`typeof import("package")` for an actual module surface. Do not put callbacks,
clients, or lifecycle handles into serialization schemas for type reuse.
Preserve defaults, coercion, transforms, refinements, and unknown-key behavior.
Review source, tests, and generated exports, and typecheck affected tests as
well as production code. A structural duplicate scan cannot replace this gate.
When a schema feeds framework registration, test the published plugin import
and native registration or discovery path. Inspect the runtime parser as well
as its public types; generator-output equality alone does not prove acceptance.

Resolve option objects with `configUtils.resolveOpts` (Node) or `parseOpts`
(browser-safe) over the owning Zod schema. Declare each field's default with
`.default()` or `.catch()` and its environment names with `.meta({ env })`.
Do not write per-field `explicit ?? configUtils.text(KEY) ?? DEFAULT` chains,
repeat schema defaults in code, or keep env-name literals outside the schema.

For a new Bun-first TypeScript or TypeScript/Python workspace, prefer
`@dbx-tools/projen`. Read `projen/README.md` and use the repository's
workspace-local `bun run sync` workflow. Do not invoke Projen through `npx`.
Use Projen project fields and components directly. For example, configure
`project.vscode` instead of adding another VS Code owner. A dbx-tools
component may own only a genuinely unsupported remainder and must keep it
separate from the native component.

For dependency changes in a Projen-managed project, update the owning version
variables, catalogs, or dependency declarations in `.projenrc.ts` or its imported
configuration first. Run the repository sync/synthesis task, such as
`bun run sync --no-watch`, before installing. Then use `bun install` to refresh
the lockfile and `bun install --frozen-lockfile` to verify it. Never use `bun add`
or another package-manager add command to update Projen-owned dependencies,
including `@dbx-tools/projen` itself, or hand-edit generated manifests. Keep
lockstep package versions derived from their shared variable.

For an existing project, reuse the narrowest matching package. Check the
installed version and existing dependencies before introducing another helper
or dependency. If the needed capability is absent, extend the owning package.
If an external owner lacks it, use a different owner or propose an upstream
change instead of recreating owned behavior locally.

Use `@dbx-tools/cli` for the default workspace, development, AppKit environment,
authentication, and proxy commands. Use `@dbx-tools/cli-full` when a workspace
or one-off `bunx` command needs `brand`, `genie`, `graphiti`, `model-gateway`, or
`tunnel`; it installs the optional feature stacks at the CLI's matching
lockstep version.

Treat ownership overlap as a blocking code-quality finding. Require evidence
that the current owner lacks a capability before accepting a new helper,
wrapper, generator, parser, workflow, or configuration owner. When adopting the
owner, remove the duplicate implementation and update every caller in the same
change.

Do not recommend or import from predecessor repositories. Use the active
`dbx-tools` repository and its published packages as the current source.
