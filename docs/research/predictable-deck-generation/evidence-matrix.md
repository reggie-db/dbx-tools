# Evidence matrix

Sources sharing the same publisher/checkouts are not independent corroboration. Local artifacts and the event stream can test whether an API gap actually affected this run, but do not establish runtime performance elsewhere.

| Claim | Supporting evidence | Counter-evidence / limits | Independent groups | Status | Confidence |
| --- | --- | --- | --- | --- | --- |
| Wrong target was a material source of false starts and unsafe recovery | [Trace](sources/trace.md), [native session owner](sources/slides-generator-owner.md) | Exact deployed source identity unverified | supplied-run + local-owner-source | supported | High |
| Complete native instructions are not reaching this path as intended | [Installed forwarding/truncation](sources/mastra-installed.md), [missing-skill calls](sources/trace.md) | Forwarding already enabled; failed-run provider prompt missing | mastra + supplied-run + host | mixed | High for truncation risk, medium for failed-run prompt effect |
| A new free-running brand agent is unnecessary for lookup/generation control | [Existing workflow and summary contracts](sources/slides-generator-owner.md), [workflow guidance](sources/mastra-multi-agent.md) | New brand interpretation remains open-ended | local-owner-source + mastra | supported recommendation | High |
| Generated package was not traceably applied | [Trace](sources/trace.md), [ZIP](sources/deck-bundle.md) | Colors/artwork can still be manually branded; both sources are same run | supplied-run | single-source family | High for provenance gap |
| Brand-to-native application need not be invented from scratch | [Existing local projection](sources/northstar-reference.md), [canonical owners](sources/slides-generator-owner.md) | Scratch bridge not production; compatibility/version drift | northstar-reference + local-owner-source | supported | High |
| More parallelism might help, but is not proven missing | [Native scheduler](sources/mastra-installed.md), [stream reference](sources/mastra-stream.md) | [Trace already batches](sources/trace.md); no span timing | mastra + supplied-run | mixed | High for API behavior, unknown speedup |
| Final copied deck was not fully verified in the supplied stream | [Wrong-deck validation](sources/trace.md), [native verify procedure](sources/slides-generator-owner.md) | Later user-side validation outside stream unknown | supplied-run + local-owner-source | supported | High |
| Packaged skills and editable recipes have reusable owners | [Lakebox pattern](sources/packaged-skills.md), [Northstar pack](sources/northstar-reference.md) | Packed consumer and deployed template not tested | local-owner-source + northstar-reference | supported | High |
| Existing native slides/UI boundary is context, not redesign scope | [User clarification and route source](sources/mcp-network-boundary.md) | Only demonstrated iframe need justifies narrow authenticated exception | user requirement + host source | unchanged implementation context | High |
