---
id: TASK-160
title: Route each subagent on its own task with AI Decide
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-31T19:24:05Z'
updated_date: '2027-01-02T08:10:29Z'
labels:
  - backend
dependencies: []
references:
  - TASK-155.4
  - TASK-155.10
  - TASK-158
  - packages/js/node/appkit-model-gateway/src/ai-decide.ts
  - packages/js/node/appkit-model-gateway/src/route-affinity.ts
  - packages/js/node/model/src/ai-decide.ts
documentation:
  - packages/js/node/appkit-model-gateway/README.md
priority: high
type: enhancement
ordinal: 35000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
AI Decide saves its chosen model per session, and Codex subagents send the lead thread's session id, so subagents reuse the lead's model and effort whatever their own task needs. In local gateway events for the 7 days to December 31, 2026, 7 of 774 identified Codex subagent selections were new decisions; the rest reused the saved choice. In one observed chat, four subagents all inherited databricks-gpt-6-3-astra at high effort from the lead.

The gateway already reads the subagent id (`thread-id` for Codex, `x-claude-code-agent-id` for Claude Code) into `RoutingSession.agent`. Smart Router pins by it and events publish its hash, but AI Decide neither keys its saved choice by it nor learns that the request comes from a subagent. Because the saved choice is shared, a new decision made for a subagent also replaces the lead's.

The expected benefit is cheaper or faster models for simple subagents and stronger ones for hard tasks. The costs are one more routing call per subagent and possible loss of prompt-cache reuse, since a subagent that inherits the lead's history may move to another model. Neither has been measured. When a GPT lead encrypts the subagent task, the gateway cannot read it, so AI Decide has only the readable context. Codex approval reviews (`guardian_review` threads) use the same session and thread ids and need a deliberate choice too.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A new subagent gets its own AI Decide decision, and its later requests reuse that decision under the configured affinity mode
- [x] #2 A decision, switch or replan for a subagent does not change the model saved for the lead or for another subagent
- [x] #3 A lead request whose thread id equals its session id, and a client that sends no subagent id, route as they do today
- [x] #4 AI Decide is told when a request comes from a subagent, and the decision record shows that it was
- [x] #5 A subagent task encrypted by a GPT lead still routes only to models probed to read it, and the decision does not claim to have assessed the unreadable task
- [x] #6 Model upgrades have defined and tested scope for the lead and its subagents
- [x] #7 Codex approval review threads have documented and tested routing behavior
- [ ] #8 Routing calls, prompt-cache reuse and estimated cost are compared with session-wide reuse on real subagent runs before the new behavior becomes the default
- [x] #9 The gateway README describes how affinity, upgrades and decision records apply to subagents
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Key AI Decide affinity, decisions and upgrades by session plus subagent, keeping the lead key unchanged.
2. Tell AI Decide and the decision record when a request comes from a subagent, and mark unreadable encrypted tasks.
3. Define upgrade scope and guardian_review behavior with tests.
4. Move Mastra fallback, step selection, cooldown and image model selection into model-runtime so every caller shares one policy.
5. Update READMEs, compare routing cost on real subagent runs, then decide the default.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation, December 31, 2026: bun run test exited 0 in every lane. Criteria 1 and 2 are met only with aiDecideSubagentScope set to agent; the default is still session, which shares the lead's records. Tests cover separate decisions, upgrades, encrypted tasks and guardian reviews. Correction on guardian reviews: Codex 0.175.0 sends the lead's session-id, its own thread-id and x-openai-subagent: guardian, so reviews route separately under agent scope and share the lead's routing under session scope. Local demo check with the default session scope: a support agent delegated to the brand generator, the delegated run reused the lead's decision (source affinity) and its record had subagent: true. Remaining gate: criterion 8. No real-run comparison of routing calls, prompt-cache reuse and cost has been made, so the default was not changed.

January 2, 2027: aiDecideSubagentScope now defaults to agent, at the user's direction. The model-gateway, model-runtime and appkit-mastra defaults all come from ModelGatewayOptionsSchema. Criterion 8 stays open: routing calls, prompt-cache reuse and cost have not been compared on real subagent runs, so the default changed before that comparison. The installed local gateway (0.11.126) was reinstalled with --ai-decide-subagent-scope agent.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-31T19:55:26Z

---

Evidence from one Codex chat on databricks/ai-decide-auto, December 31, 2026, 14:42:57 to 14:52:44 EST (local gateway events, session hash prefix 5c9803ab). The lead and its subagents shared one saved model. 61 of 525 upstream attempts returned HTTP 429, across eight GPT models; the activations inspected set 60-second cooldowns from the upstream header. Of 120 selections that changed an agent's model or effort, 91 were affinity reuse of a change made elsewhere in the session, 25 were new decisions and 4 were replans. Selections with 195 candidates (including the lead's) could pick Claude; selections with 16 candidates (the named subagents) picked only GPT models. Three times, a 16-candidate request made a new decision right after the saved model became databricks-claude-sonnet-5-6. The likely cause of the small pool is the encrypted-agent-message filter, which was not confirmed for these requests. Saving the model per subagent should stop those flips and stop one agent's failover from moving the others. It does not remove the rate limits.

---
<!-- COMMENTS:END -->
