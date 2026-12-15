---
id: doc-70
title: Core-first duplication cleanup
type: other
created_date: '2026-12-11T22:43:54Z'
updated_date: '2026-12-15T02:01:20Z'
---
---
id: doc-70
title: Core-first duplication cleanup
type: other
created_date: '2026-12-11T22:43:54Z'
updated_date: '2026-12-11T22:47:52Z'
---
> Imported supporting material for [TASK-85](../../../tasks/task-85%20-%20Core-first-duplication-cleanup.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: active
created: 2026-11-10
specs: none
---

# Core-first duplication cleanup

## Scope

Audit shared and Node core first, then their filesystem, configuration,
authentication, model, and Projen engine consumers. Use Code Index structural
search to discover candidates and inspect current source, tests, dependencies,
and installed owner APIs before editing. Preserve concurrent work and keep
validation failures outside the changed behavior out of this cleanup.

Generated entrypoints and configuration must be regenerated from their owners.
Remove replaced implementations rather than retaining compatibility aliases.

## Findings and dispositions

| Priority | Finding | Owner and evidence | Disposition |
| --- | --- | --- | --- |
| 1 | Host-path boundary checks are repeated in core bundle/config/bin, Node filesystem/path, and Projen engine code. Several checks reject valid `..name` descendants. | Node's installed `path` declarations provide `relative` and `isAbsolute`, without a containment operation. Node core can own the missing host-path primitive without depending on the higher-level path package. Shared filesystem paths have separate portable namespace semantics. | Implement `file.relativePathWithin`; preserve caller-specific root rejection and realpath checks. |
| 2 | Foundational adjacent packages may repeat core collection, JSON, error, cache, and async behavior. | Inspect the existing shared-core and core APIs; parallel audit covers path, filesystem, cache, and Postgres. | In progress. |
| 2 | Auth, Databricks, Lakebase, and model engines may repeat core or package-owned policy. | Parallel audit checks exact owner APIs and lifecycle differences. | In progress. |
| 3 | Projen and Python binding engines may repeat dependency discovery, subprocess, parsing, and generation behavior. | Read-only structural audit compares current sources with installed Projen APIs. | In progress. |
| 3 | Bundle/configuration discovery duplicates bundle filenames and command construction. | `core/bundle.ts` and `core/config-utils.ts` have different async/sync, caching, logging, and error contracts. | Investigate after the containment change; do not merge the distinct lifecycles merely to reduce lines. |

## Acceptance checks

- Every changed utility has one owner and direct callers.
- Host containment covers root equality, filesystem roots, dot segments,
  sibling prefixes, real escapes, and names beginning with `..`.
- Focused changed-package tests pass; unrelated failures are reported without
  attempted repairs.
- Generated changes receive one owner-driven synthesis. Repeat synthesis only
  for a Projen or generator upgrade, a substantial generator-ownership change,
  or suspected nondeterminism.
- Documentation links, version/workspace invariants where applicable, and
  repository-wide structural review are checked.

## Baseline evidence

- Code Index searches found the host containment copies in core, filesystem,
  path, and Projen code, including copies with different function names.
- AI-SLOP Detector duplicate sweeps of shared core and Node core each reported
  zero issues. Semantic review remains necessary because these checks are
  scattered and syntactically different.

## Priority 2 and 3 audit dispositions (2026-12-14)

| Candidate | Disposition | Evidence / reason |
| --- | --- | --- |
| Node core JSON file readers vs shared-core `json.parse` / `parseRecord` | Rejected | File readers intentionally throw on malformed on-disk JSON; shared-core helpers intentionally convert malformed external text to a fallback. Different error contracts. |
| Auth Databricks CLI token parsing vs shared-core JSON helpers | Rejected | Auth preserves parse failure as an `AuthError` cause and then applies token-specific field normalization; shared-core non-throwing parsing would lose that diagnostic contract. |
| Node fs `os-path` memoization vs core `cachedRecord` / shared-core `memoize` | Rejected | `os-path` cache is keyed by resolved cwd, supports explicit cache bypass semantics, and exposes test invalidation; `cachedRecord` is record-only with no invalidation and `memoize` is zero-argument. |
| Node cache tiered persistence vs core/shared-core cache helpers | Rejected | This package owns Cacheable/Keyv memory-plus-persistence lifecycle, promotion, flush, disconnect, and stale-refresh behavior; lower-level helpers do not provide those semantics. |
| Projen task subprocess wrappers vs core `spawn` / `spawnSync` | Rejected | Projen wrapper adds task-specific stdout/stderr/check defaults and Bun executable substitution; it already delegates process execution to core. |
| Projen/Python binding generators and bundle/config discovery | Rejected | Generation, sync, and bundle/config loaders have distinct lifecycle, cache, logging, and error contracts; no single installed owner API provides a behaviorally equivalent replacement. |

No additional Priority 2 or 3 consolidation met the single-owner threshold in this audit. Priority 1 containment remains complete.
