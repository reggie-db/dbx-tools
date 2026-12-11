---
id: doc-152
title: 2026-12-06-audit-repository-ownership-and-quality - evidence
type: other
created_date: '2026-12-11T22:44:54Z'
updated_date: '2026-12-11T23:06:26Z'
---
> Imported supporting material for [TASK-11](../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Evidence

## Snapshot And Safety

- Date: December 6, 2026. Source checkout revision at handoff:
  `f7ed7466915c33b9c68cc6e44e4d13e0a778c5fa`.
- Shell Bun: 1.4.4; workspace-owned `bun run bun --version`: 1.4.5;
  Node: v25.9.0; OpenSpec: 2.2.0. Prefer the workspace binary for final gates.
- Initial tracked/dirty baseline was captured by the integrated owner in
  `/tmp/dbx-audit-start-status.bin`, `/tmp/dbx-audit-start.patch`, and
  `/tmp/dbx-audit-status-current.txt`. These are local recovery evidence, not
  release artifacts. Current inventory includes relevant untracked tunnel and
  adapter source, and deleted tracked source as tombstones.
- No secret file contents, credentials, or real secret-bearing argv were read
  by this audit-artifact pass. Reproductions use fixture credentials and isolated
  local homes, directories, sockets, and fake transports. No live tunnel, service,
  or user process was stopped by the artifact pass.
- The user-owned sync watcher can regenerate the original dirty checkout.
  Source/fix reports describe different concurrent local snapshots; their passing
  counts are not added together or treated as final integrated release evidence.
  The parent owns the validated release snapshot and one coordinated synthesis;
  the existing root checkout may be used once all owner changes are stable.
- `inventory.tsv` maps every tracked and relevant untracked path to one unit.
  Audit artifacts have a `self-audit-artifact` content fingerprint deliberately: recursively
  hashing the inventory into itself cannot produce a stable digest. Other files
  use SHA-256; missing tracked paths hash a deleted tombstone. No credentials,
  ignored dependencies/caches/build trees, or local agent worktrees are scanned.

## Source Reports

Reports were read in full and consolidated into the stable finding IDs. The raw
files below are ephemeral local paths; essential findings, reproductions, limits,
and dispositions are preserved in this change so those paths are not required
to understand the handoff. Source path lists support exact review-depth counts
in `coverage.md`; a listed bounded section is not full-body review.

| Report                                           | Owner/scope                                       | Evidence used                                                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/tmp/dbx-audit-foundations.md` and `-files.txt` | Shared, core/path/fs/cache/Postgres               | Six original findings, full-versus-partial source classifications, deterministic failure probes, baseline tests and honest gaps.                                                 |
| `/tmp/dbx-audit-node.md` and `-files.txt`        | Auth/Databricks/data/model/transport capabilities | Ten original findings; installed native declarations, runtime reproductions, corrected runner ownership and deep-review gaps.                                                    |
| `/tmp/dbx-audit-app-ui.md` and `-files.txt`      | AppKit/UI/demo                                    | Five original findings; schema/Ajv mismatch, native hooks, DNS enforcement, current-client stale state, scoped tests and gaps.                                                   |
| `/tmp/dbx-audit-remaining.md` and `-files.txt`   | Python, CLI args/services/commands                | Four confirmed service findings, four fixture booleans, full/partial source path classification, unproven shim candidates.                                                       |
| `/tmp/dbx-fix-transports-report.md`              | FRP/proxy owner                                   | Private independent config, HTTP/WS cleanup/recovery, one managed startup owner, parent integration requirements.                                                                |
| `/tmp/dbx-fix-web-http-integration.md`           | HTTP transport owner                              | Got DNS pinning, unchecked ALPN discovery, direct HeaderGenerator/TLS, current source/test validation and unrelated type blockers.                                               |
| `/tmp/dbx-fix-fetch-owner-types-report.md`       | Fetch/native AppKit contract owner                | Call-only injected fetch contract derivation, native callable Proxy preserving Bun static fetch API, URL/Request overloads and owner-patch integration requirement.              |
| `/tmp/dbx-tunnel-split-report.md`                | Runtime/adapter split owner                       | New package/caller/dependency owner map; schema/type derivation; consumer regression; retained native mounting gap.                                                              |
| `/tmp/dbx-fix-cli-service-report.md`             | CLI service control/runtime owner                 | Accepted-socket closure with response flush; user-scoped endpoint identity; owner-derived runtime slices; described protocol/status schemas and source/full test-project checks. |

## Validation Record

These results retain their actual scope and runner. A reported pass refers only
to the source at the time of that command. Initial mistakes and later corrections
remain visible rather than being relabeled product failures or silently erased.

| Command or lane                                       | Result / scope                                                                                                                                                  | Local raw log / limitation                                                                                                                                                                                                                                                              |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run slop:review` (configured `.slopconfig.yaml`) | Nonblocking warning; reported 1,124 analyzed files, not the full Git inventory. Three warnings were literal `~/` local skill-script paths, not product sources. | `/tmp/dbx-audit-slop-before.log`; do not count scan output as semantic coverage. Projen exclusion owner changed later; rerun in final snapshot.                                                                                                                                         |
| Bun shared + core/path/fs/cache/Postgres tests        | 536 pass, one skip, six config fixture failures / 64 files, 543 tests                                                                                           | `/tmp/dbx-audit-foundations-tests.log`; isolated initial rerun 11 pass/six fail.                                                                                                                                                                                                        |
| Corrected config + Projen fixture tests               | 22 pass, zero fail / three files                                                                                                                                | `/tmp/dbx-audit-projen-config-fixed.log`; fixture inherited app-mode env; isolated explicitly. Earlier bad compiler-default assertion retained in `/tmp/dbx-audit-projen-focused.log`.                                                                                                  |
| Corrected Node runtime Bun tests                      | 579 pass / 66 files                                                                                                                                             | `/tmp/dbx-audit-node-tests-corrected.log`; broad first invocation incorrectly included one Vitest-owned file and skipped two opt-in installers. Not an additional 579 tests to total.                                                                                                   |
| Search native Vitest fixture                          | Five pass                                                                                                                                                       | Run from search package: `bunx vitest run test/lakebase-plugin.test.ts`; initial Bun state error was wrong runner.                                                                                                                                                                      |
| AppKit/UI focused Bun tests                           | 80 pass / 13 files                                                                                                                                              | `/tmp/dbx-audit-app-ui-tests.log`; memory test typecheck separately failed and is not hidden by runtime passes.                                                                                                                                                                         |
| CLI/auth/model focused Bun tests                      | 159 pass / 16 files                                                                                                                                             | `/tmp/dbx-audit-primary-focused.log`; not all consolidated CLI commands.                                                                                                                                                                                                                |
| Foundation final focused tests                        | 128 pass / 11 files                                                                                                                                             | `/tmp/dbx-fix-foundations-final-tests.log`; email, email-template, and Postgres tests. Filesystem/browser fixes have separate focused evidence, not this run. Await final owner handoff before claiming any wider scope.                                                                |
| Managed FRP/proxy tests                               | 13 pass                                                                                                                                                         | `/tmp/dbx-fix-transports-tests.log`; no public Azure endpoint or binary download.                                                                                                                                                                                                       |
| Tunnel + AppKit adapter Bun tests                     | 90 pass, two opt-in installer skips / 14 files                                                                                                                  | `/tmp/dbx-split-tests-final.log`; runtime-root isolation regression included.                                                                                                                                                                                                           |
| Web-search full Bun suite                             | 66 pass / six files                                                                                                                                             | `/tmp/dbx-fix-web-http-all-tests.log`; DNS/TLS fixture traffic is local.                                                                                                                                                                                                                |
| Published README package-import tests                 | Five pass / 187 assertions                                                                                                                                      | `/tmp/dbx-audit-doc-exports.log`; runtime snippet behavior remains separate.                                                                                                                                                                                                            |
| Tunnel and adapter source TypeScript                  | Pass, separately                                                                                                                                                | `/tmp/dbx-split-runtime-types-final.log`, `/tmp/dbx-split-adapter-types-final.log`; source build excludes tests.                                                                                                                                                                        |
| HTTP source and focused source/test TypeScript        | Pass                                                                                                                                                            | `/tmp/dbx-fix-web-http-source-typecheck.log`, `/tmp/dbx-fix-web-http-focused-typecheck.log`; full generated test project had unrelated/other-owner diagnostics.                                                                                                                         |
| Native fetch contract focused tests                   | 56 pass                                                                                                                                                         | `/tmp/dbx-fix-fetch-tests-final.log`; auth-fetch and AppKit workspace-client fixtures, including URL input and preserving native fetch static APIs.                                                                                                                                     |
| Native fetch source and targeted test TypeScript      | Source packages and focused workspace test pass                                                                                                                 | `/tmp/dbx-fix-fetch-source-types.log`, `/tmp/dbx-fix-appkit-source-types.log`, `/tmp/dbx-fix-appkit-workspace-test-types.log`; full auth-fetch tests await canonical call-only owner patch; full AppKit tests expose old native-lifecycle/plugin-registry fixture fields.               |
| Foundation source/targeted test TypeScript            | Multiple focused passes                                                                                                                                         | `/tmp/dbx-fix-foundations-postgres-final-types.log`, `/tmp/dbx-fix-foundations-email-source-types.log`, `/tmp/dbx-fix-foundations-email-target-types.log`; broad ambient failures are separate.                                                                                         |
| Affected full test-project TypeScript                 | Not all passing                                                                                                                                                 | `/tmp/dbx-split-test-types-final.log`, `/tmp/dbx-split-adapter-test-types.log`, `/tmp/dbx-fix-web-http-typecheck.log`; transitive Bun Request/preconnect/Encoding and BetterAuth database contracts, plus fixture/rootDir issues. Integrated owner may fix later; no pass claimed here. |
| Targeted tunnel/adapter ESLint                        | Pass                                                                                                                                                            | `/tmp/dbx-split-lint-final.log`; existing legacy-config/tooling notices only. HTTP lint awaited declared HeaderGenerator dependency in its earlier run.                                                                                                                                 |
| Source documentation checker                          | Pass, no new undocumented exports in split snapshot                                                                                                             | `/tmp/dbx-split-source-docs-final.log`; generated API/README/link freshness still belongs to final snapshot.                                                                                                                                                                            |
| Local strict OpenSpec validation                      | Pass after behavioral deltas                                                                                                                                    | `backlog/docs validate audit-repository-ownership-and-quality --strict`; rerun after final task/report edits.                                                                                                                                                                               |

Later integration checkpoints supersede only the matching earlier result, not
all packages or the final release graph:

| Command or lane                                     | Result / scope                | Local raw log / limitation                                                                                                                                                                                                                |
| --------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI service complete Bun suite                      | 52 pass / 11 files            | `/tmp/dbx-fix-cli-service-all-tests.log`; idle/incomplete peers, response flush, actual process-tree shutdown, address isolation, wire validation, and status fixtures.                                                                   |
| CLI service source and full test-project TypeScript | Both pass                     | `/tmp/dbx-fix-cli-service-source-types.log`, `/tmp/dbx-fix-cli-service-test-types.log`; owner report also records changed-file ESLint and Prettier passes.                                                                                |
| Graphiti service regression                         | Six pass / one file           | `/tmp/dbx-audit-graphiti-tests.log`; fixture secrets remain outside child argv and schema-owned environment still reaches the managed command.                                                                                            |
| Generator/brand regression                          | 76 pass / 12 files            | `/tmp/dbx-generator-fix-tests.log`; enclosed white-detail preservation and saved-icon repair/image-model behavior. This does not claim every demo page received review.                                                                   |
| Generator source TypeScript                         | Pass                          | `/tmp/dbx-generator-fix-source-types.log`; full shared/node test-project checks still exposed ambient/native fixture issues in `/tmp/dbx-generator-fix-full-shared-test-types.log` and `/tmp/dbx-generator-fix-full-node-test-types.log`. |
| Integrated source compilation                       | Pass at owner checkpoint      | `/tmp/dbx-audit-compile2.log`, as reported by the integrated owner; excludes test projects and predates the last ambient-type fixes.                                                                                                      |
| Auth-storage affected test compilation              | Pass, integrated-owner report | `/tmp/dbx-audit-auth-types5.log` contains no diagnostics; no separate broad auth runtime pass inferred.                                                                                                                                   |
| Tunnel full test-project compilation                | Pass                          | `/tmp/dbx-audit-tunnel-test-types.log`; earlier split test-type errors remain historical evidence, not the current runtime-package result.                                                                                                |
| Configured final structural review checkpoint       | Pass; 1,123 files screened    | `/tmp/dbx-audit-slop-final.json`; 118 deficit files remain in the report. Verdict is not whole-repository semantic review.                                                                                                                |
| Tunnel and adapter README structural checks         | Both pass                     | `packageReadmeIssues` from `docs/scripts/repository-docs.mjs` returns no issues after user-guide prose cleanup.                                                                                                                           |
| Repository README generation/check                  | Blocked outside tunnel docs   | `/tmp/dbx-tunnel-docs-readmes.log`; `appkit-web-search/README.md` has a 124-word paragraph against the 120-word limit. Its owner must resolve it before the aggregate gate can pass.                                                      |

The remaining CLI/Python audit probe reported
`idleControlBlocksClose=true`, `differentUsersShareControlAddress=true`,
`argvContainsBearer=true`, `argvContainsDatabasePassword=true` using fixtures.
No installed service was contacted. It did not run the Python suite or a full
CLI compile. Source inspection alone does not establish exploitability.

The subsequent `bun run docs:link-check` attempt is blocked by that same
web-search README paragraph check before generated links are examined; see
`/tmp/dbx-tunnel-docs-links.log`. No successful link gate is inferred.

## Validation Ownership And Pending Delivery

This section records the initial handoff. Later verified-delivery and follow-up
sections supersede its pending integration and delivery gates; live/platform
limits are retained where they were not subsequently exercised.

`.projen/tasks.json` was inspected, not changed here. `test` combines ESLint,
nonmutating format, Python generated freshness/runtime checks, Python tests,
grouped unit/integration runners, and source/README docs. `build` adds synthesis,
precompile, incremental source compilation, packaging and related hooks to the
same validation lanes. Run required lanes once against the validated release
snapshot; do not reuse old local logs as that gate.

Generated source builds have separate test tsconfigs, but the aggregate compile
list is source-only. The observed test ambient errors therefore need explicit
affected test-project validation, not just the root source compile. Docs link
checking invokes README sync and is mutating; the integrated owner runs it in the
validated release snapshot along with CLI/API generation and generated freshness checks.

Still pending in this handoff: final full affected test compilation, complete
release-grade lanes, final changed-since-review/preservation comparison, release
publication, complete GitHub workflow, explicit-profile demo deployment, deployed
health/version, live multi-user authorization, and current Azure FRP/Portr server
verification. Two opt-in tunnel binary-download tests remain skipped. No command
here makes those completed.

The later user update includes all dirty work unless completely unfinished.
The integrated owner therefore reviews/tests existing generator/brand changes
for inclusion while preserving the original working checkout. Earlier read-only
reports' exclusions describe those workers' edit scope, not the final release
selection. Service findings now have a final owner report: 52 tests plus source
and complete test-project compilation pass. Accepted sockets close while normal
stop responses flush; endpoint identity includes the current user; protocol and
public status use their described schemas. Native installed service-manager and
Windows ACL behavior remain outside these local fixtures.
Graphiti service credentials now use the shared graphitiOptionsEnvironment owner
with no command arguments; the integrated owner reports six focused regression
tests passed, and the source/test boundary was inspected. Auth-storage removed
the handwritten SQLite/module facade and derives native database/pool types;
its affected test compilation now passes at the integrated-owner checkpoint.
Generator fixes preserve enclosed white foreground details and derive the
artwork repair mode from the owning shared request schema; 76 regression tests
pass, while final full test-project ambient-type integration remains pending.

## Evidence Freshness

The refreshed inventory maps the current content. The temporary initial inventory
JSON was overwritten, so it cannot establish a changed-since-initial hash comparison.
The original dirty patch and status remain preserved in `/tmp/dbx-audit-start.patch`
and `/tmp/dbx-audit-start-status.bin`. Concurrent source changes are candidates
for re-review, not automatic regressions. Audit report
fingerprints and canonical source fingerprints are different: the former prove
which local report was consumed, while the latter identify source invalidation.
Generated adapter manifests appeared through the user-owned watcher; only the
integrated owner's subsequent synthesis validates their final provenance.

## Final Integration Checkpoint

The normal root release and `demo:deploy` tasks are the delivery owners. The user
explicitly rejected a separate isolated deployment. The configured ignored
project environment resolves `FEVM-REGGIE-PIERCE-AWS`; every workspace operation
passes that profile explicitly. No release or deployment is claimed by this
checkpoint.

- Full production `compile` passes after the pool integration and native fetch
  fixes: `/tmp/dbx-audit-compile-release-snapshot.log`.
- Adapter full test types and generator full test types pass:
  `/tmp/dbx-audit-adapter-test-types-final.log` and
  `/tmp/dbx-audit-generator-test-types-final.log`.
- Mastra production/full test types pass; 129 Bun, 22 remote-skills and ten Vitest
  tests pass in their supported runners. Runtime reader/encoding contracts derive
  from native owners. `/tmp/dbx-mastra-child-*-final.log`.
- Model-protocol full source/test types pass; 61 protocol/gateway transport tests
  pass. Gateway full test types pass with its intentional reused fixture root
  widened for no-emit compilation. Deterministic discovery fixtures pass 13
  tests without catalog network access. No product timeout was increased.
- Auth-gate, tunnel, adapter, and CLI gate suite passes **143 tests**, with two
  opt-in binary-installer skips and zero failures, after database-scoped rate
  limits and the manual-pool adapter integration:
  `/tmp/dbx-audit-tunnel-final-runtime.log`.
- Owner-driven synthesis and corporate-registry install pass; lockfile
  normalization removed 2,241 private tarball URLs using the existing owner.
- Generated CLI references and link checks pass: 220 generated Markdown pages.
  The earlier web README blocker is fixed, not an outstanding delivery blocker.
- Earlier aggregate runs failed. One scheduling attempt removed native per-file
  isolation; the corrected Projen task uses `--parallel=1`. Those attempts are
  not release-grade passes. The final quiescent root suite remains required.
- Quiescent production compilation passes:
  `/tmp/dbx-audit-compile-final-verified.log`. Final AppKit test types pass,
  with eight Vitest and eight Bun telemetry tests; final CLI test types pass,
  with 30 changed-fixture tests. Both fixture owners report formatting and
  ESLint passes without suppressions or test exclusions.
- Quiescent lockfile, synchronized version, whitespace, and strict OpenSpec
  checks pass. All 44 nonempty changed generated test projects pass full no-emit
  typechecking; two empty generated test projects are not applicable:
  `/tmp/dbx-audit-all-test-projects-final.log`. Configured focused ESLint passes:
  `/tmp/dbx-final-parent-eslint-configured.log`. These are not aggregate results.
- The complete test-project sweep exposed additional stale fixtures. Corrections
  reuse native catalog parsing/version constants, RequestContext/UIMessage/Genie
  contracts, nullable result narrowing, and spawn return types. Injected browser
  gateway and Lakebox DNS callables derive the native fetch call signature;
  global/AI SDK fetch interception preserves native static APIs through Proxy.
  No test exclusions, timeout increases, or type suppressions were introduced.
- Parent-owned shared/Genie/browser fixtures pass 32 tests; Lakebox transport
  fixtures pass 44; core/search fixtures pass 54; model fixtures pass 54;
  changed UI fixtures pass 119 and final Genie/Mastra client fixtures pass 16.
  Logs: `/tmp/dbx-final-fixtures-bun.log`,
  `/tmp/dbx-final-lakebox-fixtures-bun.log`,
  `/tmp/dbx-final-core-search-fixture-runtime.log`,
  `/tmp/dbx-fix-model-final-tests.log`, `/tmp/dbx-ui-final-runtime.log`, and
  `/tmp/dbx-ui-final-mastra-client-runtime.log`. These overlap and are not a
  summed root-suite count. A mistaken Vitest project selection and an ESLint
  invocation without the repository's legacy-config environment failed before
  the supported Bun runner/configured ESLint reruns passed.
- Final configured structural review passes, screening 1,123 files with 118
  deficit files still reported: `/tmp/dbx-audit-slop-quiescent.json`. Its verdict
  does not close the pending semantic review dimensions.

The canonical inventory generator maps the current tracked and relevant untracked
paths, including the new adapter manifest. Audit artifacts use `-` fingerprints
to avoid self-reference, while canonical source uses SHA-256.
The deep-audit coverage tasks remain open; validated confirmed fixes do not
establish a completed semantic review of every repository unit.

## Deployment Runtime Regression

Release 0.11.28 passed the root test gate, was tagged at
`99046321629079cfef7640c8bb7059b59c563fe3`, and its standard demo deployment passed
the root build gate. Deployment `01f1f1d3230a1fb98ede8a8029254ff5` reported
`SUCCEEDED`, but the application state was `CRASHED`. Logs identify native email
manifest parsing, not tunnel transport or the authentication pool, as the startup
failure: `/tmp/dbx-demo-crash-release.log`.

The newly added native plugin-import/discovery regression failed before the fix
(`/tmp/dbx-email-manifest-before-fix.log`) and passes afterward through the public
package entrypoint (`/tmp/dbx-email-public-manifest-regression.log`, 25 tests).
Combined email config/sender checks pass 52 tests. Source and full test-project
types, configured ESLint, and formatting pass. The hosted login client was rebuilt
by its existing owner with pinned Bun; a second build has the same SHA-256.
Repository and generated skill guidance now require real native registration
coverage. See AUD-036; corrective release verification follows.

## Verified Delivery

- Release **0.11.29**, commit `9215c0afd38b9d14eca021347226c3c66dcc28a5`,
  is pushed to `main` with annotated tag `v0.11.29`. The normal root release
  transaction invoked the normal `demo:deploy` task with the explicit profile
  `FEVM-REGGIE-PIERCE-AWS`; no separate deployment implementation was used.
- Full root `test` and the deployment's normal root `build` gate pass, including
  source compilation, configured ESLint (18 warnings, zero errors), formatting,
  generated artifact checks, 114 Python tests, Bun/Vitest unit tests, integration
  tests, and source/README documentation checks. The normal build repeats its
  inherited test lanes; these are not independent counts. Log:
  `/tmp/dbx-audit-release-deploy-0.11.29.log`. All 44 nonempty changed test projects
  passed no-emit compilation before release; the changed email test project also
  passes after AUD-036. Two empty generated test projects are not applicable.
- GitHub Actions run **47722276371** is **completed/success**. Every job passes,
  including npm/PyPI publishing, documentation deployment, and final public
  publication verification. The earlier 0.11.28 run also completed successfully,
  but that version's unhealthy demo startup is explicitly superseded by 0.11.29.
- Final demo deployment `01f1f1d828cf11948ff8e60caf3b53e4` is **SUCCEEDED**;
  application **RUNNING**, compute **ACTIVE**. An authenticated request to the
  native `/health` endpoint returns HTTP **200**, `{"status":"ok"}`. Exporting
  `package.json` from the deployment artifact's immutable source snapshot confirms
  `@dbx-tools/demo` version **0.11.29**. Metadata and version evidence:
  `/tmp/dbx-demo-deployment-final.json`,
  `/tmp/dbx-deployed-demo-package-final.json`, and
  `/tmp/dbx-demo-health-final.json`. RAW export was rejected for a FILE asset;
  the supported AUTO export succeeded.
- The Kanna restart interrupted the original local release wrapper during final
  Lakebase grants, after deployment and validation had passed. The standard
  `bun run demo:deploy -- --profile FEVM-REGGIE-PIERCE-AWS --no-validation` task
  completed with exit zero on retry, including all four Lakebase grant targets.
  The flag reuses the already-passed full validation for identical product source;
  intervening edits were audit artifacts only. No second bump or custom deployment
  was performed. Log: `/tmp/dbx-demo-deploy-final-resume.log`.
- Kanna restarted during final verification. Its owned route service recovered
  both saved routes through **one** Portr child. Both public health requests return
  HTTP **401** at the authentication gate, rather than Portr's unregistered-route
  response. The local demo was absent; starting the existing `bun run demo` task
  restored the configured port **8585**, whose `/health` now returns HTTP **200**.
  No routes, secrets, or Kanna lifecycle code were changed. Local log:
  `/tmp/dbx-demo-local-restored.log`.

Confirmed fixes with an `implemented-local` disposition in the findings are now
included in 0.11.29; retained/deferred findings remain open. This delivery does
not complete the repository-wide deep audit or the unavailable original-content
fingerprint comparison. Those tasks remain unchecked and the change is not
archived.

## Artifact Validation

This artifact-only pass ran strict OpenSpec validation after adding eight
nonduplicated deltas, Node syntax validation for the one-off inventory generator,
the installed Prettier on only this change's files, local Markdown target checks,
and scoped `git diff --check`. All pass. The latter does not independently inspect
untracked-file whitespace; formatting checked those new files explicitly.
Source/release tasks remain unchecked until their integrated evidence exists.

## Completed Unit Review Follow-up

The user requested finishing the audit with less testing. The follow-up uses
focused regressions, affected source/test types and documentation checks rather
than repeating root test/build lanes. No earlier release result is relabeled as
validation of the new source.

- `reviews.md` records contract/owner, behavior/security and tests/docs
  dispositions for all 78 units, including every shared/runtime/adapter/client,
  both Python packages, Projen/delivery and documentation/guidance. It records
  cross-layer producer/consumer traces and dimension-specific limits. Source
  sections were reviewed semantically; every-line review is not claimed.
- `reviewed-paths.tsv` preserves named path/depth evidence in the repository.
  Inventory generation now consumes that ledger and `reviews.md`, rejects a
  missing unit disposition, and no longer depends on temporary report files or
  hard-codes every reviewed unit as pending. Every source path remains mapped.
- Independent follow-up reviews covered runtime/foundations, CLI/UI/demo and
  Python/delivery/docs; returned fixes were integrated and rereviewed by the
  root. The runtime reviewer exceeded its original read-only boundary with
  cohesive Postgres/search fixes; those writes were explicitly inventoried and
  reviewed before inclusion. There were no conflicting edits to other workers'
  owned production files.
- Code Index discovery was used for AppKit metadata and table state ownership;
  direct installed declarations and repository reads were authoritative because
  the index's stored head lagged the checkout. Native AppKit tool annotations,
  registry/probe shutdown methods and UI search result types were inspected.
- Original tracked dirty content was reconstructed using a disposable Git index
  at the original revision plus the surviving original patch. All 36 tracked
  paths are compared in `preservation.md`: 14 identical, 22 reviewed updates or
  the authorized adapter move. The live index was not used for reconstruction.
  Exact original untracked bytes remain unavailable; task 10.2 stays open for
  that historical evidence gap rather than inventing provenance.

### Focused Runtime And Type Checks

- Postgres notification/persistence/schema and search fixtures: **51 pass**;
  Postgres and search source plus full test-project types pass. The malformed
  cursor and stored-envelope boundaries are now exercised, not just schema
  shape comparison. Log: `/tmp/dbx-audit-runtime-followup-tests.log`.
- Packaging safety/selection/projection fixtures: **15 pass**; Projen source
  and affected test types pass. Configured ESLint/format/whitespace pass.
  Logs: `/tmp/dbx-audit-packaging-safety-focused.log`,
  `/tmp/dbx-audit-packaging-types.log`,
  `/tmp/dbx-audit-packaging-test-types.log`.
- UI search and Lakebase proxy focused fixtures: **11 pass**; UI source types
  pass. A disposable React/happy-dom deferred native-search smoke confirms
  clear cannot be undone by an old completion. Demo SSE changes are
  source-reviewed without a new runtime fixture; this limit is explicit.
- Native AppKit metadata and managed-memory availability: **5 pass**. Real
  native WorkspaceClient instances isolate workspace availability without a
  handwritten module mock. AppKit and memory full test-project types pass.
- Model-gateway native plugin fixtures: **4 pass**. Gateway source and full
  test-project types pass; the latter uses `--rootDir .` because existing
  cross-package catalog fixtures lie outside the generated package rootDir.
  No generated compiler configuration was weakened. An introduced missing
  return path was caught and corrected before the successful checks.
- Table persistence fixtures: **4 pass**; UI source and full test-project types
  pass. Existing partial salvage plus invalid roots/entries/unknown-key behavior
  is verified at readDataTableState. Filters retain arbitrary JSON values.
- Consolidated CLI source types pass after gateway/proxy changes. Existing
  generated exports/manifests and Python bundle signatures updated through
  their active generator, followed by one explicit integrated Projen synthesis.
  There are no hand-edited generated bindings or export facades.

An initial Vitest run from the repository root also discovered ignored scratch
worktree copies, yielding unrelated old-suite errors despite the current four
tests passing. The rerun scoped to the actual package root passes. Scratch
worktrees were not modified. A first isolated-index command was rejected by the
shell safety filter because it removed a temporary index file; reconstruction
instead used a new temporary directory without removing anything.

The previous 0.11.29 delivery remains verified in the earlier section. No new
publication or deployment is implied by these focused checks.

### Final Local Gates

- One explicit integrated Projen synthesis passes. The lockfile-only install
  adds only the two new direct Zod workspace dependencies. Its first check
  correctly rejected private registry tarball URLs because install scripts were
  intentionally disabled; running the existing bun-lockfile owner normalizes
  them, and the subsequent `bun-lockfile --check` passes. No registry host is
  hard-coded and the final lock diff contains only those two dependencies.
- Version/workspace consistency, generated CLI references, source docs, README
  freshness and generated Markdown link checks pass. The link checker validates
  222 pages without a static-site build; generated agent guidance is current.
- Changed-source/test ESLint initially caught two missing fixture braces and
  two import-order warnings. Those four local findings were corrected; the
  focused rerun passes. Other changed files passed in the first invocation.
  Targeted Prettier checks and `git diff --check` pass. Demo source types also
  pass after the SSE change.
- Configured AI-SLOP review covers 1,127 files, reports 118 deficit files and
  `should_fail_build: false`. This is structural screening, not proof of
  semantic correctness or removal of every reported issue.
- Strict OpenSpec validation passes. Apply instructions report 39/40 tasks
  complete; only the historical untracked-fingerprint portion of 10.2 remains
  unverifiable. The change is deliberately not archived as all-evidence-complete.
- `dbx auth profile` resolves FEVM-REGGIE-PIERCE-AWS. The existing local demo
  health returns HTTP 200 and the public tunnel returns the expected gate 401.
  No replacement tunnel or isolated deployment was started.

Per the user's request to reduce testing, no root test/build suite, broad
test-project matrix, live Azure run or full browser audit was repeated. Any
subsequent release uses the normal release/demo deployment path with validation
disabled explicitly; publication and app health are still observed separately.

## Follow-up Release And Normal Demo Deployment

- Confirmed fixes commit `af7ab323b` and synchronized release commit
  `d50b5c1952fd8ba9071303b5c22e29b61d95d65a` are pushed to `main`.
  Annotated tag `v0.11.30` resolves to the release commit. No second release,
  isolated deploy implementation, or version bump was used to finish evidence.
- The existing root release command ran with `--no-validation`, `--demo-deploy`,
  `--profile FEVM-REGGIE-PIERCE-AWS`, `--watch-github-actions`, and contextual notes
  from `/tmp/dbx-audit-followup-release-notes.md`. Focused checks above validate
  the changed source; skipping full release validation follows the user's
  request and is not described as a fresh full-suite pass.
- GitHub Actions run **47729810206** completed with **success**, including
  npm publication, both PyPI publishers, docs build/deployment, and the shared
  public-artifact verification barrier. Availability verification completed
  successfully after approximately nine minutes. The watched release command
  exited **0**; it was not abandoned while verification was still running.
  Workflow evidence: `/tmp/dbx-audit-followup-gh-run.json`; release/deploy log:
  `/tmp/dbx-audit-followup-release.log`.
- Normal demo deployment `01f1f1de78421015b640d1faf76a9191` is **SUCCEEDED**;
  app `dbx-tools-demo` is **RUNNING**, compute is **ACTIVE**, and authenticated
  `/health` returns **HTTP 200**, `{"status":"ok"}`. Its immutable deployed
  `package.json` confirms `@dbx-tools/demo` version **0.11.30**. The normal
  deploy completed all four Lakebase grants. Profile resolution was checked
  through `dbx auth profile`, not an implicit Databricks CLI default.
- Deployment/version/health evidence is saved in
  `/tmp/dbx-audit-followup-app-final.json`,
  `/tmp/dbx-audit-followup-deployed-package.json`, and
  `/tmp/dbx-audit-followup-demo-health.json`.
- The existing local demo returns health HTTP 200. Both
  `local-demo.apps.dbx.tools` and `local-lakespan.apps.dbx.tools` reach the
  authentication gate and return the expected unauthenticated HTTP 401.
  Exactly one existing Portr client manages the saved routes. No live service
  was killed or replaced during final evidence reconciliation.
- The final inventory contains **2,143 tracked paths**, **zero untracked or
  unmapped paths**, **78 reviewed units**, **48 JavaScript workspaces**, and
  both Python packages. It records **82 full-body source reads** and **256
  named review paths**, not exhaustive every-line review. Coverage links now
  address their actual `reviews.md` anchors. The generator uses installed
  Prettier's public `format`/`resolveConfig` API for its Markdown outputs.
- Original untracked fingerprints remain unrecoverable. Task 10.2 stays
  unchecked and the audit remains unarchived; final evidence does not erase
  that provenance limit or the explicitly deferred findings.

## User-Authorized Archive

On December 6, 2026, the user requested archival and push to main after the
39/40 task status and missing original untracked fingerprints were reported.
This explicitly supersedes the earlier decision to leave the change active.
Task 10.2 remains unchecked, and all retained/deferred findings keep their
documented owners. The archive is not an all-evidence-complete certification.

The inventory, coverage, owner graph, review ledger, and preservation hashes
remain the pre-archive snapshots; their original paths are historical evidence.
They were not regenerated to hide the original provenance gap. The inventory
script resolves its containing directory so it also works from the archive.

The native OpenSpec archive command moved this change to
`backlog/archive/docs/history/changes/2026-12-06-audit-repository-ownership-and-quality` and
synced eight capabilities into main specs with 17 added requirements. Existing
auth-proxy requirements and Purpose remain intact; new capabilities retain
their authored Purpose. Strict main-spec validation passes all 14 specs.
Only archive/spec/link/format checks ran for this documentation-only follow-up;
no application tests, release, or deployment were repeated.
