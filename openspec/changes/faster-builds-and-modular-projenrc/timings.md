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
