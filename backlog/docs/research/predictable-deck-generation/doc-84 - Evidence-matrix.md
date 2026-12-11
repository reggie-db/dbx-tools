---
id: doc-84
title: Evidence matrix
type: other
created_date: '2026-12-11T22:44:05Z'
updated_date: '2026-12-11T22:47:55Z'
---
# Evidence matrix

Sources sharing the same publisher/checkouts are not independent corroboration. Local artifacts and the event stream can test whether an API gap actually affected this run, but do not establish runtime performance elsewhere.

| Claim | Supporting evidence | Counter-evidence / limits | Independent groups | Status | Confidence |
| --- | --- | --- | --- | --- | --- |
| Wrong target was a material source of false starts and unsafe recovery | [Trace](sources/doc-112%20-%20Observed-chat-event-stream.md), [native session owner](sources/doc-111%20-%20Generator-and-slides-owner-findings.md) | Exact deployed source identity unverified | supplied-run + local-owner-source | supported | High |
| Complete native instructions are not reaching this path as intended | [Installed forwarding/truncation](sources/doc-96%20-%20Installed-Mastra-source-evidence.md), [missing-skill calls](sources/doc-112%20-%20Observed-chat-event-stream.md) | Forwarding already enabled; failed-run provider prompt missing | mastra + supplied-run + host | mixed | High for truncation risk, medium for failed-run prompt effect |
| A new free-running brand agent is unnecessary for lookup/generation control | [Existing workflow and summary contracts](sources/doc-111%20-%20Generator-and-slides-owner-findings.md), [workflow guidance](sources/doc-98%20-%20Mastra-multi-agent-systems-guide.md) | New brand interpretation remains open-ended | local-owner-source + mastra | supported recommendation | High |
| Generated package was not traceably applied | [Trace](sources/doc-112%20-%20Observed-chat-event-stream.md), [ZIP](sources/doc-90%20-%20Exported-deck-inspection.md) | Colors/artwork can still be manually branded; both sources are same run | supplied-run | single-source family | High for provenance gap |
| Brand-to-native application need not be invented from scratch | [Existing local projection](sources/doc-109%20-%20Existing-reusable-reference-design.md), [canonical owners](sources/doc-111%20-%20Generator-and-slides-owner-findings.md) | Scratch bridge not production; compatibility/version drift | northstar-reference + local-owner-source | supported | High |
| More parallelism might help, but is not proven missing | [Native scheduler](sources/doc-96%20-%20Installed-Mastra-source-evidence.md), [stream reference](sources/doc-99%20-%20Mastra-agent-stream-execution-reference.md) | [Trace already batches](sources/doc-112%20-%20Observed-chat-event-stream.md); no span timing | mastra + supplied-run | mixed | High for API behavior, unknown speedup |
| Final copied deck was not fully verified in the supplied stream | [Wrong-deck validation](sources/doc-112%20-%20Observed-chat-event-stream.md), [native verify procedure](sources/doc-111%20-%20Generator-and-slides-owner-findings.md) | Later user-side validation outside stream unknown | supplied-run + local-owner-source | supported | High |
| Packaged skills and editable recipes have reusable owners | [Lakebox pattern](sources/doc-110%20-%20Packaged-skills-already-have-an-owner.md), [Northstar pack](sources/doc-109%20-%20Existing-reusable-reference-design.md) | Packed consumer and deployed template not tested | local-owner-source + northstar-reference | supported | High |
| Existing native slides/UI boundary is context, not redesign scope | [User clarification and route source](sources/doc-108%20-%20Internal-MCP-versus-application-routes.md) | Only demonstrated iframe need justifies narrow authenticated exception | user requirement + host source | unchanged implementation context | High |
