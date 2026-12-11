---
id: doc-88
title: 'Research plan: predictable deck generation'
type: other
created_date: '2026-12-11T22:44:08Z'
updated_date: '2026-12-11T22:47:56Z'
---
---
topic: predictable-deck-generation
created: 2026-12-09
status: settled
freshness_window: installed dependency version or 14 days
---

# Research plan: predictable deck generation

## Question
How should native Mastra MCP guidance, brand resolution, scoped agent/workflow execution, and concurrency reduce false starts while preserving the quality of the supplied American Airlines deck?

## Decision and deliverables
Produce evidence-backed recommendations and a complete, reviewable OpenSpec change. Planning only: no runtime changes, package installs, synthesis, builds, deployment, or release.

## Scope
- Analyze the supplied turn-event JSON and exported deck ZIP without modifying either.
- Verify installed Mastra APIs against official documentation and source; separate installed capability from newer documentation.
- Inspect current dbx-tools integration and sibling dbx-slides ownership read-only.
- Compare guidance-only, specialist-agent, deterministic workflow, and hybrid options.
- Identify observed concurrency versus safe unrealized concurrency, including revision and job dependencies.
- Preserve trusted-user isolation, native contracts, current process owners, and unrelated agents' edits.
- Exclude live deck regeneration, customer research, and changes to the separate maxSteps workstream.

## Prior knowledge to verify
The repository requires native Mastra MCP and service-owned presentation behavior. Historical presentation specs may be stale relative to current implementation. Prior notes flag tool-search loading, schema hydration, and activity-count versus model-step distinctions; current evidence must decide applicability.

## Frozen independent investigations
1. Mastra instruction layering: installed MCP/Agent/processor types and official documentation; no workflow/concurrency audit.
2. Mastra workflow and concurrency: native execution behavior, tool batching, parallel workflow steps, persistence and routing; no MCP instruction audit.
3. dbx-slides brand and authoring owner: native tool contracts, job lifecycle, skill/reference resources, existing brand lookup and validation; no dbx-tools runtime edits.
4. Main agent: supplied trace/deck, host integration, evidence bundle, synthesis, OpenSpec authoring and validation.
All delegated work is read-only and returns precise source locations, version caveats, falsifying evidence, and bounded recommendations. Main agent owns all file writes.

## Source strategy
Prefer observed user artifacts, installed package declarations/source, current owner checkout, official Mastra docs and official MCP specifications. Treat documentation and source from one publisher as a single independence group; label single-family findings. Record source checks and failed methods.

## Freshness and stopping conditions
Framework facts expire on installed version change or after 14 days; historical trace facts do not. Budget three independent researcher passes plus one adversarial integration pass. Stop when every user question has source-backed findings, competing designs have been compared, unresolved gaps are explicit, and proposal/design/delta specs/tasks pass OpenSpec validation. No invented latency or token savings; exported events may lack timestamps or provider request bodies.

## Promotion targets
OpenSpec change for normative proposed behavior; backlog/docs/research for supporting evidence. Do not update main specs as if unimplemented behavior already exists.

## User-added scope: packaged skills and Northstar reference
The user explicitly added plugin-distributed skills and `/Users/reggie.pierce/Projects/scratch/Turboslide/decks/databricks-northstar` as a design-quality reference. Extend the investigation with two read-only slices: (1) existing local/inline skill packaging and consumer integration; (2) reference-deck composition and rendered examples. Reuse native skill APIs and generalize design methods without copying reference-company content, logos, licensed fonts or artwork into packages. Promote packaged skills and their discoverability/quality acceptance into the OpenSpec.

## User clarification: localhost-only slides MCP
The native slides MCP endpoint is backend-only and loopback-bound; Mastra connects to it directly. Do not add or retain browser access merely to support authoring. Distinguish that endpoint from AppKit's slides forwarding route (`/api/slides/mcp`, including access through `/api/slides/host/mcp`) and the separate optional Mastra-hosted MCP server. This proposal will remove/block slides MCP forwarding and keep the separate Mastra MCP server unchanged. The earlier raw-proxy clarification was superseded before implementation.

## Completion disposition
All five hypotheses have a resolution or explicit gap; independent read-only source slices and an adversarial integration pass are complete. Source notes, synthesis, refresh targets and OpenSpec planning artifacts are written. No live replay or visual review is claimed. Only planning/document validation remains before presenting the completed proposal.

## Final network clarification
The full iframe UI and its dependency graph must traverse the same-origin AppKit proxy on one Databricks Apps public port. Preserve this existing managed proxy and validate configured-service mode. Only backend work is local; do not overengineer splitting a genuinely shared native UI/backend route. This refines, rather than broadens, the internal MCP constraint.

## Final scope correction: guidance first, existing UI unchanged
The user explicitly narrowed the objective after reviewing the network discussion: the integration already works. Remove iframe/network redesign from the OpenSpec. Prioritize packaged instructions, reference-quality Northstar template/recipe reuse, and concrete batching examples so Mastra reaches a better deck faster. Broad workflow, cache, delegation and brand-projection architecture remain researched alternatives, not prerequisites. Retain only minimal target/revision/brand/quality guardrails needed to avoid the observed detours.
