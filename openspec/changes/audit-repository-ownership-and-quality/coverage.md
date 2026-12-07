# Coverage

Snapshot: December 6, 2026. This is a complete path/declaration mapping with targeted semantic audit and confirmed local fixes, not a completed top-to-bottom deep review. A path assignment, export scan, or passing suite does not satisfy an unreviewed behavioral/security dimension.

- Revision: `9215c0afd38b9d14eca021347226c3c66dcc28a5`. Inventory: **2135 tracked paths + 0 relevant untracked paths = 2135 uniquely mapped paths**, **78 coverage units**, **48 declared JavaScript workspaces**, **two Python packages**. Unmapped paths: **0**. Missing workspace manifests: **0**.
- `packages/js/node/appkit-tunnel` is included through its manifest/source and root workspace declaration. Deleted tracked source is retained as **0 tombstones**, not silently omitted.
- Reports explicitly identify **82 full-body source file reads** and **226 existing source/test/doc/manifest paths with named review depth**. Node and AppKit lists are conservatively targeted unless a report explicitly states full-body. This is a lower bound, not a line-by-line review count.
- Full unit-level contract + behavior/security + all tests/docs review: **0/78 units claimed complete**. The large unit tasks remain unchecked. Earlier web/generator blockers are resolved; release test/build and live delivery are verified in evidence. Remaining review dimensions stay pending rather than falsely passing.
- Source/fix snapshots were concurrent. Content changes remain re-review candidates; original-content baseline comparison remains open. Audit artifacts use `-` fingerprints to avoid self-reference.

## Dimension Legend

- `targeted`: cited source-body sections/contracts were read; other sections remain pending.
- `screened`: manifests/exports/search/inventory only; not semantic review.
- `sampled`: named adjacent tests/docs were read or run, not every test/document.
- `blocked`: a named validation blocker exists; it does not erase source review.
- `pending`: no evidence for the whole required dimension. `not-applicable` is used only with a dimension-specific reason, never to exempt a package.

## Unit Matrix

The exact per-file mapping/fingerprint is in `inventory.tsv`; package/dependency/export and generation ownership is in `owners.md`. Counts include source, tests, docs, and derived output; no LOC reduction is inferred.

| Unit                                    | Paths | Contract / owner          | Behavior / security                                            | Tests / docs                                         | Status / evidence                                                                                                                                                                                                              |
| --------------------------------------- | ----- | ------------------------- | -------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.github`                               | 3     | screened                  | pending                                                        | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `branding`                              | 7     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/README.md`                        | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/agent-skills`                     | 3     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/agents-and-genie.md`              | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/appkit-backend.md`                | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/appkit-mastra.md`                 | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/archived`                         | 56    | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/backlog`                          | 3     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/bugs`                             | 3     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/cli-and-local-services.md`        | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/data-and-files.md`                | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/email.md`                         | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/enhancements`                     | 2     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/get-started-appkit.md`            | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/lakebox.md`                       | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/memory-search-and-actions.md`     | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/model-gateway.md`                 | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/releases`                         | 160   | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/research`                         | 7     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/scripts`                          | 27    | screened                  | pending                                                        | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/shared-core.md`                   | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/source-doc-baseline.json`         | 1     | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `docs/toolchain.json`                   | 1     | screened                  | pending                                                        | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `openspec`                              | 92    | screened                  | not-applicable to prose/assets; tooling/content review pending | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `packages/demo`                         | 52    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/cli/args`                  | 13    | targeted (3 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: remaining; CLI tunnel separately owned                                                                                                                                                                                |
| `packages/js/cli/dbx-tools`             | 93    | targeted (18 named paths) | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: remaining; CLI tunnel separately owned                                                                                                                                                                                |
| `packages/js/cli/service`               | 35    | targeted (12 named paths) | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: service fix report: 52 tests and source/full test-project types pass; wider review pending                                                                                                                            |
| `packages/js/node/appkit`               | 54    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/node/appkit-generator`     | 43    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: generator fix checkpoint: 76 tests and source/full test-project types pass; wider review pending                                                                                                                      |
| `packages/js/node/appkit-lakebox`       | 44    | targeted (5 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/node/appkit-mastra`        | 84    | targeted (6 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/node/appkit-memory`        | 27    | targeted (7 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/node/appkit-model-gateway` | 40    | targeted (5 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/node/appkit-tunnel`        | 18    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: split / transports; combined gate/runtime/adapter/CLI suite passes 143 tests with two opt-in installer skips; source/test types and release test/build pass; live delivery verified in evidence; wider review pending |
| `packages/js/node/appkit-web-search`    | 34    | targeted (9 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: 66 tests pass; full test-project types and README/link blockers resolved; wider review pending                                                                                                                        |
| `packages/js/node/auth`                 | 33    | targeted (3 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/auth-fetch`           | 28    | targeted (8 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/auth-gate`            | 14    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: native database-scoped rate limiter and storage types; combined 143-test suite and affected test compile pass; wider review pending                                                                                   |
| `packages/js/node/cache`                | 15    | targeted (2 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/node/core`                 | 40    | targeted (12 named paths) | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/node/databricks`           | 21    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/databricks-zerobus`   | 12    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/email`                | 26    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/fs`                   | 17    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/node/genie`                | 20    | targeted (2 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/lakebase`             | 16    | targeted (3 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/lakebox`              | 24    | targeted (6 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/model`                | 42    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/model-protocol`       | 19    | targeted (2 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/path`                 | 24    | targeted (3 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/node/postgres`             | 22    | targeted (6 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/node/search`               | 34    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: node; targeted source/tests                                                                                                                                                                                           |
| `packages/js/node/tunnel`               | 42    | targeted (12 named paths) | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: split / transports; combined gate/runtime/adapter/CLI suite passes 143 tests with two opt-in installer skips; source/test types and release test/build pass; live delivery verified in evidence; wider review pending |
| `packages/js/shared/appkit`             | 14    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/auth`               | 19    | targeted (5 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/core`               | 43    | targeted (10 named paths) | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/email`              | 12    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/email-template`     | 15    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/fs`                 | 20    | targeted (3 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/generator`          | 16    | screened                  | pending                                                        | pending                                              | pending: generator fix checkpoint: 76 tests and source/full test-project types pass; wider review pending                                                                                                                      |
| `packages/js/shared/genie`              | 19    | screened                  | pending                                                        | pending                                              | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/graphiti`           | 13    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/lakebox`            | 14    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/mastra`             | 25    | screened                  | pending                                                        | pending                                              | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/model`              | 17    | screened                  | pending                                                        | pending                                              | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/model-gateway`      | 23    | targeted (5 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/shared/search`             | 13    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: foundations; named fixes/tests only                                                                                                                                                                                   |
| `packages/js/ui/appkit`                 | 69    | targeted (2 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/ui/lakebox`                | 22    | targeted (4 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/js/ui/mastra`                 | 101   | targeted (6 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: app-ui; sampled high-risk sections                                                                                                                                                                                    |
| `packages/py/graphiti`                  | 76    | targeted (9 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: remaining; CLI tunnel separately owned                                                                                                                                                                                |
| `packages/py/node-runtime`              | 31    | targeted (14 named paths) | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: remaining; CLI tunnel separately owned                                                                                                                                                                                |
| `projen`                                | 153   | screened                  | pending                                                        | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `projenrc`                              | 13    | targeted (1 named paths)  | targeted; remainder pending                                    | sampled; release gates pass; semantic review pending | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `root`                                  | 33    | screened                  | pending                                                        | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |
| `scripts`                               | 11    | screened                  | pending                                                        | pending                                              | pending: integration/source discovery; deep review pending                                                                                                                                                                     |

## Named File Review Depth

Paths describe the extant source at this report snapshot. Moved/deleted old tunnel paths are tracked in the inventory and split report rather than counted as current full-body reads.

| Path                                                               | Report      | Depth     |
| ------------------------------------------------------------------ | ----------- | --------- |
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
| `packages/js/node/appkit-memory/test/databricks.test.ts`           | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/README.md`                  | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/src/models.ts`              | app-ui      | targeted  |
| `packages/js/node/appkit-model-gateway/src/plugin.ts`              | app-ui      | targeted  |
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
| `packages/js/node/appkit/test/event-stream.test.ts`                | app-ui      | targeted  |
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
| `packages/js/node/postgres/src/advisory-lock.ts`                   | foundations | full-body |
| `packages/js/node/postgres/src/bindings.ts`                        | foundations | full-body |
| `packages/js/node/postgres/src/persistence.ts`                     | foundations | full-body |
| `packages/js/node/postgres/src/session.ts`                         | foundations | full-body |
| `packages/js/node/postgres/src/topic-bus.ts`                       | foundations | full-body |
| `packages/js/node/postgres/test/topic-bus.test.ts`                 | foundations | targeted  |
| `packages/js/node/search/src/client.ts`                            | node        | targeted  |
| `packages/js/node/search/src/config.ts`                            | node        | targeted  |
| `packages/js/node/search/src/lakebase.ts`                          | node        | targeted  |
| `packages/js/node/search/test/lakebase-plugin.test.ts`             | node        | targeted  |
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
| `packages/js/ui/appkit/README.md`                                  | app-ui      | targeted  |
| `packages/js/ui/appkit/src/react/storage.ts`                       | app-ui      | targeted  |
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
| `projenrc/packages/node.ts`                                        | node        | targeted  |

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

## Unfinished Review Dimensions

- Full core exec/process-tree shutdown, dependency resolver/installer, shared object/net algorithms, and all shared Genie/Mastra normalization contracts.
- Full model metadata/image/invoke, search provisioning/ingest, Genie streaming/visualization, Databricks filesystem/path, and auth profile/storage internals.
- All AppKit-Mastra and UI-Mastra bodies, every demo page/generator workflow, UI accessibility/live-browser behavior, and multi-principal authorization/cache scenarios.
- All consolidated CLI commands, all Python/interop source/tests, generated consumer parity, supported OS/native service-manager behavior.
- Full Projen/release/CI implementation review, every dependency/API edge, complete docs lifecycle/content review, and final package/README/CLI/API generation freshness.
- Final source plus affected test compile, nonduplicated aggregate validation, preservation comparison, publication, complete GitHub workflow, deployed demo health/version, and live Azure/Portr verification.

## Consumed Report Fingerprints

| Local report                               | SHA-256                                                            |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `/tmp/dbx-audit-foundations.md`            | `addfeef790ae54a4ed014af584754ef87f36c42d23b9fdbd499eb6a304cb57b0` |
| `/tmp/dbx-audit-node.md`                   | `77fb1f6f19c148406db1019bb19e43fee97aec2331dddcd544933ad85bfd14e1` |
| `/tmp/dbx-audit-app-ui.md`                 | `980883eaa18a95d639e33b3b7bf8f0ce22fd3f31e647f674462a7132cbaa897c` |
| `/tmp/dbx-audit-remaining.md`              | `8ea2f4f374da30a2904a0ff585760f10533378955e8aca5a61b90372ac14d83b` |
| `/tmp/dbx-tunnel-split-report.md`          | `26329f658e2aaa63ba1763972d82d465ca1de725cbf7798e182c45a79a47ef34` |
| `/tmp/dbx-fix-transports-report.md`        | `65ab7f1b7b43adccaafbdffe8956fa438514c21c1339a401ceecee3579af05c4` |
| `/tmp/dbx-fix-web-http-integration.md`     | `c8c52033c813175cd86bb948ba17bb22e5e779109bc77afd2f11d117b46d3e6d` |
| `/tmp/dbx-fix-fetch-owner-types-report.md` | `ebc5e7882e05c8dca77b6560574b7379c73c52d94e1d4c8dc0fd097211ffaf26` |
| `/tmp/dbx-fix-cli-service-report.md`       | `24302d19acb05c38fd025cc4fa2deb38def82c0679bdd7f2ea10df286d186b9a` |

Reproduce from the checkout with `bun openspec/changes/audit-repository-ownership-and-quality/inventory.mjs`. An optional `--baseline <snapshot.json>` requires a separately preserved original snapshot; the earlier temporary JSON was overwritten and is not preservation evidence. Named review-depth counts require the consumed local path-list reports; absent reports are not silently counted as reviewed. This only regenerates this change's inventory, owner graph and coverage; it is not a new repository analyzer or a synthesis task.
