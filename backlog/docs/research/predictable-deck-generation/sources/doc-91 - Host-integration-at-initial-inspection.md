---
id: doc-91
title: Host integration at initial inspection
type: other
created_date: '2026-12-11T22:44:10Z'
updated_date: '2026-12-11T22:47:57Z'
---
---
source_id: host-checkout
title: Current dbx-tools host integration checkout
author_or_publisher: dbx-tools repository
source_type: observation
evidence_level: primary
independence_group: dbx-tools-checkout
url_or_path: /Users/reggie.pierce/Projects/github-reggie-db/dbx-tools
published_or_updated: 2026-12-09
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Host integration at initial inspection

## Score rationale
Direct checkout of `a9216a7a4ee6e728a0d66197c80fa07b06b44235` with concurrent uncommitted changes in `appkit-mastra` and `AGENTS.md`; precise source may change before implementation. This note describes observed source, not a released package.

## Key evidence
- `packages/demo/server/server.ts:270-289` includes general slides guidance and brand `list_brands`/`get_brand` reuse text; `:289-310` composes request-context instructions. Broad statements did not prevent the observed default-deck confusion.
- `packages/js/node/appkit-slides/src/plugin.ts:90-111` returns native service MCP settings with `forwardInstructions: true`, trusted user header and native approval policy; service URL uses optional `defaultDeckId` through `packages/js/shared/slides/src/browser.ts:89-93`. It does not derive a per-conversation deck ID from the selected deck returned by `deck_create`.
- `packages/js/node/appkit-mastra/src/mcp-client.ts:25-92` (dirty concurrent state) discovers providers without network startup, caches tool definitions per app and trusted user, hydrates tools through Mastra. `packages/js/node/appkit-mastra/src/agents.ts:1029-1188` combines native MCP with tools, uses deferred `ToolSearchProcessor` with `autoLoad:false` in code mode, and performs pre-execution readiness checks. Do not modify these concurrent edits as part of this planning task.
- Installed versions on this checkout: `@mastra/core` 1.86.0, `@mastra/mcp` 2.11.0, `ai` 7.0.183. Documentation for later releases does not prove these versions expose the same public APIs.
- Existing `backlog/docs/specs/presentation-integration/doc-269 - Specification-presentation-integration.md` describes a thinner external raw MCP and no process management, but this current plugin also has a managed mode. The proposal must identify current source and any spec conflict rather than silently treating that older text as present behavior.

## Claim effects
Partially refutes a simplistic H1 diagnosis: base instructions and `forwardInstructions` already exist. Supports H4's native integration boundary, subject to installed API verification.

## Limitations and incentives
This worktree is shared with other agents; no build or runtime replay performed. Native slides process/release may differ from sibling source checkout.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
