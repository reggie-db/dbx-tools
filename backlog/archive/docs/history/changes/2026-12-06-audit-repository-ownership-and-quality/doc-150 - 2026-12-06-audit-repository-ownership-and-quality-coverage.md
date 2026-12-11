---
id: doc-150
title: 2026-12-06-audit-repository-ownership-and-quality - coverage
type: other
created_date: '2026-12-11T22:44:52Z'
updated_date: '2026-12-11T23:06:24Z'
---
> Imported supporting material for [TASK-11](../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Coverage

Snapshot: December 6, 2026. Every repository unit now has a contract, behavior/security, and test/documentation disposition backed by the semantic reviews in reviews.md. Review depth is risk-focused, not an assertion that every source/test line or historical document body was reread. Generated and vendored code is reviewed through its owner and consumer boundaries.

- Revision: `d50b5c1952fd8ba9071303b5c22e29b61d95d65a`. Inventory: **2143 tracked paths + 0 relevant untracked paths = 2143 uniquely mapped paths**, **78 coverage units**, **48 declared JavaScript workspaces**, **two Python packages**. Unmapped paths: **0**. Missing workspace manifests: **0**.
- `packages/js/node/appkit-tunnel` is included through its manifest/source and root workspace declaration. Deleted tracked source is retained as **0 tombstones**, not silently omitted.
- Reports explicitly identify **82 full-body source file reads** and **256 existing source/test/doc/manifest paths with named review depth**. Node and AppKit lists are conservatively targeted unless a report explicitly states full-body. This is a lower bound, not a line-by-line review count.
- Unit review dispositions: **78/78**. This is not a count of exhaustive full-body units. Unimplemented findings and unverified live/platform scenarios remain explicit in findings.md and reviews.md.
- Concurrent fixes were integrated and rereviewed. preservation.md reconstructs the original 36 tracked dirty files and records the unrecoverable initial untracked-content fingerprint gap. Audit artifacts use `-` fingerprints to avoid self-reference.

## Dimension Legend

- `targeted`: cited source-body sections/contracts were read; other sections remain pending.
- `screened`: manifests/exports/search/inventory only; not semantic review.
- `sampled`: named adjacent tests/docs were read or run, not every test/document.
- `blocked`: a named validation blocker exists; it does not erase source review.
- `pending`: no evidence for the whole required dimension. `not-applicable` is used only with a dimension-specific reason, never to exempt a package.

## Unit Matrix

The exact per-file mapping/fingerprint is in `inventory.tsv`; package/dependency/export and generation ownership is in `owners.md`. Counts include source, tests, docs, and derived output; no LOC reduction is inferred.

| Unit                                    | Paths | Contract / owner                                                        | Behavior / security                                                       | Tests / docs                                                                                   | Status / evidence                                   |
| --------------------------------------- | ----- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `.github`                               | 3     | generated workflow source ownership                                     | annotated tag/SHA/version, credentials, publication and docs jobs         | release 0.11.30 workflow and publication verification succeeded; normal demo healthy           | reviewed: [Delivery](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#delivery)           |
| `branding`                              | 7     | tracked design inputs versus generated output                           | asset generation and safe-area semantics; no code auth boundary           | generator/preview regressions; no artwork regeneration claimed                                 | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `docs/README.md`                        | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/agent-skills`                     | 3     | generated reuse skill and canonical skill contract gate                 | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/agents-and-genie.md`              | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/appkit-backend.md`                | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/appkit-mastra.md`                 | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `backlog/archive/docs/history/documents`                         | 57    | owning README/parser/source links checked                               | n/a runtime; history retained; 53 metadata findings remain AUD032         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `backlog/docs/work/backlog`                          | 3     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `backlog/docs/work/bugs`                             | 2     | owning README/parser/source links checked                               | n/a runtime; active Lakebase note retained; resolved latency archived     | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/cli-and-local-services.md`        | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/data-and-files.md`                | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/email.md`                         | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `backlog/docs/work/enhancements`                     | 2     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/get-started-appkit.md`            | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/lakebox.md`                       | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/memory-search-and-actions.md`     | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/model-gateway.md`                 | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/releases`                         | 161   | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `backlog/docs/research`                         | 7     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/scripts`                          | 27    | README/parser/API/toolchain generators own derived docs                 | route/import validation and source documentation checks                   | existing doc tool tests; no new analyzer or full static-site build                             | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/shared-core.md`                   | 1     | owning README/parser/source links checked                               | n/a runtime; guide/lifecycle consistency reviewed                         | current guide/index content and links; historical bodies sampled, not revalidated              | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/source-doc-baseline.json`         | 1     | generated documentation baseline owner                                  | n/a runtime; baseline is coverage debt, not proof of source review        | source docs checker; no blanket baseline reset                                                 | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `docs/toolchain.json`                   | 1     | installed Node documentation toolchain owner                            | Node-only TypeDoc/Astro execution preserved                               | toolchain scripts/types checked; no new documentation runtime                                  | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `backlog/docs`                              | 95    | active changes and delta requirement ownership                          | n/a runtime; lifecycle and conflicting work owners reviewed               | strict change validation; not closing other active work                                        | reviewed: [Documentation](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#documentation) |
| `packages/demo`                         | 52    | published plugins/contracts and generated AppKit config                 | bus subscribe-before-replay cleanup; branding and stream consumers        | brand/generator fixtures; SSE follow-up source-reviewed only                                   | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `packages/js/cli/args`                  | 13    | schema descriptions own Commander options                               | defaults, env resolution and forwarded option semantics                   | parser fixtures and generated help owner checked                                               | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `packages/js/cli/dbx-tools`             | 93    | all command families mapped to capability/schema owners                 | service orchestration, secrets, tunnel independence and proxy shutdown    | adjacent command/proxy fixtures; OS services not live installed                                | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `packages/js/cli/service`               | 35    | native runtime/installer slices; described control protocol             | per-user endpoint, accepted sockets, stop/partial startup lifecycle       | 52 prior service fixtures; Windows ACL remains unverified                                      | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `packages/js/node/appkit`               | 54    | native metadata and context types; lifecycle handles remain TS          | request identity, route mounting, SSE cleanup; native hooks checked       | native discovery, execution and stream fixtures; AUD025 retained                               | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/appkit-generator`     | 43    | shared generator wire schemas; workflows use native registration        | namespace authorization, workflow storage and image lifecycle             | generator/artwork fixtures; AUD030 manifest follow-up                                          | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/appkit-lakebox`       | 44    | shared routes/client config; capability owns SSH/REST                   | application identity and sidecar cleanup; native upgrade seam retained    | service/identity/route fixtures; no new live sidecar run                                       | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/appkit-mastra`        | 84    | native CodeMode, processor, message and tool types                      | request context, agents, memory/workspace lifecycle and streaming         | workspace/skills/agents fixtures; private storage seam retained                                | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/appkit-memory`        | 28    | Graphiti schema composition; runtime options derive subsets             | managed availability cache now includes workspace host                    | native WorkspaceClient A/B regression; no live service probe                                   | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/appkit-model-gateway` | 40    | shared options/defaults, catalog and provider types                     | owned registries/probe caches close once; injected resources preserved    | native plugin shutdown fixtures; prior routing/stream fixtures                                 | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/appkit-tunnel`        | 18    | runtime/auth owners reused; AppKit integration separate                 | gate route ordering, cache key persistence, plugin shutdown               | native adapter fixtures; shared-secret replica constraint AUD028                               | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/appkit-web-search`    | 34    | composed config schema and native manifest import                       | connection-pinned DNS/TLS, redirect/abort and approval policy             | egress and manifest fixtures; prior release regression evidence                                | reviewed: [AppKit](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#appkit)               |
| `packages/js/node/auth`                 | 33    | SDK credential/profile schema ownership retained                        | check-lock-check refresh, PAT/OBO identity and storage                    | profile/environment/refresh fixtures; no credential values read                                | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/auth-fetch`           | 28    | one outbound routing/credential owner                                   | redirect body/header removal, request cancellation and ambiguity          | route/redirect/principal fixtures already verified                                             | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/auth-gate`            | 14    | Better Auth/database models own auth storage and limits                 | database-scoped counters, migrations and SMTP boundary                    | native registration/SQLite isolation fixtures; replicas unverified                             | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/cache`                | 15    | cache clients/lifecycle are in-process contracts                        | bounded persistence, coalesced loads, lock/error ownership                | existing cache fixtures/README; no new stress benchmark                                        | reviewed: [Foundations](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#foundations)     |
| `packages/js/node/core`                 | 40    | shared utilities versus host-only process/filesystem owners             | exec/tree shutdown, install locks, resolver and staged rollback           | exec/dev-service/lock/install fixtures; named-source depth only                                | reviewed: [Foundations](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#foundations)     |
| `packages/js/node/databricks`           | 21    | SDK filesystem/workspace context; shared IP/path owner                  | DBFS cleanup/cancellation; public-IP fallback finding AUD045 deferred     | existing context/SDK FS fixtures; no public network probe                                      | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/databricks-zerobus`   | 12    | native SDK stream/recovery options retained                             | credentials and cloud endpoint derivation; GCP unconfirmed                | README checked; no package test or live stream coverage                                        | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/email`                | 26    | shared brand/input schema; native manifest input owner                  | approval/delivery, SMTP precedence and sender identity                    | public package discovery regression and sender fixtures                                        | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/fs`                   | 17    | shared BaseFileSystem/core containment reused                           | OS root traversal rejected; rebuild rollback; symlink distinction         | containment/rebuild fixtures; no gap-free atomicity claim                                      | reviewed: [Foundations](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#foundations)     |
| `packages/js/node/genie`                | 20    | shared event/space contracts; SDK/parser owners                         | terminal event, stream cancellation/finally and visualization fallback    | SSE/auth/PNG/cancel fixtures; no live Genie request                                            | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/lakebase`             | 16    | auth and resolved connection schemas reused                             | keyed/coalesced token refresh, pagination and resource ambiguity          | refresh/pagination fixtures; expired-key growth noted                                          | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/lakebox`              | 24    | native SDK/ssh2 plus separate TOFU/routing policies                     | SSH verification, cancel, DNS bounds, close paths                         | host/command/cancel fixtures; private upstream gap AUD026                                      | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/model`                | 42    | catalog/shared schemas and native clients retained                      | principal discovery, metadata/image/invoke/fallback paths                 | catalog/provider fixtures; learned-reasoning candidate AUD046                                  | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/model-protocol`       | 19    | foreign provider wire semantics remain distinct                         | stream framing/abort/error translation; encoders sampled                  | provider/stream fixtures; no exhaustive provider conformance                                   | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/path`                 | 24    | native ignore/minimatch syntax; host discovery distinct                 | scoped scan/watch/find and repository ignore behavior                     | scan/watch/ignore fixtures; platform distinctions retained                                     | reviewed: [Foundations](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#foundations)     |
| `packages/js/node/postgres`             | 24    | described envelope/pointer/replay schemas; native pool slices           | foreign traffic rejection, cursor/row validation, listener isolation      | boundary/persistence/notification tests; no live DB needed                                     | reviewed: [Foundations](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#foundations)     |
| `packages/js/node/search`               | 34    | shared wire schema; SearchOptions/PgPoolLike/quote owner reused         | cancellation after pool checkout prevents SQL and releases client         | deterministic checkout/identifier regressions; provisioning reviewed                           | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/node/tunnel`               | 42    | framework-neutral transport/auth/runtime options owner                  | one Portr child, offline routes, private independent FRP sessions         | runtime/proxy/consumer tests; no fresh live Azure verification                                 | reviewed: [Runtime](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#runtime)             |
| `packages/js/shared/appkit`             | 14    | debug and browser client config -> AppKit/debug UI                      | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/auth`               | 19    | status/logout/profile schemas -> auth runtime/browser client            | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/core`               | 43    | dependency-free parsing/serialization -> browser and Node callers       | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/email`              | 12    | email/sender/brand contracts -> email plugin/UI/CLI                     | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/email-template`     | 15    | React email template props -> sender renderers                          | template rendering is in-process; no transport schema needed              | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/fs`                 | 20    | in-process filesystem/path contracts -> host filesystem implementations | behavioral host contracts stay TypeScript; no Zod for clients             | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/generator`          | 16    | brand/workflow wire schemas -> generator/plugin/demo                    | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/genie`              | 19    | SDK/events/agent contracts -> Genie runtime and browser consumer        | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/graphiti`           | 13    | options/environment schemas -> CLI, memory and Python generator         | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/lakebox`            | 14    | routes/client config schemas -> plugin and browser client               | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/mastra`             | 25    | routes/resume/browser wire contracts -> Mastra plugin and UI            | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/model`              | 17    | catalog/OpenAI wire schemas -> model/protocol/gateway clients           | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/model-gateway`      | 23    | options/defaults/routes/provider schema -> gateway and CLI/browser      | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/shared/search`             | 13    | index/request/result schemas -> runtime/native and universal UI         | boundary defaults, optional/null/unknown keys and browser safety reviewed | adjacent schemas/client fixtures and README exports sampled; generated bindings owner-reviewed | reviewed: [Contracts](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#contracts)         |
| `packages/js/ui/appkit`                 | 69    | shared config/routes; native search response and table boundary schema  | stale publication guarded; table partial salvage; accessible controls     | table/hook fixtures and native-search smoke; no full browser audit                             | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `packages/js/ui/lakebox`                | 22    | shared config/routes and native request contract                        | client A/B cancellation and current-client-only publication               | deterministic switch/disable/unmount fixtures already verified                                 | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `packages/js/ui/mastra`                 | 101   | native UIMessage and shared route/client config owners                  | streams, persistence, active runs, docking/focus source review            | history/client/active-run fixtures; by-id cache AUD027 candidate                               | reviewed: [Clients](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#clients)             |
| `packages/py/graphiti`                  | 76    | Pydantic/upstream and shared generated options remain owners            | bearer all-path auth, realm scoping, transactions and DB cleanup          | database/Graphiti/projection fixtures; existing Postgraph change retained                      | reviewed: [Python](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#python)               |
| `packages/py/node-runtime`              | 31    | bundle/shim generator and native PythonMonkey ABI owners                | fail-closed bundle checks; HTTP/subprocess parity gaps AUD029             | runtime/shim fixtures mapped; generated-consumer impact not established                        | reviewed: [Python](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#python)               |
| `projen`                                | 154   | native Projen APIs, packaging/parser/manifest ownership                 | npm/Python output deletion now rejects source overlap and symlinks        | 15 focused packaging fixtures; component/consumer fixtures sampled                             | reviewed: [Delivery](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#delivery)           |
| `projenrc`                              | 13    | declarative package/task/catalog ownership                              | generated export/dependency/docs/validation boundaries                    | one integrated synthesis; version and dependency policy checks                                 | reviewed: [Delivery](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#delivery)           |
| `root`                                  | 33    | AGENTS, catalog, workspace/uv/lock and task ownership                   | dependency/credential boundaries and validation graph                     | prior full release gates; follow-up focused checks only                                        | reviewed: [Delivery](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#delivery)           |
| `scripts`                               | 11    | build/install/demo scripts delegate current owners                      | profiles, process lifecycle, registry and shutdown boundaries             | script/task fixtures sampled; no custom deploy path introduced                                 | reviewed: [Delivery](doc-158%20-%202026-12-06-audit-repository-ownership-and-quality-reviews.md#delivery)           |

## Named File Review Depth

Paths describe the extant source at this report snapshot. Moved/deleted old tunnel paths are tracked in the inventory and split report rather than counted as current full-body reads.

| Path                                                               | Report      | Depth     |
| ------------------------------------------------------------------ | ----------- | --------- |
| `backlog/archive/docs/history/documents/bugs/doc-13 - Archived-bugs.md`                                     | follow-up   | targeted  |
| `backlog/docs/work/bugs/doc-69 - Active-bugs.md`                                              | follow-up   | targeted  |
| `packages/demo/server/bus-demo.ts`                                 | follow-up   | targeted  |
| `packages/demo/server/server.ts`                                   | app-ui      | targeted  |
| `packages/js/cli/args/package.json`                                | remaining   | full-body |
| `packages/js/cli/args/src/args.ts`                                 | remaining   | full-body |
| `packages/js/cli/args/test/args.test.ts`                           | remaining   | screened  |
| `packages/js/cli/dbx-tools/src/_cli-main.ts`                       | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/auth-proxy/cli.ts`                  | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/bootstrap.ts`                       | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/genie-code/runner.ts`               | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/genie-code/runtime.ts`              | remaining   | screened  |
| `packages/js/cli/dbx-tools/src/graphiti/cli.ts`                    | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/lakebase-proxy/cancellation.ts`     | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/lakebase-proxy/cli.ts`              | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/lakebase-proxy/options.ts`          | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/lakebase-proxy/protocol.ts`         | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/lakebase-proxy/proxy.ts`            | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/model-gateway/cli.ts`               | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/model-gateway/server.ts`            | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/root.ts`                            | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/service-auth.ts`                    | remaining   | full-body |
| `packages/js/cli/dbx-tools/src/tunnel/app.ts`                      | node        | targeted  |
| `packages/js/cli/dbx-tools/test/graphiti-cli.test.ts`              | remaining   | full-body |
| `packages/js/cli/dbx-tools/test/lakebase-proxy-protocol.test.ts`   | remaining   | full-body |
| `packages/js/cli/dbx-tools/test/lakebase-proxy-proxy.test.ts`      | follow-up   | targeted  |
| `packages/js/cli/service/package.json`                             | remaining   | full-body |
| `packages/js/cli/service/src/_compile.ts`                          | remaining   | full-body |
| `packages/js/cli/service/src/_config.ts`                           | remaining   | full-body |
| `packages/js/cli/service/src/_control.ts`                          | remaining   | full-body |
| `packages/js/cli/service/src/_host.ts`                             | remaining   | full-body |
| `packages/js/cli/service/src/_paths.ts`                            | remaining   | full-body |
| `packages/js/cli/service/src/_runtime.ts`                          | remaining   | full-body |
| `packages/js/cli/service/src/_startup.ts`                          | remaining   | full-body |
| `packages/js/cli/service/src/definition.ts`                        | remaining   | full-body |
| `packages/js/cli/service/src/service.ts`                           | remaining   | full-body |
| `packages/js/cli/service/test/compile.test.ts`                     | remaining   | full-body |
| `packages/js/cli/service/test/control.test.ts`                     | remaining   | full-body |
| `packages/js/node/appkit-generator/src/config.ts`                  | app-ui      | targeted  |
| `packages/js/node/appkit-lakebox/README.md`                        | app-ui      | targeted  |
| `packages/js/node/appkit-lakebox/src/config.ts`                    | app-ui      | targeted  |
| `packages/js/node/appkit-lakebox/src/plugin.ts`                    | app-ui      | targeted  |
| `packages/js/node/appkit-lakebox/src/routes.ts`                    | app-ui      | targeted  |
| `packages/js/node/appkit-lakebox/src/user.ts`                      | app-ui      | targeted  |
| `packages/js/node/appkit-mastra/src/agents.ts`                     | app-ui      | targeted  |
| `packages/js/node/appkit-mastra/src/chat.ts`                       | app-ui      | targeted  |
| `packages/js/node/appkit-mastra/src/config.ts`                     | app-ui      | targeted  |
| `packages/js/node/appkit-mastra/src/memory.ts`                     | app-ui      | targeted  |
| `packages/js/node/appkit-mastra/src/plugin.ts`                     | app-ui      | targeted  |
| `packages/js/node/appkit-mastra/src/server.ts`                     | app-ui      | targeted  |
| `packages/js/node/appkit-memory/README.md`                         | app-ui      | targeted  |
| `packages/js/node/appkit-memory/src/_contracts.ts`                 | app-ui      | targeted  |
| `packages/js/node/appkit-memory/src/_mastra.ts`                    | app-ui      | targeted  |
| `packages/js/node/appkit-memory/src/config.ts`                     | app-ui      | targeted  |
| `packages/js/node/appkit-memory/src/databricks/_runtime.ts`        | app-ui      | targeted  |
| `packages/js/node/appkit-memory/src/databricks/client.ts`          | app-ui      | targeted  |
| `packages/js/node/appkit-memory/test/availability.test.ts`         | follow-up   | targeted  |
| `packages/js/node/appkit-memory/test/databricks.test.ts`           | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/README.md`                  | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/src/gateway.ts`             | follow-up   | targeted  |
| `packages/js/node/appkit-model-gateway/src/models.ts`              | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/src/plugin.ts`              | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/src/smart-router.ts`        | follow-up   | targeted  |
| `packages/js/node/appkit-model-gateway/src/transport.ts`           | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/test/plugin.test.ts`        | app-ui      | targeted  |
| `packages/js/node/appkit-tunnel/src/gate.ts`                       | split       | full-body |
| `packages/js/node/appkit-tunnel/src/interceptor.ts`                | split       | full-body |
| `packages/js/node/appkit-tunnel/src/plugin.ts`                     | split       | full-body |
| `packages/js/node/appkit-tunnel/src/signing-key.ts`                | split       | full-body |
| `packages/js/node/appkit-web-search/README.md`                     | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/src/_fetch-url.ts`             | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/src/_http.ts`                  | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/src/allowlist.ts`              | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/src/config.ts`                 | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/src/fetch.ts`                  | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/src/plugin.ts`                 | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/test/allowlist.test.ts`        | app-ui      | targeted  |
| `packages/js/node/appkit-web-search/test/http.test.ts`             | app-ui      | targeted  |
| `packages/js/node/appkit/README.md`                                | app-ui      | targeted  |
| `packages/js/node/appkit/src/event-stream.ts`                      | app-ui      | targeted  |
| `packages/js/node/appkit/src/identity.ts`                          | app-ui      | targeted  |
| `packages/js/node/appkit/src/tool-operations.ts`                   | follow-up   | targeted  |
| `packages/js/node/appkit/test/event-stream.test.ts`                | app-ui      | targeted  |
| `packages/js/node/appkit/test/tool-operations.test.ts`             | follow-up   | targeted  |
| `packages/js/node/auth-fetch/src/databricks-fetch.ts`              | node        | targeted  |
| `packages/js/node/auth-fetch/src/forward.ts`                       | node        | targeted  |
| `packages/js/node/auth-fetch/src/handler.ts`                       | node        | targeted  |
| `packages/js/node/auth-fetch/src/runtime.ts`                       | node        | targeted  |
| `packages/js/node/auth-fetch/src/verify.ts`                        | node        | targeted  |
| `packages/js/node/auth-fetch/src/workspace.ts`                     | node        | targeted  |
| `packages/js/node/auth-fetch/test/fetch-forwarding.test.ts`        | node        | targeted  |
| `packages/js/node/auth-fetch/test/fetch-helpers.ts`                | node        | targeted  |
| `packages/js/node/auth-gate/src/auth-storage.ts`                   | node        | targeted  |
| `packages/js/node/auth-gate/src/auth.ts`                           | node        | targeted  |
| `packages/js/node/auth-gate/test/tsconfig.json`                    | node        | targeted  |
| `packages/js/node/auth-gate/tsconfig.json`                         | node        | targeted  |
| `packages/js/node/auth/src/_service-principal.ts`                  | node        | targeted  |
| `packages/js/node/auth/src/client.ts`                              | node        | targeted  |
| `packages/js/node/auth/src/runtime-auth.ts`                        | node        | targeted  |
| `packages/js/node/cache`                                           | foundations | screened  |
| `packages/js/node/cache/src/cache.ts`                              | foundations | full-body |
| `packages/js/node/cache/src/loading-cache.ts`                      | foundations | full-body |
| `packages/js/node/core`                                            | foundations | screened  |
| `packages/js/node/core/src/bin.ts`                                 | foundations | screened  |
| `packages/js/node/core/src/bundle.ts`                              | foundations | full-body |
| `packages/js/node/core/src/config-utils.ts`                        | foundations | screened  |
| `packages/js/node/core/src/dev-service.ts`                         | foundations | full-body |
| `packages/js/node/core/src/exec.ts`                                | foundations | screened  |
| `packages/js/node/core/src/file-lock.ts`                           | foundations | full-body |
| `packages/js/node/core/src/file.ts`                                | foundations | full-body |
| `packages/js/node/core/src/process-lock.ts`                        | foundations | screened  |
| `packages/js/node/core/src/project-utils.ts`                       | foundations | screened  |
| `packages/js/node/core/test/bundle.test.ts`                        | foundations | targeted  |
| `packages/js/node/core/test/config-utils.test.ts`                  | foundations | targeted  |
| `packages/js/node/core/test/fixtures/bundle-probe.ts`              | foundations | targeted  |
| `packages/js/node/databricks-zerobus/src/zerobus.ts`               | node        | targeted  |
| `packages/js/node/databricks/src/context.ts`                       | node        | targeted  |
| `packages/js/node/email/src/config.ts`                             | node        | targeted  |
| `packages/js/node/email/src/plugin.ts`                             | node        | targeted  |
| `packages/js/node/email/src/transport.ts`                          | node        | targeted  |
| `packages/js/node/email/test/config.test.ts`                       | node        | targeted  |
| `packages/js/node/fs`                                              | foundations | screened  |
| `packages/js/node/fs/src/local-fs.ts`                              | foundations | full-body |
| `packages/js/node/fs/src/local-path.ts`                            | foundations | full-body |
| `packages/js/node/fs/src/os-path.ts`                               | foundations | full-body |
| `packages/js/node/fs/test/local-fs.test.ts`                        | foundations | targeted  |
| `packages/js/node/genie/src/feedback.ts`                           | node        | targeted  |
| `packages/js/node/genie/src/space.ts`                              | node        | targeted  |
| `packages/js/node/lakebase/README.md`                              | node        | targeted  |
| `packages/js/node/lakebase/src/address.ts`                         | node        | targeted  |
| `packages/js/node/lakebase/src/client.ts`                          | node        | targeted  |
| `packages/js/node/lakebox/index.ts`                                | node        | targeted  |
| `packages/js/node/lakebox/README.md`                               | node        | targeted  |
| `packages/js/node/lakebox/src/_ssh_ssh2.ts`                        | node        | targeted  |
| `packages/js/node/lakebox/src/key-store.ts`                        | node        | targeted  |
| `packages/js/node/lakebox/src/rest.ts`                             | node        | targeted  |
| `packages/js/node/lakebox/src/ssh.ts`                              | node        | targeted  |
| `packages/js/node/model-protocol/src/gateway-decode.ts`            | node        | targeted  |
| `packages/js/node/model-protocol/src/serving-wire.ts`              | node        | targeted  |
| `packages/js/node/model/src/model-catalog.ts`                      | node        | targeted  |
| `packages/js/node/model/src/model-client.ts`                       | node        | targeted  |
| `packages/js/node/model/src/reasoning-translation.ts`              | node        | targeted  |
| `packages/js/node/model/src/resolve.ts`                            | node        | targeted  |
| `packages/js/node/path`                                            | foundations | screened  |
| `packages/js/node/path/src/find.ts`                                | foundations | full-body |
| `packages/js/node/path/src/scan.ts`                                | foundations | full-body |
| `packages/js/node/path/src/watch.ts`                               | foundations | full-body |
| `packages/js/node/postgres`                                        | foundations | screened  |
| `packages/js/node/postgres/index.ts`                               | follow-up   | targeted  |
| `packages/js/node/postgres/README.md`                              | follow-up   | targeted  |
| `packages/js/node/postgres/src/advisory-lock.ts`                   | foundations | full-body |
| `packages/js/node/postgres/src/bindings.ts`                        | foundations | full-body |
| `packages/js/node/postgres/src/contracts.ts`                       | follow-up   | targeted  |
| `packages/js/node/postgres/src/persistence.ts`                     | foundations | full-body |
| `packages/js/node/postgres/src/session.ts`                         | foundations | full-body |
| `packages/js/node/postgres/src/topic-bus.ts`                       | foundations | full-body |
| `packages/js/node/postgres/test/contracts.test.ts`                 | follow-up   | targeted  |
| `packages/js/node/postgres/test/persistence.test.ts`               | follow-up   | targeted  |
| `packages/js/node/postgres/test/topic-bus.test.ts`                 | foundations | targeted  |
| `packages/js/node/search/index.ts`                                 | follow-up   | targeted  |
| `packages/js/node/search/src/client.ts`                            | node        | targeted  |
| `packages/js/node/search/src/config.ts`                            | node        | targeted  |
| `packages/js/node/search/src/lakebase.ts`                          | node        | targeted  |
| `packages/js/node/search/test/lakebase-plugin.test.ts`             | node        | targeted  |
| `packages/js/node/search/test/lakebase.test.ts`                    | follow-up   | targeted  |
| `packages/js/node/tunnel/index.ts`                                 | node        | targeted  |
| `packages/js/node/tunnel/src/code-email.ts`                        | node        | targeted  |
| `packages/js/node/tunnel/src/frp.ts`                               | node        | targeted  |
| `packages/js/node/tunnel/src/gate.ts`                              | node        | targeted  |
| `packages/js/node/tunnel/src/path-proxy.ts`                        | node        | targeted  |
| `packages/js/node/tunnel/src/portr.ts`                             | node        | targeted  |
| `packages/js/node/tunnel/src/request-context.ts`                   | node        | targeted  |
| `packages/js/node/tunnel/src/send-code.ts`                         | node        | targeted  |
| `packages/js/node/tunnel/src/signing-key.ts`                       | node        | targeted  |
| `packages/js/node/tunnel/src/supervisor.ts`                        | node        | targeted  |
| `packages/js/node/tunnel/test/frp.test.ts`                         | node        | targeted  |
| `packages/js/node/tunnel/test/gate.test.ts`                        | node        | targeted  |
| `packages/js/shared/appkit/src/debug/contracts.ts`                 | foundations | full-body |
| `packages/js/shared/auth/src/auth.ts`                              | foundations | full-body |
| `packages/js/shared/auth/src/browser.ts`                           | foundations | full-body |
| `packages/js/shared/auth/src/client.ts`                            | foundations | full-body |
| `packages/js/shared/auth/src/config.ts`                            | foundations | full-body |
| `packages/js/shared/auth/src/profile.ts`                           | foundations | full-body |
| `packages/js/shared/core/src/async-utils.ts`                       | foundations | full-body |
| `packages/js/shared/core/src/environment-utils.ts`                 | foundations | full-body |
| `packages/js/shared/core/src/execution.ts`                         | foundations | full-body |
| `packages/js/shared/core/src/http.ts`                              | foundations | full-body |
| `packages/js/shared/core/src/json.ts`                              | foundations | full-body |
| `packages/js/shared/core/src/net.ts`                               | foundations | screened  |
| `packages/js/shared/core/src/object.ts`                            | foundations | screened  |
| `packages/js/shared/core/src/options.ts`                           | foundations | full-body |
| `packages/js/shared/core/src/string-utils.ts`                      | foundations | screened  |
| `packages/js/shared/core/src/token.ts`                             | foundations | full-body |
| `packages/js/shared/email-template/src/template.tsx`               | node        | targeted  |
| `packages/js/shared/email/src/email.ts`                            | foundations | full-body |
| `packages/js/shared/fs/src/base-fs.ts`                             | foundations | screened  |
| `packages/js/shared/fs/src/fs.ts`                                  | foundations | screened  |
| `packages/js/shared/fs/src/posix-path.ts`                          | foundations | full-body |
| `packages/js/shared/graphiti/src/options.ts`                       | foundations | full-body |
| `packages/js/shared/lakebox/src/client.ts`                         | foundations | full-body |
| `packages/js/shared/model-gateway/src/client.ts`                   | foundations | full-body |
| `packages/js/shared/model-gateway/src/contracts.ts`                | foundations | full-body |
| `packages/js/shared/model-gateway/src/options.ts`                  | foundations | screened  |
| `packages/js/shared/model-gateway/src/routes.ts`                   | foundations | full-body |
| `packages/js/shared/model-gateway/src/upstream.ts`                 | foundations | full-body |
| `packages/js/shared/search/src/search-schemas.ts`                  | foundations | full-body |
| `packages/js/ui/appkit/index.table.react.ts`                       | follow-up   | targeted  |
| `packages/js/ui/appkit/README.md`                                  | app-ui      | targeted  |
| `packages/js/ui/appkit/src/react/storage.ts`                       | app-ui      | targeted  |
| `packages/js/ui/appkit/src/search/react/use-search.ts`             | follow-up   | targeted  |
| `packages/js/ui/appkit/src/table/react/data-table-state.ts`        | follow-up   | targeted  |
| `packages/js/ui/appkit/src/table/react/data-table.tsx`             | follow-up   | targeted  |
| `packages/js/ui/appkit/test/data-table.test.ts`                    | follow-up   | targeted  |
| `packages/js/ui/lakebox/README.md`                                 | app-ui      | targeted  |
| `packages/js/ui/lakebox/src/react/client.ts`                       | app-ui      | targeted  |
| `packages/js/ui/lakebox/src/react/service-url.ts`                  | app-ui      | targeted  |
| `packages/js/ui/lakebox/src/react/use-lakebox.ts`                  | app-ui      | targeted  |
| `packages/js/ui/mastra/README.md`                                  | app-ui      | targeted  |
| `packages/js/ui/mastra/src/react/_history-messages.ts`             | app-ui      | targeted  |
| `packages/js/ui/mastra/src/support/active-runs.ts`                 | app-ui      | targeted  |
| `packages/js/ui/mastra/src/support/mastra-client.ts`               | app-ui      | targeted  |
| `packages/js/ui/mastra/src/support/request-context.ts`             | app-ui      | targeted  |
| `packages/js/ui/mastra/src/support/thread-persistence.ts`          | app-ui      | targeted  |
| `packages/py/graphiti/pyproject.toml`                              | remaining   | full-body |
| `packages/py/graphiti/README.md`                                   | follow-up   | targeted  |
| `packages/py/graphiti/src/dbx_tools/graphiti/database.py`          | remaining   | full-body |
| `packages/py/graphiti/src/dbx_tools/graphiti/main.py`              | remaining   | full-body |
| `packages/py/graphiti/src/dbx_tools/graphiti/options.py`           | remaining   | full-body |
| `packages/py/graphiti/src/dbx_tools/graphiti/postgraph/driver.py`  | remaining   | full-body |
| `packages/py/graphiti/src/dbx_tools/graphiti/projection.py`        | remaining   | full-body |
| `packages/py/graphiti/src/dbx_tools/graphiti/runtime.py`           | remaining   | full-body |
| `packages/py/graphiti/tests/test_graphiti.py`                      | remaining   | screened  |
| `packages/py/graphiti/tests/test_projection.py`                    | remaining   | screened  |
| `packages/py/node-runtime/pyproject.toml`                          | remaining   | full-body |
| `packages/py/node-runtime/README.md`                               | remaining   | full-body |
| `packages/py/node-runtime/shims/abort.ts`                          | remaining   | full-body |
| `packages/py/node-runtime/shims/bootstrap.ts`                      | remaining   | full-body |
| `packages/py/node-runtime/shims/databricks-runtime-auth.ts`        | remaining   | full-body |
| `packages/py/node-runtime/shims/host.ts`                           | remaining   | full-body |
| `packages/py/node-runtime/shims/node___child_process.ts`           | remaining   | full-body |
| `packages/py/node-runtime/shims/node___fs__promises.ts`            | remaining   | screened  |
| `packages/py/node-runtime/src/dbx_tools/node_runtime/__init__.py`  | remaining   | full-body |
| `packages/py/node-runtime/src/dbx_tools/node_runtime/__main__.py`  | remaining   | full-body |
| `packages/py/node-runtime/src/dbx_tools/node_runtime/bootstrap.py` | remaining   | full-body |
| `packages/py/node-runtime/src/dbx_tools/node_runtime/runtime.py`   | remaining   | full-body |
| `packages/py/node-runtime/tests/test_runtime.py`                   | remaining   | screened  |
| `packages/py/node-runtime/tests/test_shim_runtime.py`              | remaining   | screened  |
| `projen/README.md`                                                 | follow-up   | targeted  |
| `projen/src/_packaging-output.ts`                                  | follow-up   | targeted  |
| `projen/src/python-packaging.ts`                                   | follow-up   | targeted  |
| `projen/tasks/publish.ts`                                          | follow-up   | targeted  |
| `projen/test/publish-task.test.ts`                                 | follow-up   | targeted  |
| `projen/test/python-publish.test.ts`                               | follow-up   | targeted  |
| `projenrc/packages/cli-ui.ts`                                      | follow-up   | targeted  |
| `projenrc/packages/node.ts`                                        | node        | targeted  |
| `README.md`                                                        | follow-up   | targeted  |

## Changed Since Initial Inventory

No baseline argument supplied; do not claim changed-since-review verification from this generation.

| Unit | Changed/added paths |
| ---- | ------------------- |

## Exclusions And Derived Ownership

- Git-ignored dependency installs, caches, build output, credential files, local worktrees and user skill copies are excluded. Tracked generated files stay inventoried, but require owner/freshness review rather than pretending generated-body reading establishes source ownership.
- Generated `_generated` Python source and runtime bundles: generator/sync/shim owners; Postgraph vendor boundary: source provenance plus local adapters/tests. No blanket vendor correctness claim.
- Audit artifacts remain mapped but deliberately have no content fingerprint, avoiding recursive inventory/report fingerprint drift.
- Existing dirty AppKit-generator/brand files remain inventoried. The later user update includes all dirty work unless completely unfinished; their integrated owner reviews/tests them for release inclusion. Bounded worker edit exclusions do not automatically exclude those changes from release.
- The literal local `~/.codex` skill-copy paths reported by the initial slop scan are ignored (verified with git check-ignore), not tracked product findings. Final configured-scan scope needs rechecking in the validated release snapshot.
- `shared/genie-code` has no active manifest and no tracked source in this inventory; leftover generated/cache directories are not a new workspace or silent deletion target.

## Explicit Review Limits

- No assertion of every-line manual review, exhaustive test-body reading, complete third-party implementation review, or fresh live verification of all optional integrations.
- Windows ACL/native service-manager behavior, live Azure FRP, PostgreSQL replica rate limiting and authenticated multi-principal UI scenarios were not exercised in this follow-up.
- PythonMonkey fetch/subprocess gaps, broader config manifests, archive metadata, and candidate caches have explicit follow-up owners. Unit review completion does not mean these findings are fixed.
- Full root suites were verified for 0.11.29. Follow-up source uses focused checks at the user's request; evidence.md records its separate release/deployment results. Earlier broad-suite success is not attributed to the new edits.
- Historical original untracked bytes cannot be reconstructed from the surviving initial status/patch. Both original untracked tunnel source/test paths are now tracked and reviewed; exact original-byte preservation is not claimed.

## Consumed Report Fingerprints

| Local report         | SHA-256                                                            |
| -------------------- | ------------------------------------------------------------------ |
| `reviews.md`         | `765f93f417ea533271b6ac5a3a96bad9eefe746e3f6cf845694de115fe85362a` |
| `reviewed-paths.tsv` | `410a352c136b81236c6b5d587999fdfd691e9454dd522c16925fa067c524dc8b` |
| `preservation.md`    | `3f3895e1986abd22c85743eb70b717c1fdb68d8d1cf4ef00e7fbc4f409f85580` |

Reproduce from the checkout with `bun backlog/archive/docs/history/changes/2026-12-06-audit-repository-ownership-and-quality/inventory.mjs`. Review dispositions and named depth now come from committed artifacts, not temporary reports. An optional `--baseline <snapshot.json>` accepts a separately preserved source snapshot. This only regenerates this change's inventory, owner graph and coverage; it is not a repository analyzer or a synthesis task. The committed inventory and report fingerprints retain the pre-archive snapshot described in evidence.md.
