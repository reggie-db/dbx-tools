---
id: doc-396
title: Local release efficiency - refresh targets
type: other
created_date: '2026-12-14T21:00:40Z'
updated_date: '2026-12-14T21:00:49Z'
---
# Refresh targets

Last verified: December 14, 2026, release v0.11.69.

| Target | Volatility / trigger | Authoritative refresh | Affected conclusions |
| --- | --- | --- | --- |
| Compiler roots, output cleanup and artifact reuse | High: any release/generator change; before picking up the task | Read `projen/tasks/publish.ts`, `projen/src/project-js.ts`, `.projen/tasks.json`, package export configs and lockfile/compiler inputs | Cold build, closure, safe reuse and compile comparison |
| Actual pack and upload concurrency | Medium: packing, process or worker-pool changes | Read `npm-packaging.ts`, `publish-npm.ts`, `npm-release.ts`, `_task-command.ts`, and shared-core `async-utils.ts` | Packing overlap, worker limits, registry dependency order |
| Cross-ecosystem barriers and cancellation | Medium: local release changes | Read `local-publish.ts`, `python-packaging.ts`, `release.ts` and their tests | Partial publication and shutdown guarantees |
| Validation and optional deploy reuse | Medium: configuration or vendoring changes | Read `projenrc/release.ts`, root test tasks, `workspace-vendor.ts` and generated native hooks | Avoid duplicate work without removing safety gates |
| Comparative phase timings and memory | Unknown until measured; rerun on relevant source/toolchain/machine changes | Side-effect-free artifact build or explicit smoke benchmark with recorded source/config/cache identity | Whether previous fan-out, root compile, bounded groups or reuse is actually faster |

Historical commit contents do not need periodic refresh. Do not depend on the ignored saved runtime log persisting. Update the task, source notes, hypothesis/evidence pages, synthesis and catalog when material current claims change.
