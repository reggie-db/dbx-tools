---
id: doc-108
title: Internal MCP versus application routes
type: other
created_date: '2026-12-11T22:44:22Z'
updated_date: '2026-12-11T22:48:01Z'
---
---
source_id: mcp-network-boundary
title: Slides internal transport and distinct AppKit/Mastra routes
author_or_publisher: dbx-tools checkout and current user instruction
source_type: observation
evidence_level: primary
independence_group: dbx-tools-checkout
url_or_path: packages/js/node/appkit-slides/src/plugin.ts and packages/js/node/appkit-mastra/src/mcp.ts
published_or_updated: 2026-12-09
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Internal MCP versus application routes

## Score rationale
Direct current route declarations plus explicit user clarification determine desired exposure. Route source does not establish internet reachability or deployment configuration.

## Key evidence
- `SlidesPlugin.mastraMcpServer` returns a native service URL for backend MCP use; no browser is needed for this connection.
- Shared slides routes declare `mcp:/mcp` under `/api/slides`; plugin `registerRoutes` forwards GET/POST/DELETE there and mounts a broad `/host` iframe proxy (`plugin.ts:178-203`; `shared/slides/src/browser.ts:14-34,76-110`). The latter must not become an alternate path to the MCP listener.
- `packages/js/node/appkit-mastra/src/mcp.ts` defines a separate mount-relative `/mcp` for Mastra's own optional server. It is not the native slides listener.
- User explicitly clarified localhost-only native MCP access for Mastra. Desired change removes/blocks slides forwarding and keeps the separate Mastra server's policy unchanged. Editor/viewer/deck-list browser HTTP routes remain allowed; this is not a request to remove the application UI.

- Follow-up clarification allows only a demonstrated native iframe dependency as an exception. Current `apps/server/src/editor.tsx:219,260` uses document/action HTTP endpoints; no MCP client dependency was found in editor or standalone viewer sources. `packages/chrome/src/dialogs/AgentAccess.tsx` displays an MCP address, which does not demonstrate a runtime transport need. Any version-specific exception must be minimal, authenticated and actor/deck-scoped; the native listener remains loopback-only.

- Final user direction: do not overengineer an artificial route split. The entire native iframe and its UI dependencies must traverse the AppKit proxy because only one Databricks App port is public; backend-only work remains localhost. Existing managed source already mounts a host proxy. Preserve genuinely shared native UI/backend routes with native authorization, and verify configured-service mode and dependent assets/actions/streams do not leak a second port.

## Claim effects
Supersedes the proposal's initial raw-proxy clarification with a loopback-only transport requirement.

## Limitations
No deployed routing/security probe was performed. Generic third-party MCP integrations and the separate configured Mastra server remain outside this network-policy change.

## Follow-up
Test loopback binding, reject non-loopback native slides settings, and verify direct and iframe-proxy paths do not forward MCP, including all transport methods and normalized path variants.
