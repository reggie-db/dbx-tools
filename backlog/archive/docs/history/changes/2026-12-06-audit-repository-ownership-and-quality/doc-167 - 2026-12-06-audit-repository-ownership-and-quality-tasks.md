---
id: doc-167
title: 2026-12-06-audit-repository-ownership-and-quality - tasks
type: other
created_date: '2026-12-11T22:45:05Z'
updated_date: '2026-12-11T22:58:46Z'
---
> Imported supporting material for [TASK-11](../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

The December 6, 2026 follow-up authorizes the audit, confirmed fixes, release,
and demo deployment. Every area review updates `coverage.md`, `findings.md`, and
`evidence.md` with source/test/doc evidence, including a reason when a dimension
does not apply. A checked task requires the named evidence; writing a plan,
inventory, or fix does not complete another task's deep-review dimensions.
The later user update includes all dirty work unless completely unfinished,
including generator/brand work after the integrated owner's review/tests.

## 1. Establish Coverage And Existing Ownership

- [x] 1.1 Capture revision, dirty and relevant untracked paths, source fingerprints, tool versions, and safe validation prerequisites in `evidence.md`; verify the baseline excludes secret contents and preserves the current worktree.
- [x] 1.2 Derive the full file/workspace inventory from Git, manifests, Python workspace configuration, and generator registrations; create `coverage.md` and verify every tracked file maps to one unit and every exclusion names its source owner or reason.
- [x] 1.3 Map package exports, runtime/peer/optional dependencies, upstream versions, and generator ownership; verify the owner graph includes every declared package and source root rather than only published packages.
- [x] 1.4 Reconcile the active core-first plan, archived December 1 audit, current OpenSpec changes, and open bug investigations; record authoritative work owners and verify no remediation item duplicates an existing open task.
- [x] 1.5 Run `bun run slop:review` and scoped discovery using the configured exclusions; verify the report's actual file scope/attribution against the inventory and document candidate findings without treating a clean result as semantic review.

## 2. Foundation And Contract Audit

- [x] 2.1 Review shared-core and Node core helpers, parsing/configuration, process/executable handling, locks, and shutdown behavior against current owner APIs; verify caller searches and adjacent tests support each ownership or lifecycle disposition.
- [x] 2.2 Review path, shared/Node filesystem, cache, and Postgres packages; verify containment semantics, lock/connection ownership, bounded persistence, error handling, cancellation, and platform distinctions with existing tests or isolated non-network fixtures.
- [x] 2.3 Review every shared package and serialized declaration outside shared packages; verify a producer/consumer map identifies canonical schemas/types, route constants, enums, defaults, and generated bindings for each contract family.
- [x] 2.4 Trace mirrored type/schema/options candidates across source, test doubles, examples, and injected modules; verify each finding distinguishes schema values from schema objects, input from output, and in-process composition from wire validation.
- [x] 2.5 Inspect boundary parsing, coercion, transforms, refinements, optional/null and unknown-key policy; verify runtime/type tests cover the observed semantics and implement regression fixtures for confirmed fixes.

## 3. Runtime Capability Audit

- [x] 3.1 Review auth, auth-fetch, auth-gate, and Databricks integrations against their installed SDK/framework owners; verify profile/principal isolation, OBO/header trust, redirect/proxy handling, error redaction, and cancellation evidence without workspace access.
- [x] 3.2 Review Lakebase, Lakebox, and Zerobus capabilities; verify connection/credential lifecycle, SSH/process boundaries, retry/idempotency behavior, dependency reach, and test coverage against each current owner.
- [x] 3.3 Review model and model-protocol packages; verify catalog/discovery/routing ownership, cache scope, provider wire contracts, streaming/abort/error translation, and performance claims using existing fixtures and declarations.
- [x] 3.4 Review Genie, email, search, and tunnel capabilities; verify native API reuse, approval/identity boundaries, delivery and stream contracts, persistence, resource cleanup, and option/schema ownership against source and tests.
- [x] 3.5 Review every remaining Node capability discovered in the inventory; verify no package is omitted and record its contract, behavior/security, and test/docs disposition even when it produces no findings.

## 4. AppKit Adapter Audit

- [x] 4.1 Review the AppKit base adapter, model gateway, and Mastra integration against installed public hooks/types; verify plugin setup/shutdown, request-scoped identity/tools, published client configuration, routes, streaming, and diagnostic coverage without starting the demo.
- [x] 4.2 Review generator, Lakebox, memory, and web-search adapters; verify workflow/storage/transport ownership, trust boundaries, optional dependencies, sidecar lifecycle, and native fallback contracts through source and existing fixtures.
- [x] 4.3 Audit capability-to-plugin seams, including the current tunnel adapter; verify findings distinguish framework startup independence from dependency-level independence and preserve standalone, Portr, and Azure FRP behavior as separate acceptance surfaces.

## 5. CLI, UI, And Demo Audit

- [x] 5.1 Review CLI args, service management, and every consolidated CLI command; verify parser/schema/default/env ownership, lifecycle orchestration, secret handling, help/docs generation, and standalone dependency behavior with existing test and task definitions.
- [x] 5.2 Review every UI package for shared contract/config/route consumption and native component reuse; verify state/error/cancellation paths, accessibility test coverage, browser-safe imports, and dependency/bundle boundaries without a live browser requirement.
- [x] 5.3 Review demo client/server entrypoints, pages, examples, and branding consumption; verify they use published owners and current generated configuration, preserve pre-existing generator/brand work, and review/test it for inclusion unless completely unfinished.

## 6. Python And Generated Interop Audit

- [x] 6.1 Review Graphiti composition and its imported/vendor boundaries; verify Pydantic/type ownership, REST/MCP contracts, principal/storage isolation, async initialization/concurrency, error handling, and existing Python test coverage.
- [x] 6.2 Review node-runtime, PythonMonkey integration, generated Node bindings, and build-time shims; verify source provenance, callable/thread boundaries, install/platform fallback behavior, and TypeScript/Python parity through current generator and consumer tests.

## 7. Build, Packaging, And Delivery Audit

- [x] 7.1 Review `.projenrc.ts`, `projenrc/`, reusable Projen components/tasks, and root scripts; verify native Projen APIs own supported behavior and every generated configuration/task has one source owner and relevant test coverage.
- [x] 7.2 Review manifests, workspace/catalog locks, exports/barrels, optional peers, packaged assets, and Python distributions; verify packaging/consumer fixtures cover Node/Bun/browser/Python boundaries and implement authorized dependency-boundary corrections through their Projen owner.
- [x] 7.3 Review `.github/`, release/deploy commands, local install/build scripts, and registry/native build allowances; verify version/artifact integrity, secret boundaries, failure reporting, and portable fallback tests before the authorized publication and deployment.
- [x] 7.4 Inspect the exact generated validation graph and source/test tsconfigs; record which existing lanes cover each unit and verify tests excluded from production builds have a separate typecheck path.

## 8. Documentation And Guidance Audit

- [x] 8.1 Review root/package READMEs, examples, API/CLI references, and documentation generators against current exports/parsers; run existing documentation checks where safe and record stale claims, option drift, or missing operational constraints with their owners.
- [x] 8.2 Review current, backlogged, archived, research, and OpenSpec documents plus tracked agent/editor guidance; verify lifecycle/link consistency and record conflicting owners or stale instructions without moving unrelated plans.
- [x] 8.3 Review the updated reuse/cleanup/TypeScript skills and generated dbx-tools guidance against realistic contract cases; verify existing-owner import, transformed schema input/output, callback/module derivation, and ordinary in-process options lead to the correct reuse decisions without blanket interface/typeof bans.

## 9. Cross-Layer Evidence And Regression Handoff

- [x] 9.1 Review shared/runtime/AppKit/client/CLI and generator/consumer seams end to end; verify each seam has producer-to-consumer evidence for contracts, defaults, authentication, failures, cancellation, and existing integration-test coverage rather than package-local scans alone.
- [x] 9.2 Consolidate duplicate findings and challenge each proposed consolidation against distinct wire semantics, runtime boundaries, optional peers, and current upstream APIs; verify every retain/defer decision has evidence and a concrete reason or review trigger.
- [x] 9.3 Map recurring findings to existing lint/compiler/policy/generator/docs test owners; specify a failing fixture, passing fixture, limitations, and integration cost for each proposed regression guard and verify no parallel analyzer is assumed necessary.
- [x] 9.4 Produce `remediation.md` with severity-ordered, dependency-aware, bounded follow-up changes, affected consumers, observable tests/docs checks, and spec implications; verify it creates no duplicate work and separates source reductions from test/generated/documentation changes.

## 10. Completion And Preservation Checks

- [x] 10.1 Run the non-duplicated validation lanes selected in group 7 for the final audited snapshot; verify `evidence.md` distinguishes passed, pre-existing failed, blocked, and skipped results without modifying unrelated files.
- [ ] 10.2 Reconcile inventory and fingerprints again; verify zero unmapped files, report reviewed/total and blocked dimensions, re-review concurrent changes, and compare all pre-existing dirty/untracked content with the baseline.
- [x] 10.3 Validate this OpenSpec change with `backlog/docs validate audit-repository-ownership-and-quality --strict`; deliver the coverage, findings, evidence, and remediation summary and distinguish shipped fixes and verified live checks from open review and unimplemented remediation.

## 11. Authorized Fixes And Delivery

- [x] 11.1 Implement confirmed owner-first fixes and their regression tests; preserve unrelated dirty work and document retained or deferred findings with evidence.
- [x] 11.2 Validate affected source and tests, regenerate owned artifacts, and run release-grade validation against the validated release snapshot.
- [x] 11.3 Run the repository release transaction with demo deployment and an explicit Databricks profile; verify publication, the complete GitHub workflow, and the deployed application state/version.

## Workflow Follow-up

- Unit-level review is complete with the risk-focused depth and platform limits
  in `reviews.md`. Task 10.2 remains unchecked only because original untracked
  byte fingerprints were lost before preservation; all recoverable tracked
  content is reconciled in `preservation.md`.
- Record the implementation and verification disposition of each finding.
- The user explicitly authorized archival on December 6, 2026 after the 39/40
  status and original-fingerprint limitation were reported. Task 10.2 remains
  unchecked; archival does not assert that missing evidence was recovered.
  Unresolved follow-up owners and live/platform limits remain in the handoff.
