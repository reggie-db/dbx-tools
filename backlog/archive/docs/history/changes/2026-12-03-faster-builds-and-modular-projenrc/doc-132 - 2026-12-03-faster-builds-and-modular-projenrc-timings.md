---
id: doc-132
title: 2026-12-03-faster-builds-and-modular-projenrc - timings
type: other
created_date: '2026-12-11T22:44:39Z'
updated_date: '2026-12-11T22:58:36Z'
---
> Imported supporting material for [TASK-7](../../../../tasks/task-7%20-%202026-12-03-faster-builds-and-modular-projenrc.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Build Timing Baseline

Measured on December 2, 2026 in the clean
`faster-builds-and-modular-projenrc` worktree before build-pipeline changes.

- Hardware: Apple silicon, 14 logical CPUs, 48 GiB memory
- Toolchain: Bun 1.4.4, Projen 0.105.14, uv 0.11.28
- Method: `/usr/bin/time -l`; peak RSS is the maximum resident set size divided
  by 1,048,576
- Expected failures were recorded rather than repaired

## Before

| Lane | Wall time | Peak RSS | Exit |
| --- | ---: | ---: | ---: |
| `bunx projen` | 3.5 s | 323 MiB | 0 |
| `pre-compile` | 1.2 s | 211 MiB | 0 |
| `compile` cold | 88.3 s | 2,834 MiB | 0 |
| `compile` warm | 31.2 s | 1,537 MiB | 0 |
| ESLint: `packages/js/shared packages/js/cli` | 14.7 s | 2,080 MiB | 0 |
| ESLint: `packages/js/node` | 32.2 s | 3,692 MiB | 1 |
| ESLint: `packages/js/ui packages/demo projen` | 17.1 s | 3,354 MiB | 0 |
| `py:lint` | 7.9 s | 180 MiB | 0 |
| `test:unit` run 1 | 73.9 s | 956 MiB | 1 |
| `test:unit` run 2 | 70.7 s | 933 MiB | 1 |
| `test:unit` run 3 | 72.2 s | 985 MiB | 1 |
| `test:integration` | 37.6 s | 321 MiB | 0 |
| `py:test` | 17.4 s | 456 MiB | 0 |

## ESLint Error Baseline

The node root reports 10 errors:

| File | Location | Rule |
| --- | --- | --- |
| `packages/js/node/appkit-model-gateway/src/models.ts` | 74:26 | `prettier/prettier` |
| `packages/js/node/appkit/src/workspace-client.ts` | 407:9 | `curly` |
| `packages/js/node/model-protocol/src/provider.ts` | 12:9 | `prettier/prettier` |
| `packages/js/node/model-protocol/src/provider.ts` | 91:22 | `prettier/prettier` |
| `packages/js/node/model-protocol/src/provider.ts` | 93:3 | `prettier/prettier` |
| `packages/js/node/model-protocol/src/provider.ts` | 95:1 | `prettier/prettier` |
| `packages/js/node/model-protocol/src/serving-wire.ts` | 307:36 | `prettier/prettier` |
| `packages/js/node/model-protocol/src/serving-wire.ts` | 336:31 | `prettier/prettier` |
| `packages/js/node/model-protocol/test/provider.test.ts` | 312:18 | `prettier/prettier` |
| `packages/js/node/model-protocol/test/provider.test.ts` | 337:18 | `prettier/prettier` |

## Unit-Test Failure Baseline

The union across three serial `test:unit` runs is:

- `AppKit workspace authentication > keeps every client and delayed SDK call in its own dynamic auth scope`
- `server-less AppKit gate > uses the same authGate plugin without a server plugin`
- `ModelClient > coalesces cached discovery and refreshes explicitly`
- `ModelClient > isolates catalogues by principal`
- `ModelClient > measures missing embedding dimensions from the selected endpoint`

The first two failed in every run. The three `ModelClient` tests failed in runs
2 and 3 only.

## Lint and Format After

Measured after replacing the three serial ESLint scopes with one native
invocation using a content cache. The process needs an 8 GiB V8 heap limit to
complete the cold type-aware pass; Node's default 4 GiB heap exhausted before
the cache could be persisted.

| Lane | Wall time | Peak RSS | Exit |
| --- | ---: | ---: | ---: |
| ESLint cold | 49.0 s | 5,386 MiB | 1 |
| ESLint warm | 1.6 s | 320 MiB | 1 |

The only ESLint error after removing formatter ownership is the pre-existing
`curly` error in `packages/js/node/appkit/src/workspace-client.ts`. A serial
probe added a syntax error beneath each former lint scope (`packages/js/shared`,
`packages/js/node`, and `packages/js/ui`); one ESLint invocation reported all
three before the probes were removed. No `prettier/prettier` findings remain.

`format:check` passes over maintained source and configuration roots while
excluding generator-owned outputs and archived documentation. Deliberately
misformatted TypeScript and JSON probe files were both reported before removal.

## After

Measured after the lane, incremental type-check, generator, and workflow
changes. Cold measurements removed workspace `lib/`, `dist/`, ESLint cache, and
TypeScript build-info outputs first. Expected baseline failures remain recorded
as non-zero exits.

| Lane | Wall time | Peak RSS | Exit |
| --- | ---: | ---: | ---: |
| `bunx projen` | 2.03 s | 336 MiB | 0 |
| `pre-compile` | 2.84 s | 542 MiB | 0 |
| `compile` cold | 71.68 s | 3,105 MiB | 0 |
| `compile` warm | 2.52 s | 662 MiB | 0 |
| ESLint cold | 49.0 s | 5,386 MiB | 1 |
| ESLint warm | 1.6 s | 320 MiB | 1 |
| `py:lint` | 0.46 s | 67 MiB | 0 |
| `test:unit` run 1 | 49.43 s | 1,426 MiB | 1 |
| `test:unit` run 2 | 50.96 s | 1,409 MiB | 1 |
| `test:unit` run 3 | 50.11 s | 1,378 MiB | 1 |
| `test:integration` | 32.97 s | 312 MiB | 0 |
| `py:test` | 8.34 s | 410 MiB | 0 |
| Combined `py` lane | 4.53 s | 410 MiB | 0 |
| Full `build` cold | 91.92 s | 6,241 MiB | 1 |
| Full `build` warm | 58.07 s | 1,778 MiB | 1 |

The final cold and warm full builds both stayed within the acceptance budgets
of two minutes and one minute. The Python Node runtime bundle printed zero build
messages in both runs because its committed input and content fingerprints were
fresh; the required maximum is one build per run.

The final three unit runs stayed within the baseline failure union. The accepted
cold and warm full builds failed only the two consistently recorded AppKit
tests:

- `AppKit workspace authentication > keeps every client and delayed SDK call in its own dynamic auth scope`
- `server-less AppKit gate > uses the same authGate plugin without a server plugin`

Contention-sensitive tests in email transport, process/signal handling, file
locking, Smart Router, SSH, AppKit Memory, remote skills, and Projen fixture
generation run in the serial tail of the unit lane. This preserved their
assertions without raising timeouts.

## Failure Aggregation Probe

A temporary multi-line `curly` violation and a temporary assertion failure were
seeded, then removed. One `bun run test` completed every lane, reported both
failures, and exited 1 in 68.01 seconds with 5,926 MiB peak RSS. This confirms
that the default parallel runner aggregates failures. The same generated command
uses `DBX_TOOLS_SEQUENTIAL_VALIDATION=1` for the sequential fallback.
