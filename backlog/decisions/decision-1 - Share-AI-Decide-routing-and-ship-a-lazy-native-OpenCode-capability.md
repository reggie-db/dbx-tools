---
superseded_by: decision-2
updated_date: '2026-12-12T10:26:45Z'
id: decision-1
title: Share AI Decide routing and ship a lazy native OpenCode capability
date: '2026-12-11T22:58:20Z'
status: superseded
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
The Lakebrain scratch integration already established direct Databricks AI Decide v2 plus native OpenCode Unified Responses. The user wants independent dbx code with lazy installation and shared gateway routing. On December 11, 2026 the user explicitly removed the preserve-existing-gateway rollout and comparison work: "just rip and replace".
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Put framework-independent catalog-backed AI Decide in the existing model owner and directly replace the gateway AI Decide implementation. Put managed native OpenCode launch/configuration and the reusable OpenCode plugin in @dbx-tools/code, exposed by a lazy dbx code command. Lakebrain owns only Paseo consumer configuration/branding. Keep all inference direct Unified Responses with native tools/history/compaction; no gateway dependency for code. Use one router, no legacy-mode branch, duplicate old-plus-new decisions or comparison gate.

Use the five user-named OpenCode selectors Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast) and Grunt (Economy), with one metadata owner and the exact user descriptions in the linked selector specification. Treat modes as validated model/effort/route objectives, not agent permissions or hardcoded model classes.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Update all affected in-repository consumers/contracts/tests/generated output together. Reuse current auth/auth-fetch, model metadata/pricing and shared fallback/lifecycle owners. Preserve native permissions/MCP access and explicit model bypass. Keep warming off initially. Historical evidence is imported; unverified features remain explicit. This records the implementation direction, not completion or release authorization.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
Rejected: making the code launcher depend on Lakebrain; putting OpenCode runtime machinery in the model core; retaining parallel legacy and richer routers or an opt-in rollout solely for old behavior; requiring new harness/quality/spend comparisons before implementation; adding an inference proxy or custom Paseo agent transport.
<!-- SECTION:ALTERNATIVES:END -->

