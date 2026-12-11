---
id: doc-157
title: 2026-12-06-audit-repository-ownership-and-quality - remediation
type: other
created_date: '2026-12-11T22:44:58Z'
updated_date: '2026-12-11T23:06:29Z'
---
> Imported supporting material for [TASK-11](../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Remediation And Remaining Work

Snapshot: December 6, 2026. The user authorized audit, confirmed fixes, release,
and demo deployment. Local implementation, integrated validation, release, and
live verification are distinct states. The later user update includes all dirty
work unless completely unfinished: generator/brand changes are reviewed/tested
by their integrated owner for inclusion, not silently discarded or reverted.
That does not authorize speculative unrelated rewrites.

## Ordered Owner Work

| Order | Findings / owner                                                            | Implemented change                                                                                                             | Delivery / verification                                                                                                                                             |
| ----- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | AUD-001; appkit-web-search                                                  | Pin validated DNS in the actual connection; use native headers and TLS; disable unchecked ALPN behavior.                       | Shipped in 0.11.29 after DNS/redirect/Host/SNI/abort fixtures and its integrated release gates.                                                                     |
| 2     | AUD-002/003/008/014/015; fs, postgres, shared-auth                          | Reuse containment/locks and owner types; isolate listeners; validate browser results through shared schemas.                   | Shipped in 0.11.29. Adjacent fixtures and source/test compilation are recorded in evidence.md.                                                                      |
| 3     | AUD-004/005/006/013; tunnel, appkit-tunnel, CLI                             | One managed FRP owner with private per-client config; standalone transport plus AppKit adapter; one saved-route Portr service. | Shipped in 0.11.29. Transport/split fixtures pass; live Portr routes remain registered. Live Azure acceptance and two opt-in installers were not exercised.         |
| 4     | AUD-007; auth-fetch                                                         | Retain native signal/redirect semantics and discard redirected request bodies/headers where required.                          | Shipped in 0.11.29 after redirect, method, and abort fixtures plus its integrated gates.                                                                            |
| 5     | AUD-017/018/019/020/021/022; model, email, web-search, Mastra, memory, docs | Import native types; compose boundary schemas; derive runtime subsets; correct public imports.                                 | Shipped in 0.11.29. Input/default/unknown-key, native registration and docs checks pass. Broader manifest migration remains AUD-030.                                |
| 6     | AUD-009; ui-lakebox                                                         | Abort pending status requests and guard current-client publication.                                                            | Shipped in 0.11.29 with deferred A/B, disabled and unmount regressions; no replacement polling framework.                                                           |
| 7     | AUD-010/011/012/023; cli-service, Graphiti CLI                              | Close accepted sockets; isolate current-user endpoints; remove credential argv; derive native signatures and wire schemas.     | Shipped in 0.11.29; 52 service tests, six Graphiti fixtures, and affected source/test types pass. Windows ACL and installed service managers remain unverified.     |
| 8     | AUD-024; Projen test-config and native adapters                             | Keep production/test type separation; fix actual native contract mismatches rather than suppressing diagnostics.               | Shipped in 0.11.29. Follow-up affected source/test types also pass; no generated tsconfig weakening or new broad-suite run.                                         |
| 9     | Delivery                                                                    | Use normal release, generated packaging, and demo deploy with an explicit resolved profile.                                    | 0.11.29 full gates and delivery succeeded. 0.11.30 uses focused checks; demo version/health is verified, with its terminal workflow result recorded in evidence.md. |

## Follow-up Backlog By Existing Owner

- AUD-016 is complete in 0.11.30: Postgres wire envelope/pointer/replay schemas
  preserve arbitrary serializable bodies and foreign traffic rejection;
  pool/callback contracts remain ordinary TS. No duplicate persistence framework.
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
  focused checks recorded in evidence.md. They shipped in release 0.11.30;
  its normal demo deployment runs that version and returns health HTTP 200.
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
| `backlog/docs/work/enhancements/doc-70 - Core-first-duplication-cleanup.md`               | Still owns general host containment/helper consolidation; this fix reuses its existing primitive rather than reimplementing it.                        |
| `backlog/archive/docs/history/documents/enhancements/doc-49 - Codebase-tidy-audit.md` | Historical dispositions, not proof current contracts are clean; do not reopen completed speculative deletion estimates.                                |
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

The user explicitly authorized archival on December 6, 2026 with the reported
39/40 task status and original untracked-fingerprint limitation. Task 10.2 stays
unchecked. Remaining findings retain the owners and review triggers above;
archival does not certify every line or declare every finding fixed.
