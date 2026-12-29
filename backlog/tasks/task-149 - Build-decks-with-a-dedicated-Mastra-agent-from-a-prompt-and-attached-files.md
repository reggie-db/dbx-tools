---
id: TASK-149
title: Build decks with a dedicated Mastra agent from a prompt and attached files
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T13:44:52Z'
updated_date: '2026-12-29T16:41:15Z'
labels: []
dependencies: []
priority: high
type: feature
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Chat builds decks through many single tool calls, hits rate limits and stops with placeholder slides. Replace that with one agent that takes a prompt and optional files, works in Code Mode over the slides MCP and brand tools, and checks its own result. No new slide templates. The user reviews CLI output before any deployment.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A local CLI takes a prompt and attached files and produces rendered slides for review
- [x] #2 The builder calls slides tools from Code Mode, not one at a time
- [x] #3 A finished deck validates, has no placeholder text and stays within the slide limit
- [x] #4 Attached images can be placed on slides without their bytes passing through the model
- [ ] #5 The builder is usable as an agent, as a tool of another agent and over MCP
- [ ] #6 The user approves the CLI output before the demo is deployed
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Builder module and local CLI. 2. Run samples with and without attachments, review slides, tune. 3. appkit-mastra support: approval policy that Code Mode can use, attachments, subagents. 4. Agent, tool and MCP entry points. 5. User review, then deploy.

6. Pass runtime model fallbacks to Mastra (agent option modelFallbacks), since defaultModelFallbacks only picks an available model before a run.
7. Add a capped visual review by a stronger model to the completion check; GPT-6 Luna keeps building.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Compared models with the same Sheetz prompt through packages/demo/server/build-deck.ts, nothing deployed. Opus 5.5: 7 good slides, 191 s, 1.45M input tokens. Sonnet 5.5: 7 plain slides, 339 s, 2.52M. Sonnet 5: stopped at 5 slides with 2 blank. GPT-6 Luna: 6 finished slides, 151 s, 1.45M input tokens with 1.31M read from cache, and 0 of 662 calls rate limited in 30 days. Luna is the default.
Mastra native agents, subagents and MCP featured agents provide the three entry points. deck.validate does not catch blank slides; the copy/empty-placeholder lint rule does.

Final code reviewed locally on GPT-6 Luna with dbx-slides 0.1.7. Sheetz prompt: 6 slides, 153 s, 22 steps, completion check passed, no disclaimer wording. Attached brief and photo through a delegating agent: 5 slides, 278 s. No blocking lint finding or empty placeholder in either. The image reaches slides through a caller-scoped file reference.
Entry points: direct agent and native delegation were run for real; the MCP agent tool is covered by a transport test with a stand-in model. Not deployed: waiting for the user to approve the slides.

Added runtime model fallbacks (agent model lists become Mastra native fallbacks) and a capped visual review by Opus 5.5. Fallback is tested with simulated 429 responses only.
The builder now picks designs from the dbx-slides templates and catalog. A 12-slide outline that named no templates produced 12 different catalog designs, 913 s, 12.4M input tokens with 12.1M cached. That run hit the 60-step limit before confirming its last fixes; the limit is now 80. Rendered images accumulate in context and are the main token cost.
<!-- SECTION:NOTES:END -->
