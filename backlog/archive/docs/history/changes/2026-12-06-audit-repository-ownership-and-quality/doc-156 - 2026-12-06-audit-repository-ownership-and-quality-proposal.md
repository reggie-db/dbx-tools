---
id: doc-156
title: 2026-12-06-audit-repository-ownership-and-quality - proposal
type: other
created_date: '2026-12-11T22:44:57Z'
updated_date: '2026-12-11T23:06:29Z'
---
> Imported supporting material for [TASK-11](../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

The tunnel review required a second pass to remove mirrored types, callback and
module shapes, and repeated validation policy after the initial implementation
already passed focused tests. Existing reuse guidance and structural scans did
not make contract ownership a verifiable review step; the repository needs a
complete audit with explicit coverage and evidence rather than another
sample-based cleanup.

## What Changes

- Audit every repository-owned area: shared contracts, Node capabilities, AppKit
  adapters, UI, CLI, demo, Python, Projen, generators, packaging, tests, CI/release
  tooling, documentation, examples, and agent guidance.
- Create an auditable inventory, ownership/dependency map, coverage matrix,
  findings register, validation record, and prioritized remediation handoff inside
  this OpenSpec change. Review cross-package seams as well as individual files.
- Give type/schema/option reuse a dedicated pass covering serialized versus
  in-process contracts, schema composition, input/output inference, SDK/module
  types, duplicate defaults/validators, and test doubles.
- Check correctness, security, authentication boundaries, resource lifecycle,
  cancellation, performance, portability, generated ownership, dependency reach,
  and documentation accuracy. Attribute tool findings and baseline failures
  without assuming a clean scan proves correctness.
- Identify enforceable regressions for the existing test/lint/docs owners and
  specify positive/negative fixtures for follow-up changes. Keep manual review
  for semantic equivalence that cannot be checked reliably by a tool.
- Reconcile findings with active changes and prior audits rather than starting
  duplicate fixes. Preserve all pre-existing dirty work and running services.

## Capabilities

### New Capabilities

- `persistent-port-tunnels`: Framework-neutral tunnels to arbitrary local ports,
  persistent multi-route Portr registration, Vite Host rewriting, and private,
  independently managed Azure FRP sessions.
- `web-search-egress`: Connection-time DNS enforcement and TLS validation for
  web fetching, including redirects and cancellation.
- `scoped-filesystem`: OS-scoped root containment and rollback-preserving
  directory rebuilds.
- `topic-notification-delivery`: Isolation of synchronous and asynchronous
  PostgreSQL subscriber failures.
- `plugin-config-validation`: Agreement between runtime validation and published
  email/web-search configuration schemas.
- `lakebox-client-polling`: Current-client-only state updates and cancellation
  when the selected client or enabled state changes.
- `current-user-services`: Per-user control endpoint isolation, shutdown with
  idle peers, and keeping Graphiti service credentials out of process arguments.

### Modified Capabilities

- `auth-proxy`: Preserve caller cancellation and redirect policy; discard bodies
  and body-specific headers when redirect semantics change POST to GET.

Existing active tunnel authentication and backend-reload changes remain their
own specification owners. This change does not restate their identity, OBO,
protected-route, or backend replacement requirements.

## Impact

The audit scope spans the repository. On December 6, 2026, the user authorized
executing the audit, implementing fixes, and running release with demo deployment.
The separately requested immediate prevention
work updates `AGENTS.md`, the canonical reuse/cleanup/TypeScript skills, and the
generated dbx-tools skill through `docs/scripts/generate-agent-skill.mjs`.

**BREAKING:** AppKit tunnel consumers import the plugin/interceptor from the new
`@dbx-tools/appkit-tunnel` package; `@dbx-tools/tunnel` retains framework-neutral
runtime APIs. All in-repository consumers change together without aliases.

Fixes remain owner-first and evidence-driven. The later user update includes all
dirty work unless completely unfinished, including existing generator and brand
changes after owner review/tests. Preserve the original checkout and release the
reviewed complete changes through the repository's release transaction. Do not restart existing local applications or public tunnels
as a side effect of the audit. Use the explicitly resolved deployment profile.

The audit deliverables distinguish complete file mapping, targeted source review,
automated screening, and unreviewed dimensions. Full deep review is not claimed
by completing an inventory or repairing the confirmed findings. Release and demo
verification remain separate unchecked delivery gates until observed.
