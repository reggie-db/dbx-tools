---
id: doc-72
title: Schema-driven option resolution
type: other
created_date: '2026-12-11T22:43:56Z'
updated_date: '2026-12-23T18:06:16Z'
---
> Imported supporting material for [TASK-87](../../../tasks/task-87%20-%20Schema-driven-option-resolution.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: active
created: 2026-12-10
specs: none
---

# Schema-driven option resolution

## Scope

Option defaults and their merge with `configUtils` sources are implemented
separately in nearly every package. Replace the per-field
`explicit ?? text("KEY") ?? DEFAULT` chains and the parallel fill engines with
one schema-driven resolver. Zod `.default()`, `.catch()`, and `.meta({ env })`
carry field policy, and a single `configUtils.resolveOpts` fills values from
config sources.

Related: the bundle/configuration row in
[Core-first duplication cleanup](../../../../docs/work/enhancements/doc-70%20-%20Core-first-duplication-cleanup.md). Keep the
distinct async/sync bundle lifecycles described there.

Findings come from a read-only audit on 2026-12-10. Line numbers are from that
working tree and will drift. Re-locate each one before editing.

## Step 0: re-evaluate instructions before implementing

Do this before any code change. The audit was run from another repository's
session, which did not load this repository's `CLAUDE.md` or full agent
instructions.

1. Read `AGENTS.md` in full, root `CLAUDE.md`, `docs/agent-skills/dbx-tools-reuse`,
   `docs/shared-core.md`, `docs/cli-and-local-services.md`, and the package
   READMEs for `shared/core`, `node/core`, and `cli/args`.
2. For every decision and phase below, check whether those instructions
   contradict it. Pay particular attention to:
   - Barrel and export rules (`AGENTS.md`, "Code And Generation Rules"). Do
     they constrain removing flat exports such as `string` or `positiveInt`
     from `@dbx-tools/core`?
   - The Zod rules for serialization boundaries and the "no parallel
     interface" rule. Do they already require the hand-written JSON Schema to
     Zod conversions in Phase 4?
   - The config-utils module doc ("repository-wide owner for layered
     configuration"). Does placing field-metadata helpers in shared-core
     conflict with it?
   - The CLI documentation rules (`bun run docs:cli`, defaults in schema
     descriptions). Phase 2 and Phase 5 change generated help.
   - Release and breaking-change policy.
   - Python bundle generation rules (graphiti options are bundled).
3. Re-check that each finding still exists in current source. Other work may
   have fixed or moved it.
4. Record every contradiction or stale finding in the "Instruction review"
   section below, with the resolution: follow the instruction, update the
   instruction (update `AGENTS.md` first when changing future-agent behavior),
   or drop the finding. Ask the user when a contradiction is not clearly
   resolved by the instructions.

## Instruction review

Performed on 2026-12-10 against `AGENTS.md`, the root and repository
`CLAUDE.md`, `dbx-tools-reuse`, `docs/shared-core.md`,
`docs/cli-and-local-services.md`, and the `shared/core`, `node/core`, and
`cli/args` READMEs.

- **Barrel and export rules.** Barrels are generated; removing flat exports
  means changing the owning module and regenerating with `bunx projen`.
  "Remove obsolete APIs instead of adding compatibility aliases" (Repository
  Boundary) requires the Phase 6 removal and updating every in-repo caller in
  the same change. No contradiction.
- **Zod rules.** "Use Zod for every type that crosses a serialization
  boundary" and "never keep a parallel interface for a schema-owned shape"
  already require the Phase 4 JSON Schema conversions and the Phase 5
  `z.input` replacements. No contradiction; the plan follows the instruction.
- **config-utils ownership.** The module doc names config-utils the owner of
  "environment-name generation" and "scalar coercion policy". `parseOpts` in
  shared-core already duplicates both, which is the defect this plan removes.
  Resolution: shared-core `options.ts` owns the field descriptor, env-name
  derivation (`environmentKeys` moves there), and string coercion, because it
  is the only location both browser `parseOpts` and Node `resolveOpts` can
  import. config-utils keeps source layering, key scope/prefix expansion,
  secrets, and file sources. Update the config-utils module doc in Phase 1.
- **Env-name scope.** `AGENTS.md` says configUtils' default scope adds
  `DBX_TOOLS_`. The plan's "scope and prefix apply only when the caller passes
  them" is inaccurate: today `text(KEY)` with no options already adds the
  `DBX_TOOLS_` scope. Resolution: `resolveOpts` passes the caller's
  `ConfigOptions` to the same key expansion as `text()`, so each migrated
  call keeps exactly the names it accepts today (for example `ENV_ONLY`
  callers pass `ENV_ONLY`).
- **CLI documentation rules.** Phases 2 and 5 change generated help; run
  `bun run docs:cli` and commit the regenerated reference. No contradiction.
- **Release policy.** Lockstep releases and removal of obsolete APIs allow a
  breaking change. Releasing stays user-initiated; this plan does not run
  `bun run release`.
- **Python bundle.** `graphitiOptionOverrides` and the graphiti schemas are
  bundled. Regenerate the bundle from its owner after Phase 1 and Phase 5.
- **No cross-package re-exports.** `cli/args` must import env-name and field
  helpers from `@dbx-tools/shared-core`, not through `@dbx-tools/core`.

Stale or corrected findings:

- `parseOpts` returning only supplied keys is documented behavior ("Parse
  only supplied flag and environment values"). Its one consumer,
  `graphitiOptionsFromEnvironment`, relies on it to build overrides. Keep it;
  only the whitespace and number-coercion gaps are defects.
- The audit missed callers of the helpers removed in Phase 6:
  `node/email/src/config.ts`, `node/appkit/src/identity.ts`,
  `node/appkit/src/provision.ts`, `node/appkit/src/appkit.ts`,
  `node/appkit-memory/src/graphiti/_backend.ts`, and
  `packages/demo/server/server.ts`. They migrate in Phase 4.

## Status

Implemented on 2026-12-10, uncommitted and unreleased. All six phases have
landed in the working tree. Final repository validation and a breaking-change
release remain.

Implementation notes that differ from the plan below:

- `optionFields` reads the input-mode JSON Schema for types, and takes
  defaults from the output-mode document, because Zod drops `default` from
  input documents for preprocessed or piped fields such as listeners.
- `resolveOpts` ignores explicit keys outside the schema, so no caller strips
  AppKit base-plugin keys.
- `merge: "union"` combines the explicit value with the first configured
  source. Lookups therefore stay lazy, as the tunnel gate did before.
- `.meta({ env: [] })` disables environment lookup for a field. Fields with no
  env lookup today use it, so `resolveOpts` derives no new names.
- `explicitArgs(command, values?, sources?)` lives in `cli/args`.
- `listenClientUrl` lives in `cli/dbx-tools/src/_listen-url.ts`. It should
  move next to `formatListenAddress` in shared-core.
- `resolveBearerToken` lives in `node/auth-fetch/src/token.ts`, which owns the
  token-file logic.
- `WAIT_FOR_AUTH_DEFAULT` lives in `cli/service`. `databricksServiceAuth()`
  in `cli/dbx-tools` replaces the `?? "auto"` repeats.
- The appkit-generator `manifest.json` is not generated: AppKit's
  `defineManifest` rejects `env`, `description`, and `exclusiveMinimum`. A
  parity test checks it against `GeneratorConfigSchema` instead.
- Kept exported: `DatabricksEnvironmentNamesSchema`, which follows the
  `XSchema` + inferred type convention, and `appFile`, which
  `docs/appkit-backend.md` documents. Un-exported: `valueSchema`,
  `bundleResourceSchema`, `bundleAppSchema`, `appEnvEntrySchema`,
  `appSchema`, `flattenBundleEnv`, and `flattenAppEnv`.

Behavior changes beyond the invalid-value policy:

- Generator `maxSources` and `sourceMaxLength` above their maximum throw
  instead of being clamped.
- Non-integer tunnel TTLs are no longer floored.
- auth-proxy with both a bearer token and a token file uses the token, which
  matches model-gateway's order.
- Explicit plugin values that fail validation throw a plain `Error` that
  names the field and source, not a `ZodError`.
- CLI help shows coerced `.env` defaults (`4123`, not `"4123"`).
- The tunnel private app port also accepts `DBX_TOOLS_APP_PORT`.
- `resolveTunnelOptions` takes `frpPath` and `frpStripPrefix` directly.

Open follow-ups:

- Move `listenClientUrl` to shared-core.
- Add one shared "profile or profile list" schema; `service-auth.ts` and
  model-gateway each repeat the preprocess.
- The search Lakebase plugin's hand-written `CONFIG_SCHEMA` is not converted
  yet.
- `model/_ranking.ts` still repeats `model-catalog.ts:66`.

## Decisions

Confirmed by the user on 2026-12-10:

- **Old imperative helpers are removed after migration.** `string`, `boolean`,
  `positiveInt`, `positiveNumber`, `port`, and `list` go away once in-repo
  callers move. `text`, `textAsync`, and `name` remain for one-off lookups.
- **Invalid values throw.** The error names the env key and the source. Fields
  that must stay lenient declare `.catch(default)` explicitly. Today
  `positiveInt` and `port` silently fall back, and that changes.
- **`configUtils.resolveOpts` lives in node/core.** `parseOpts` stays in
  shared-core as the browser-safe flat-map variant. Both share one set of
  field, env-name, and coercion helpers.
- **No cross-package re-exports.** Added to `AGENTS.md` on 2026-12-10: a
  consumer that needs another `@dbx-tools/*` package's helpers adds that
  dependency.

## Findings

### Two fill engines that disagree

- `cli/args/src/args.ts` (`fields()` ~190-215, `fieldEnvKeys` ~271-275,
  `configValue` ~288-299) and `shared/core/src/options.ts` (`optionProperties`,
  `optionValues`, `optionEnvironmentNames`, `optionEnvironmentValue` ~399-480)
  both walk `z.toJSONSchema`, derive env names, and coerce.
- They derive env names differently. args uses `environmentKeys(key)` under
  `DBX_TOOLS` scope. `parseOpts` uses one `UPPER_SNAKE` name.
- They treat empty values differently. config-utils uses `trimToNull`.
  `parseOpts` skips only `""`/`null`/`undefined`, so a whitespace-only
  `DATABRICKS_CONFIG_PROFILE` makes `parseOpts` throw (verified).
- `parseOpts` returns only configured keys, so `.default()` values are
  dropped. It has no number coercion.
- `parseOpts`/`serializeOptsEnvironment` have one consumer:
  `shared/graphiti/src/options.ts`.

### Plugins bypass `.meta({ env })`

- No AppKit or node service package uses `.meta({ env })`. Each one
  hand-writes env names and runs its own fallback chain.
- In the tunnel, `.meta({ env })` in `cli/dbx-tools/src/tunnel/options.ts`
  (~37-69) is read only by Commander. The library path repeats the names as
  literals in `node/tunnel/src/auth.ts`, `frp.ts`, and `portr.ts`. Some names
  have no meta at all: `PORTR_TOKEN`, `PORTR_SERVER`, `PORTR_SSH_URL`,
  `FRP_PATH`, `FRP_STRIP_PREFIX`, `TUNNEL_AUTH_LOGOUT_REDIRECT`.

### Defaults declared twice

- `appkit-lakebox/src/config.ts:33` `.default(3_600)` and `:124`
  `positiveInt(..., 3_600)`.
- `appkit-web-search/src/config.ts:319-362`: Zod parse, then
  positiveInt/positiveNumber/boolean re-apply the same defaults. The describe
  strings at ~126-170 also hard-code the defaults.
- `appkit-model-gateway/src/gateway.ts:199-223`: seven
  `options.x ?? MODEL_GATEWAY_DEFAULTS.x`, where `MODEL_GATEWAY_DEFAULTS` is
  already `ModelGatewayOptionsSchema.parse({})`.
- `appkit-generator/src/config.ts:64-90` resolves field by field. The defaults
  live in `research.ts:39-46` and are hand-copied into `manifest.json`.
- `node/tunnel/src/auth.ts:95-188`: an 8-entry `DEFAULTS` object plus ~14
  `configUtils.x(config.x, KEY, TUNNEL_CONFIG) ?? DEFAULTS.x`.
- `node/tunnel/src/frp.ts:78-94` (443, `"wss"`, `/`) and `portr.ts:85`
  (`${server}:4444`) keep defaults in code.
- `genie-code/runtime.ts:186` `startupTimeoutMs: 60_000` duplicates
  `genie-code/options.ts:51`.
- `"auto"` waitForAuth appears in `installation.ts:37`, `service-auth.ts:20`,
  `definition.ts:183`, `service.ts:393`, and as `?? "auto"` in the
  model-gateway, auth-proxy, graphiti, and lakebase-proxy CLIs.
- Other literal defaults repeated in code:
  - mastra: `plugin.ts:482` `limit ?? 3` and `plugin.ts:1203,1659`
    `apiAccess ?? "scoped"`.
  - search: `lakebase-plugin.ts:156,196` `numResults ?? 20` and `:115,221`
    `textColumn ?? "text"`.
  - model: `_ranking.ts:16` repeats `model-catalog.ts:66`.

### Hand-written JSON Schema beside TS interfaces

- `search/src/config.ts:163-241`: `SEARCH_CONFIG_SCHEMA` (~79 lines) with no
  Zod.
- `appkit-mastra/src/config.ts:746-962`: `MASTRA_CONFIG_SCHEMA` (~200 lines)
  is hand-written for about 20 fields, with `z.toJSONSchema` mixed in for 4.
- `appkit-generator/src/config.ts:22-55`: interfaces with no schema.
- Hand types restating schemas: `appkit-web-search` `ResolvedWebSearchConfig`
  (~194-222), `model-gateway/cli.ts:43-45`, `service-auth.ts:32-38`.

### Values resolved twice

- The tunnel CLI resolves options in `addArgs`, then again in
  `resolveTunnelOptions`.
- `tunnel/options.ts:161-174` builds the gate config, mutates `publicDomain`,
  and resolves again.
- `tunnel/cli.ts:61-71` re-runs `resolveFrpConfig` only to inject `frpPath`
  and `frpStripPrefix`.
- The saved-route merge is written twice: `tunnel/cli.ts:78-108` and
  `routes.ts:110-126`.
- `node/tunnel/src/signing-key.ts:96-101` and
  `appkit-tunnel/src/signing-key.ts:82-86` both resolve the session cutoff and
  `TUNNEL_AUTH_JWT_SECRET`. Their warning strings are also duplicated.
- `appkit-tunnel/src/plugin.ts:112-113` re-queries configUtils to detect brand
  configuration.
- `search/src/config.ts:290,307` reads `SEARCH_COLUMNS` twice.
- `appkit-memory/src/config.ts:111-116` reads raw `config.graphiti` instead of
  the parsed value.
- `graphiti/cli.ts:99-101` and `genie-code/runtime.ts:103-104` re-parse
  already parsed options.

### CLI commands redoing the fill

- `auth-proxy/cli.ts:125-161` and `service/cli.ts:111-118` rebuild "explicit"
  values from `getOptionValueSource`.
- `model-gateway/cli.ts:66-69,109-112,160-169`: three hand-written omit lists.
- The bearer precedence (token > file > create) is written three times:
  `model-gateway/cli.ts:127-131`, `model-gateway/cli.ts:163-168`, and
  `auth-proxy/cli.ts:133-136`.

### Zod-internal duplication

- `shared/model-gateway/src/options.ts:335-354` re-declares five Smart Router
  fields from `:277-287`. It also has two profile schemas (~261-273) and a
  duplicated bearer refinement (~325-328, ~374-387).
- `shared/core/src/options.ts`:
  - `databricksText`/`databricksOptionMeta` are repeated 11 times (~117-170).
  - `LakebaseOptionsSchema.lakebaseEndpoint` duplicates the field in
    `DatabricksOptionsSchema`, though their `helpDefault` meta differs.
- `shared/graphiti/src/options.ts:78-83`: a `safeExtend` that only swaps one
  env name.
- `cli/service/src/installation.ts:46-61`: the same
  `removeDefault().optional().describe().meta()` copy for two fields.
- `node/auth-fetch/src/options.ts:241-244`: the `pathHost` default is applied
  after parse.
- Five local `text()` schema helpers: `lakebase-proxy/options.ts:15`,
  `graphiti/options.ts:22`, auth-proxy config-schema, `node/auth/config.ts:5`,
  and `auth-fetch/options.ts:35`. `node/tunnel/src/auth.ts:22` matches the
  same shape.
- The IPv6/loopback client-URL formatting is repeated in four places:
  `model-gateway/cli.ts:150-158`, `auth-proxy/cli.ts:226-230`,
  `genie-code/runtime.ts:136-139`, and `formatListenAddress`.

### Dead or near-dead exports

- `@dbx-tools/core` exports with no external consumer: `bundleResourceSchema`,
  `bundleAppSchema`, `appSchema`, `appEnvEntrySchema`, `valueSchema`,
  `appFile`. `flattenBundleEnv`/`flattenAppEnv` are used only internally and
  in tests.
- `DatabricksEnvironmentNamesSchema` is used only by its test and the barrel.
- `positiveNumber` has one consumer: `appkit-web-search/src/config.ts:338`.
- `bundleEnvEntrySchema` and `getBundlePath` are used by
  `scripts/demo-deploy.test.ts`. Keep them.

Estimated removable: about 400-550 lines. The new resolver adds about 120.

## Plan

### Phase 1: core API

`shared/core/src/options.ts`:

- `optionFields(schema)` returns one descriptor per field: key, type, env
  names, flag, helpDefault, default, merge mode.
- One env-name function and one coercion function, shared by `parseOpts` and
  the node resolver. Boolean uses `toBoolean`, number uses `toNumber`, and
  array uses `parseList`.
- Export `positiveIntSchema`, `positiveNumberSchema`, and
  `optionalTrimmedText`. Replace the private copies and the five local
  `text()` helpers.
- Collapse the `databricksOptionMeta` boilerplate.
- `parseOpts` treats whitespace-only values as absent.

`node/core/src/config-utils.ts`:

```ts
resolveOpts<S extends z.ZodObject>(
  schema: S,
  explicit?: Partial<z.input<S>> | null,
  options?: ConfigOptions,
): z.output<S>;
resolveOptsAsync(...): Promise<z.output<S>>; // awaits the secret source
resolveOptField(field, explicit, options);   // used by cli/args for help-time defaults
```

How each field resolves:

1. An explicit value wins. Strings go through `trimToNull`.
2. Otherwise take the first present value from `values(names, options)`. This
   is first-present, not first-valid. It is looked up one field at a time, so
   `databricks bundle validate` runs only on a miss. Validate failures are
   cached by `cachedRecord`.
3. Coerce, then parse with the field's own schema. A failure throws with the
   key and source in the message.
4. A missing value goes to `fieldSchema.parse(undefined)`, so `.default()` and
   `.catch()` apply.
5. `.meta({ merge: "union" })` list fields union across sources (tunnel
   `allow`, `forwardHeaders`, `gatePaths`, `publicDomains`).

Env names:

- `.meta({ env })` names are exact, in order.
- Fields without `env` use `environmentKeys(key)`.
- Scope and prefix apply only when the caller passes them, so current names
  do not change.

The sync variant throws on the secret source, as `text()` does. Check that
`.meta` survives `.pipe`, `.preprocess`, and `listenAddressSchema`'s
`.default`.

Tests:

- Parity between the two name engines.
- Laziness: no bundle spawn when env answers.
- Throw messages.
- Union lists.
- The async secret path.

### Phase 2: `cli/args` on the core resolver

- Replace `fields()`, `fieldEnvKeys`, and `configValue` with `optionFields`
  and `resolveOptField`.
- Keep help rendering layered `.env` values (`args.test.ts:75`), keep
  `helpDefault:false` deferral, and keep `schemaHelpDefault`, which
  `docs/scripts/cli-reference.mjs:62` reads.
- Add `explicitArgs(command, sources)` for `auth-proxy/cli.ts` and
  `service/cli.ts`.
- Run `bun run docs:cli` and commit the regenerated reference.

### Phase 3: tunnel stack

1. Low-risk dedupes:
   - One `resolveSigningKey` in node/tunnel. appkit-tunnel keeps only its
     cache store.
   - A `mergeSavedRoute` helper.
   - Compute `publicDomain` before a single resolve.
   - Pass `frpPath`/`frpStripPrefix` into `resolveTunnelOptions`.
   - Pass a brand-name fallback instead of re-querying in `plugin.ts`.
2. Convert `resolveAuthGateConfig`, `resolveFrpConfig`, and
   `resolvePortrConfig` to schemas with `.meta({ env })` and `.default()`.
   Add the missing env meta. Finish each with `Resolved*Schema.parse()`.
3. Keep the JWT secret lookup on the async path (`auth.ts:214-219`). Do not
   add a 32-byte check to `TUNNEL_AUTH_JWT_SECRET` silently.

### Phase 4: AppKit and node services

- Use one `resolveOpts` call each in `appkit-generator`, `appkit-web-search`,
  `appkit-lakebox`, `appkit-memory`, and `search`.
- In `appkit-model-gateway`, replace the seven fallbacks with one parse.
- Convert the `search` and `appkit-mastra` JSON Schemas to Zod with
  `z.toJSONSchema`.
- Generate the `appkit-generator` `manifest.json` from the schema.
- Add snapshot tests for published manifests and config schemas.
- Strip AppKit base-plugin keys before parsing `.strict()` schemas (lakebox,
  memory).
- Must keep throwing: email sender policy, search mode, web-search
  `urlPolicy`, `WEB_SEARCH_TOOLS` JSON, identity mode, `PGPORT`/`PGSSLMODE`.
- Keep the deliberate whitespace handling in `appkit/src/telemetry.ts:28-34`.

### Phase 5: CLI and shared schema cleanup

- model-gateway: declare the Smart Router fields once, unify the profile
  schemas, and keep one bearer refinement.
- Add a `WAIT_FOR_AUTH_DEFAULT` constant (or a helper that also absorbs
  `databricksServiceAuthCommand` calls), `resolveBearerToken`, and
  `listenClientUrl`.
- Use `z.input` in place of hand types.
- Replace the graphiti env-name override for the `safeExtend` copy.
  Regenerate the Python bundle (`packages/py/graphiti/.../_generated`), since
  `graphitiOptionOverrides` and the graphiti schemas are bundled.

### Phase 6: removal

- Delete the old imperative helpers and their tests.
- Un-export the dead core exports listed above.
- Update `docs/agent-skills/dbx-tools-reuse` and its package catalog.
- Release as a breaking change.

## Behavior changes kept out of scope

Each of these is a separate opt-in change. By default the plan changes only
the invalid-value policy.

- **Tunnel scope.** The tunnel uses exact names (`TUNNEL_CONFIG`). The JWT
  name (`auth.ts:125-128`), frp keys, and `APP_PORT` use the default
  `DBX_TOOLS_*` scope. Unifying changes which names are accepted.
- **Raw `process.env` reads.** These are `appkit-mastra` (`model.ts:413,475`,
  `agents.ts:1352`, `mlflow.ts`, `genie.ts:1003`),
  `postgres/src/topic-bus.ts:184-195`, and `node/tunnel/src/clients.ts:55,61`.
  `DATABRICKS_SERVING_ENDPOINT_NAME` is read through configUtils in
  web-search and raw in mastra. The default migration is `ENV_ONLY`, which
  changes nothing.
- **`appkit-mastra/src/monty-sandbox.ts:50`.**
  `boolean(undefined, "MONTY_FORCE_WASM")` may read dotenv, bundle, and app
  unintentionally.
- **Brand default.** Three fallbacks: `defaultBrandContext.name`,
  `"Databricks App"`, and `"this app"`.
- **Suspected bug.** `auth-proxy/cli.ts:151-158` treats only `cli` or `env`
  sources as explicit, so a `--config` JSON value overrides a scoped
  `DBX_TOOLS_AUTH_PROXY_UPSTREAM`. This contradicts the comment at ~117-119.
- **`TUNNEL_AUTH_MAX_ATTEMPTS`.** `maxAttempts` is the only numeric gate field
  without an env name.
- **Lakebase app detection.** `lakebase/src/client.ts:408`
  `isDatabricksApp()` is not equivalent to shared-core `isDatabricksAppEnv`.
  Do not swap them without a decision.

## Acceptance checks

- Step 0 instruction review is recorded above. Any instruction updates land
  in `AGENTS.md` first.
- Every option field has one default and one env-name declaration, both in
  its schema.
- No `@dbx-tools/core` export of the removed helpers remains, and no
  cross-package re-exports are added.
- `bun run check` passes, along with these tests:
  - `cli/args/test/args.test.ts`
  - `shared/core/test/options.test.ts`
  - `node/core/test/config-utils.test.ts`
  - `shared/graphiti/test/options.test.ts`
  - `shared/model-gateway/test/options.test.ts`
  - `cli/dbx-tools/test/tunnel-options.test.ts`
  - `node/tunnel/test/gate.test.ts`
  - `appkit-tunnel/test/signing-key.test.ts`
  - `cli/dbx-tools/test/tunnel-app.test.ts`
- Generated CLI reference, manifests, and the Python graphiti bundle are
  regenerated from their owners.
