---
id: doc-151
title: 2026-12-06-audit-repository-ownership-and-quality - design
type: other
created_date: '2026-12-11T22:44:53Z'
updated_date: '2026-12-11T23:06:25Z'
---
> Imported supporting material for [TASK-11](../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See [proposal.md](doc-156%20-%202026-12-06-audit-repository-ownership-and-quality-proposal.md) for motivation and authorization boundaries.
Planning discovery on December 6, 2026 found 47 declared JavaScript workspaces,
two Python packages, and 2,093 tracked files. These counts describe the planning
snapshot, not completed audit coverage; execution must derive a fresh inventory.

The root `.projenrc.ts` composes declarations from `projenrc/packages/` and
configures reusable behavior through `projen/src/` and `projen/tasks/`.
`projenrc/tasks.ts` already owns documentation checks and structural review;
`projenrc/lint.ts` owns lint/format integration. Existing policy tests live in
`test/workspace-dependency-policy.test.ts`, generator tests in `projen/test/`,
and documentation checks/tests in `docs/scripts/`. These are inspection and
extension candidates, not authorization to create another validator framework.

The [core-first duplication plan](../../../../../docs/work/enhancements/doc-70%20-%20Core-first-duplication-cleanup.md)
still contains unresolved items. The
[December 1 audit](../../documents/enhancements/doc-49%20-%20Codebase-tidy-audit.md)
is historical evidence, not proof that the current tree is clean. Active OpenSpec
changes cover development lifecycle, tunnel authentication, diagnostics, tool
scoping, and Postgraph initialization. Their current status must be reconciled
before creating remediation work.

The initial tunnel work separated standalone startup but still imported AppKit.
The authorized fix now separates framework-neutral `@dbx-tools/tunnel` from the
`@dbx-tools/appkit-tunnel` adapter. Portr route-service support and Azure FRP
sessions have different operational surfaces; both remain acceptance surfaces.
The adapter still needs the existing deferred-server mounting seam because the
installed AppKit public extension hooks run after plugin routes. That upstream
limitation is retained explicitly rather than weakening the authentication gate.

## Goals / Non-Goals

**Goals:**

- Account for every repository-owned file and package, with explicit generated,
  external, ignored, and dirty-file classifications.
- Review contracts and cross-layer behavior semantically, beyond textual clones.
- Produce reproducible, prioritized findings with one owner and disposition.
- Make the eventual fix sequence and regression protection reviewable.

**Authorization update (December 6, 2026):** The user requested the audit and
fixes followed by release and demo deployment. This supersedes the original
audit-only approval boundary wherever it appears below. Confirmed fixes use the
existing owner, regression tests, generated documentation, and release gates.
The later user update includes existing dirty generator/brand work unless
completely unfinished. The integrated owner reviews/tests it for inclusion;
bounded workers still preserve changes outside their assigned source ownership.

**Non-Goals:**

- Speculative rewrites, unverified consolidations, and unrelated dependency upgrades.
- Operating existing development/public services, sending messages, or restarting
  live tunnels. Workspace access is limited to the authorized demo deployment and
  its verification with the configured explicit profile.
- Treating fewer packages, fewer schemas, or lower LOC as correctness goals.
- Revalidating every upstream dependency's implementation or hand-reviewing
  generated output as if it were a separate source owner.

## Decisions

### 1. Inventory the tree before selecting hotspots

Use Git's tracked-file inventory, relevant untracked source, declared workspace
members, package manifests, export maps, and generator registrations together.
Assign every tracked file to exactly one coverage row; list relevant untracked
files explicitly, without publishing secrets. Record exclusions and their
reason. Ignored caches, dependencies, virtual environments, agent worktrees,
build output, and credential files are outside repository-source scanning.
Tracked generated/vendor files remain accounted for through their source owner,
provenance, freshness checks, and boundary review.

`coverage.md` records each unit's paths, source owner, upstream owner/version,
contract/ownership review, behavior/security review, tests/docs review, evidence,
and status (`pending`, `reviewed`, or `blocked`). Use `not-applicable` per review
dimension with a reason, not as a whole-package shortcut. A directory listing or
automated scan alone cannot mark a unit reviewed. Report unmapped files and
changed-since-review units before completion.

Alternative rejected: scanning only high-churn or high-LOC packages. Hotspots
determine review order, not whether a package receives review.

### 2. Review in dependency order, then review seams

| Pass               | Repository surfaces                                                                          | Required review                                                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation         | `packages/js/shared/core`, Node core, path, filesystem, cache, Postgres                      | Existing utility ownership, platform semantics, locks, errors, bounded caches, parsing, cancellation, process trees                                   |
| Contracts          | Every `packages/js/shared/*` package, plus contracts declared elsewhere                      | Serialization boundaries, schemas/types/options, browser safety, route/constants ownership, generated bindings                                        |
| Runtime            | Every `packages/js/node/*` capability and AppKit adapter                                     | SDK/framework reuse, authentication, trust boundaries, HTTP/WebSocket behavior, sidecars, connection/resource lifecycle, retries                      |
| Clients            | `packages/js/ui/*`, `packages/demo`, all CLI packages                                        | Published config/route consumption, option resolution, duplicate runtime policy, accessibility, state/errors, host-framework coupling                 |
| Python             | `packages/py/*`, bindings and embedded runtime                                               | Pydantic/model reuse, Python/TypeScript wire parity, async/thread/callback boundaries, credentials, persistence, native fallback behavior             |
| Build and delivery | `projen/`, `projenrc/`, root configuration, `scripts/`, `.github/`, `test/`, manifests/locks | Native Projen ownership, generated paths, dependency/peer/export graph, portable installs, build/test coverage, release integrity and secret handling |
| Documentation      | Root/package READMEs, `docs/`, `backlog/docs/`, branding and tracked agent/editor guidance       | Runnable workflows, examples, API/CLI generation, stale claims/plans, links, current versus archived behavior                                         |
| Cross-layer seams  | Shared → runtime → AppKit → UI/CLI/demo; TypeScript → Python; generator → consumer           | Consistent contracts/defaults/errors, optional-dependency reach, no duplicate policy, actual end-to-end validation coverage                           |

For each unit, inspect exact installed public APIs, declarations, exports, source,
and authoritative documentation before declaring an overlap or missing capability.
Use Code Index for semantic discovery when available, direct search for callers,
and Git history for removed or recurring implementations. Record tool absence or
stale indexes and use bounded direct inspection instead of implying indexed
coverage. Record upstream gaps and distinguish adapters from duplicated policy.

### 3. Treat contract ownership as a separate review dimension

For every changed or duplicated contract candidate:

- Locate its canonical owner and all producers, consumers, examples, fixtures,
  dependency-injection interfaces, and generated exports.
- Classify serialized input, validated output, and in-process behavior. Reuse
  exported types, module surfaces, callback signatures, and genuine subsets or
  extensions rather than comparing names alone.
- Compare schema fields, enum vocabulary, defaults, validation, coercion,
  transforms, refinements, optional/null behavior, and unknown-key policy.
  Derive schema-owned value types with `z.input`, `z.output`, or `z.infer`;
  distinguish schema-object `typeof` from valid module/function `typeof`.
- Verify validation happens at the trust boundary. A cast, `satisfies`, or type
  predicate signature is not evidence of runtime validation. Identify repeated
  parsing only when the already-validated trust/lifetime boundary permits reuse.
- Keep resources and callables as in-process types. Do not force them into Zod
  or add schema dependencies solely to eliminate an ordinary options interface.
- Preserve genuinely different wire semantics, runtime/library boundaries, and
  optional dependencies; document intentional duplication with evidence.

Planning references: installed Zod 4.6.7 and TypeScript 5.9.3 declarations,
[Zod value inference](https://zod.dev/basics),
[Zod composition APIs](https://zod.dev/api), and
[TypeScript utility types](https://www.typescriptlang.org/docs/handbook/utility-types.html).
Re-resolve installed versions during execution. The existing skills' Contract
Ownership Gate owns the general workflow; this section selects audit evidence.

### 4. Keep findings and remediation separate

Create `findings.md` with stable finding IDs. Each finding includes severity,
confidence, dated path/symbol evidence, affected callers, canonical owner and
installed API/version where relevant, reproduction or concrete failure mode,
impact, proposed smallest fix, test/doc consequences, and disposition.

Use `confirmed`, `candidate`, and `not-reproduced` as evidence states. Use
`implemented-local`, `proposed-fix`, `retain`, `defer`, and `owned-elsewhere` as
dispositions. Local implementation is not publication or deployment. A deliberate retain needs a semantic reason;
a deferral needs its blocker or review trigger. Link related active work by ID/path.
Recheck historical findings and close stale candidates with evidence.

Prioritize security/data loss, correctness and lifecycle failures, contract and
dependency ownership, then maintainability/docs. Measure production code,
tests, generated output, and documentation separately when estimating reduction.
Do not optimize for raw deletion counts. Put severe findings first in the report.
The December 6 authorization covers confirmed owner-first fixes; speculative
consolidations and unrelated rewrites still require a separate decision.

Alternative rejected: a repository-wide rewrite bundled into the audit. It
prevents independent review and risks overwriting current work.

### 5. Reuse enforcement owners; prove what each check can detect

Run `bun run slop:review` and inspect its actual scope and attribution. Broader
`pulse` or targeted sweeps must use `.slopconfig.yaml`. The planning baseline
returned a nonblocking warning with three Python skill-script paths under a
literal `~/` directory inside the checkout; execution must establish whether
those paths are tracked and correctly excluded before treating them as product
findings. Tool-reported coverage is not automatically repository coverage.

For recurring patterns, inspect existing ESLint/TypeScript, repository-policy,
generator, documentation, and schema tests first. Recommend the narrowest owner
extension with a failing fixture, passing fixture, known false positives, scope,
and validation cost. Use compiler/AST-aware checks where symbol identity matters;
do not propose a regex ban on all interfaces, `typeof`, casts, or similar field
lists. No new analyzer framework or dependency is presumed necessary.

Keep semantic contract review explicit where automation cannot establish intent.
Skill instructions are procedural prevention, not proof that a future change
cannot regress. Implement bounded regression checks in their existing owners
under the current fix authorization; leave broader analyzer proposals explicit.

### 6. Preserve a reproducible validation and safety record

`evidence.md` records revision/dirty baseline, tool/runtime versions, commands,
exit status, scope, results, skipped checks, and redacted log references. Capture
pre-existing failures separately. Inspect task side effects before running them;
use non-mutating modes or isolated temporary fixtures for generators/build checks
that would change the working tree. Do not stash, reset, clean, or stage user work.

Check source and test compilation separately: package build configurations can
exclude tests. Cover schema failures and input/output behavior with runtime
fixtures, package exports with consumer fixtures, and generated artifacts through
their owner. Avoid elapsed-time correctness assertions and credentialed/live
tests without authorization. Leave blocked checks visible.

Inspect existing root `test`/`build` task graphs before choosing aggregate runs.
They overlap: run each necessary lane once, reusing evidence only for the same
source snapshot. Full coverage does not require repeatedly running the same lane.
For documentation use existing source/README/link checks; use one owner-driven
synthesis if a later authorized generator/configuration change requires it.

## Acceptance Checks

- Every tracked file and relevant untracked source is mapped; no coverage row is
  silently omitted. Report reviewed/total counts and every blocked dimension.
- Every package receives contract/ownership, behavior/security, and test/docs
  review or a dimension-specific not-applicable explanation. All cross-layer
  seams have evidence beyond package-local scan output.
- Every finding has evidence, an owner, severity, disposition, and a verification
  path. Historical plans and active changes are cross-referenced without
  duplicate implementation tasks.
- The remediation handoff groups fixes by owning package in dependency order,
  states observable acceptance checks, and identifies any behavioral/API change
  that needs a new or updated spec. Proposed regression checks include positive
  and negative fixtures and their existing integration owner.
- `tasks.md` stays unchecked until the corresponding audit deliverable exists.
  A blocked runtime check is not reported as passing, and a completed audit does
  not claim the repository is defect-free or that remediation has shipped.
- Pre-existing work is not discarded or overwritten outside assigned ownership,
  and existing live services remain untouched. Authorized source corrections,
  final validation, and changed-since-review results are recorded.

## Risks / Trade-offs

- Full coverage is time-consuming → batch by owner, checkpoint the coverage
  matrix, and report remaining units instead of replacing review with sampling.
- Concurrent edits invalidate evidence → record source fingerprints and re-review
  changed units at handoff; never overwrite another agent's changes.
- Similar fields hide distinct semantics → inspect trust boundaries, defaults,
  transforms, and runtime dependencies before recommending consolidation.
- Broad checks mutate outputs or require credentials → inspect task definitions,
  isolate fixtures, and record blocked validation without changing live systems.
- Recurring instruction changes accumulate duplicate policy → keep general
  contract review in the canonical skill, repository constraints in `AGENTS.md`,
  and generated dbx-tools guidance in its existing generator.

## Execution And Handoff

Execution was authorized on December 6, 2026. Keep `coverage.md`, `findings.md`,
`evidence.md`, and `remediation.md` inside this change; do not create a parallel
enhancement plan. The evidence records completed local fixes, retained owner
constraints, sampled dimensions, and still-pending deep review. Do not mark a
broad task complete when only its high-risk sections received review.

The integrated owner establishes a validated release snapshot, includes dirty
brand/generator work after its owner review unless completely unfinished,
synthesizes from Projen once, regenerates owned
exports/docs, and runs release-grade validation before the existing release
transaction and explicit-profile demo deployment. Delivery is not complete until
publication, the complete GitHub workflow, and the deployed version are verified.

Rollback uses the repository's existing release/deployment workflow; this change
does not add another publisher or deployer. Keep the prior deployed application
available until the new deployment passes the existing health/version checks.

## Planning Validation

Checks performed on December 6, 2026 concern this guidance/proposal change, not
completion of the repository audit:

- The four updated skills pass the skill validator; `ai-skills doctor` reports
  a healthy registry with existing provider-plugin/overlay warnings.
- The generated dbx-tools skill passes its freshness check. The generator passes
  Node syntax and Prettier checks; seven repository-documentation tests pass.
- `docs:check-readmes` and `docs:link-check` pass, validating 219 generated pages;
  this change's local Markdown links also resolve.
- The initial audit-only proposal passed strict OpenSpec validation. The current
  authorization adds behavioral deltas and delivery tasks; current validation
  and achieved task status are recorded in `evidence.md` and `tasks.md`.
- Documentation lifecycle lint reports 53 pre-existing archive metadata
  findings. A direct ESLint attempt cannot check this `.mjs` through the root
  TypeScript project service; the configured root ESLint task covers TypeScript
  roots, not `docs/scripts/`. Both limitations remain for audit triage rather
  than causing unrelated configuration changes here.
- Changed-code structural review returns a nonblocking warning as recorded
  above. Existing tracked dirty diffs and untracked tunnel source/tests are
  preserved; no running application or tunnel is operated.
