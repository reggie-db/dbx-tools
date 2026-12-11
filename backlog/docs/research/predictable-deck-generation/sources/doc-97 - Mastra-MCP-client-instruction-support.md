---
id: doc-97
title: Mastra MCP client instruction support
type: other
created_date: '2026-12-11T22:44:14Z'
updated_date: '2026-12-11T22:47:58Z'
---
---
source_id: mastra-mcp-client
title: Mastra MCPClient reference and installed implementation
author_or_publisher: Mastra
source_type: documentation
evidence_level: primary
independence_group: mastra
url_or_path: https://mastra.ai/reference/tools/mcp-client
published_or_updated: undated
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Mastra MCP client instruction support

## Key evidence
Official reference documents opt-in `forwardInstructions`, default 512-character `instructionsMaxLength`, inspection through `getServerInstructions()`, and explicit prompt/resource APIs. Installed `@mastra/mcp@2.11.0` captures instructions in definitions and installed `@mastra/core@1.86.0` appends deduplicated trusted-server guidance to the model. Current slides provider enables forwarding but leaves the 512-character default; the 729-character owner instructions are truncated before all verify guidance. This was verified in installed declarations/source, not by replaying the actual provider prompt.

## Claim effects
Partially refutes H1: native guidance exists. Supports a delivery-length and on-demand-procedure gap rather than a need for a replacement adapter.

## Limitations
Docs may describe newer versions; installed source is authoritative for current implementation. Actual model prompt was not captured. Forwarding external untrusted server instructions as system guidance is unsafe and must be opt-in/trusted.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
