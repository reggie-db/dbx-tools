# Remediation And Remaining Work

Snapshot: December 6, 2026. The user authorized audit, confirmed fixes, release,
and demo deployment. Local implementation, integrated validation, release, and
live verification are distinct states. The later user update includes all dirty
work unless completely unfinished: generator/brand changes are reviewed/tested
by their integrated owner for inclusion, not silently discarded or reverted.
That does not authorize speculative unrelated rewrites.

## Ordered Owner Work

| Order | Findings / owner                                                                   | Smallest change and affected consumers                                                                                                                                                     | Acceptance / spec / current state                                                                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | AUD-001; appkit-web-search HTTP owner                                              | Pin validated DNS in the actual connection, disable the unchecked ALPN hook, use the public header generator, enforce TLS. Remove unsafe native branch rather than invent options.         | DNS-rebinding/mixed/IPv6/redirect/Host/SNI/abort tests; source and package tests pass locally. `web-search-egress` delta; dependency-owner integration and final package gate pending.                                                          |
| 2     | AUD-002/003/008/014/015; fs, postgres, shared-auth                                 | Reuse core containment, backup/restore under existing lock, isolate listeners, parse browser results with existing schemas, derive options/module types.                                   | Traversal/publication/listener/schema positive and negative fixtures. `scoped-filesystem` / `topic-notification-delivery` deltas. Local source/tests implemented; integrated test types remain tracked.                                         |
| 3     | AUD-004/005/006/013; tunnel runtime, appkit-tunnel, CLI                            | One generic managed FRP owner and private config per client; standalone runtime plus plugin adapter; one saved-route Portr service.                                                        | 13 transport and 90 split tests pass; two live installers skipped. Package consumer with no static AppKit/credentials; CLI multi-route/Vite regressions. `persistent-port-tunnels`; no live Azure acceptance claimed.                           |
| 4     | AUD-007; auth-fetch                                                                | Retain native request signal/redirect semantics and explicitly discard redirected body/headers.                                                                                            | POST 301/302/303, HEAD/303, manual/error/follow, source/override abort fixtures. Existing `auth-proxy` delta; implementation present, integrated validation pending.                                                                            |
| 5     | AUD-017/018/019/020/021/022; model, email, web-search, Mastra, memory, docs owners | Import native types, compose actual serialized schemas, derive runtime subsets, narrow consumed memory options, correct published imports.                                                 | Compare runtime/manifest schema inputs/defaults/unknown keys; typecheck source and fixtures; docs-import checker. `plugin-config-validation`; local fixes do not imply all plugin schemas are migrated.                                         |
| 6     | AUD-009; ui-lakebox hook                                                           | Abort pending status requests and guard current-client commits without a new polling framework.                                                                                            | Deterministic deferred A/B, disabled, and unmount fixtures. `lakebox-client-polling`; confirm final regression execution before release.                                                                                                        |
| 7     | AUD-010/011/012/023; cli-service and Graphiti service command                      | Close accepted control sockets while retaining normal response flush; scope endpoint to current user; remove credential values from argv; derive actual module signatures/protocol schema. | `current-user-services`: service owner reports 52 tests plus source/full test-project compilation pass; Graphiti shared-environment regression reports six passes. Native installed service-manager/Windows ACL integration remains unverified. |
| 8     | AUD-024; Projen test-config and affected native type adapters                      | Preserve source/test type separation, fix actual owner compatibility, and run the final generated graph once in the validated release snapshot.                                            | Source and affected test compilation both pass or block release visibly. No test exclusion/cast shim to conceal errors; corrected fixture tests already pass.                                                                                   |
| 9     | Delivery owner                                                                     | Synthesize the validated release snapshot once; regenerate exports/CLI/API/docs; run the existing release command and demo deployment with explicit resolved profile.                      | Full release-grade gate, publication artifacts, complete GitHub workflow, and deployed version/health verified. Remains unchecked; no additional release/deploy implementation.                                                                 |

## Follow-up Backlog By Existing Owner

- AUD-016: Postgres wire envelope/pointer/replay schema migration, preserving
  arbitrary serializable bodies and foreign traffic rejection; pool/callback
  contracts remain ordinary TS. No duplicate persistence framework.
- AUD-025/026: Native AppKit pre-route and ssh2 gateway extension gaps. Retain
  tested behavior until native public equivalents exist; do not remove security
  policy merely to eliminate an unsupported hook.
- AUD-027/028: Reproduce multi-principal cache behavior and signing-key convergence
  before changing their owners. Explicit shared secret is the supported key
  coordination mechanism; file-lock persistence is standalone-only evidence.
- AUD-029/030: Trace generated PythonMonkey consumer impact and coordinate
  larger config-schema migrations with their current owners.
- AUD-032: Repair archive metadata through the existing documentation lifecycle,
  separately from the current runtime release.
- Every unit now has a semantic review disposition in `reviews.md` and
  `coverage.md`. These are risk-focused source/contract reviews, not every-line
  certification. Remaining runtime/platform scenarios are explicit limits.

## Final Follow-up Handoff

- AUD-016 and AUD-037 through AUD-044 are implemented in the follow-up, with
  focused checks recorded in evidence.md. They are later than release 0.11.29.
- AUD-028 is a retained documented shared-secret deployment constraint, not an
  unfinished distributed lock. Revisit with a public atomic cache primitive.
- AUD-045 belongs to the Databricks network helper: reproduce provider failure,
  malformed address and cancellation/budget behavior before setting an explicit
  timeout policy. Reuse shared parseIp and a described response schema.
- AUD-046 belongs to model metadata integration: add process-restart hydration
  evidence before changing synchronous metadata APIs. It remains a candidate.
- AUD-027/029/030/032 and existing active OpenSpec work retain their original
  owners and review triggers. These are the remaining implementation backlog;
  they do not require rerepeating the completed unit review.
- Preservation of all 36 initially dirty tracked files is reconstructable from
  the original patch in an isolated index. Initial untracked bytes lack their
  original saved fingerprints; preservation.md records the exact limitation.

## Nonduplicated Regression Owners

| Existing owner                                          | Failing fixture / positive fixture                                                                                                                       | Limits and cost                                                                                                                            |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Adjacent schema/runtime tests                           | String input accepted by runtime but absent from manifest; missing URL patterns / supported list/string with preserved env/default/unknown-key semantics | Deterministic and cheap. Field-set equality alone misses transforms/refinements and distinct input/output semantics.                       |
| `docs/scripts/package-exports.test.mjs`                 | README import to nonexported per-file path / root and valid generated folder path                                                                        | Already extended, five tests pass. Does not prove runnable examples' authentication or network behavior.                                   |
| Tunnel package boundary test                            | Static AppKit import or mandatory manifest dependency / bundled runtime consumer outside repo with temporary HOME                                        | No install downloads/credentials. Optional dynamic peers remain distinct; full published tarball installation remains packaging gate.      |
| FRP/proxy/supervisor tests                              | Unhandled offline error, shared config, leaked partial startup, repeated probe exceptions / independent private sessions and recovery                    | Local deterministic fixtures; does not prove current Azure deployment/DNS/server behavior.                                                 |
| UI hook tests                                           | Deferred A writes after switch to B / B refresh and old-request abort                                                                                    | Simulated DOM, deterministic promises. Not a complete accessibility/browser audit.                                                         |
| CLI service tests                                       | Idle socket blocks close, two users share address, credential in argv / normal stop flush, isolated users, private child config                          | Local sockets/fixture secrets only. Windows ACL and installed service-manager integration need separate environment coverage.              |
| Projen compiler-config tests and affected test projects | Tests missing Bun types or incompatible fixtures / production compiler settings unchanged and tests checked                                              | Reuse existing generator/tests. Broad test typechecking can expose legitimate native ambient conflicts; do not silently erase diagnostics. |
| Existing workspace policy / skills                      | New mirrored callback/module/schema type / owning import, `Pick`, `Parameters`, `typeof import`, `z.input`/`z.output` composition                        | Skills are procedural. No reliable general semantic duplicate detector is claimed, and no regex ban on interfaces/typeof is proposed.      |

## Existing Plan Ownership

| Existing work                                                  | Relationship to this audit                                                                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/enhancements/2026-11-10-core-dry-audit.md`               | Still owns general host containment/helper consolidation; this fix reuses its existing primitive rather than reimplementing it.                        |
| `docs/archived/enhancements/2026-12-01-codebase-tidy-audit.md` | Historical dispositions, not proof current contracts are clean; do not reopen completed speculative deletion estimates.                                |
| `fix-native-dev-tunnel-restart-lifecycle`                      | Backend-owned replacement/exclusive hostname recovery remains there. Saved standalone routes are distinct; this change does not rewrite that contract. |
| `support-authenticated-tunnel-dev-obo-boundary`                | Gate ingress, OBO, and authenticated attribution remain there. Package split retains that boundary without declaring its remaining tasks done.         |
| `add-persistent-dev-watch-services`, `split-appkit-dev-reload` | Generic dev-service/reload owners remain; do not let dev:watch own AppKit tunnel clients again.                                                        |
| `support-request-scoped-mastra-tools`                          | Request-bound tool ownership remains there, not a new generic tool-context cleanup.                                                                    |
| `restore-chat-diagnostics-and-trace-integrity`                 | Existing diagnostics/telemetry work remains authoritative.                                                                                             |
| `fix-postgraph-concurrent-schema-initialization`               | Existing Graphiti initialization work remains authoritative. No duplicate concurrency repair scheduled here.                                           |
| Active Lakebase idle-endpoint bug investigation                | Retain its native connection/startup investigation; no conclusion inferred from offline unit tests.                                                    |

## Measurement And Delivery Boundaries

No aggregate deletion claim is used as an acceptance condition. Production source,
tests, documentation, and generated output are separate in the inventory and
must remain separate if a LOC report is later requested. New adapter source is
not a second tunnel implementation; it owns only framework integration.

Do not archive this change until the promised coverage tasks are complete or the
user explicitly approves a revised scope. A successful scoped release can ship
the confirmed fixes without falsely marking all deep-audit tasks completed.
