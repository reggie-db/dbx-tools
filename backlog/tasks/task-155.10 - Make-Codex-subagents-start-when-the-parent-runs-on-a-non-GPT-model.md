---
id: TASK-155.10
title: Make Codex subagents start when the parent runs on a non-GPT model
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T09:52:11Z'
updated_date: '2026-12-31T10:11:10Z'
labels: []
dependencies: []
parent_task_id: TASK-155
priority: high
type: bug
ordinal: 33000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Codex 0.175 subagents spawned on December 31, 2026 from AI Decide sessions failed after about 12 seconds with "stream closed before response.completed" (threads 01a2cb7c-1803, 01a2cb7c-3a3c, 01a2cb7c-5e46, 01a2cb55-96b3). Replaying a failed thread showed two causes. A Claude parent writes the task as readable text in the encrypted_content field, so the gateway restricts the request to GPT routes, which answer invalid_encrypted_content. A child that inherits history also carries spawn_agent calls without outputs, which GPT Responses rejects with an SSE error event that Codex retries.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A subagent task with readable text in encrypted_content reaches any model as plain text and does not restrict routing
- [x] #2 A subagent task with real ciphertext is still sent unchanged and only to models probed to read it
- [x] #3 A Responses history with an unanswered tool call before later items is accepted by GPT direct routes
- [x] #4 A replay of a failed December 31 subagent request completes through the fixed gateway
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add failing model-protocol and gateway tests. 2. Normalize readable agent message content and unanswered calls once in gateway-decode, before feature detection. 3. Replay the failed request on an isolated gateway port. 4. Run repository validation, then release.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 31, 2026. repairResponsesHistory in model-protocol gateway-decode.ts runs once in ModelGateway.inference before feature detection. Tests failed first, then passed. Before the fix, port 4000 (0.11.121) answered the replayed 01a2cb7c-1803 request with an SSE error "No tool output found for function call"; with the call answered it answered 400 invalid_encrypted_content. With the fix on an isolated port 4099, requests rebuilt from the recorded input of 01a2cb7c-1803, 01a2cb7c-3a3c and 01a2cb55-96b3 streamed to a terminal event on AI Decide Auto and GPT-6.3 Astra. Two Astra replies ended response.incomplete at the 400-token cap set by the replay. A known-answer task in readable encrypted_content returned 187863 on Auto and Claude Sonnet 5.6. Real ciphertext from 01a2cb2d-b89f completed on Auto and still answered 400 on Claude Sonnet 5.6. The replays did not include tools or instructions. bun run build passed. Remaining: a live Codex subagent run after the port 4000 service is updated.

December 31, 2026, live check. Codex exec with multi_agent_v2 and a Claude Sonnet 5.6 parent (fork_turns all) ran against the 0.11.123 source gateway on port 4099. Children on GPT-6.3 Astra (twice) and AI Decide Auto (twice) each returned 187863, and each recorded a readable task in encrypted_content. The first attempt with an AI Decide Auto child, in a new CODEX_HOME, was rejected by Codex before any child started: Unknown model databricks/ai-decide-auto, with only built-in models listed. It passed when an Astra run came first in the same home, which suggests the gateway model list was not loaded yet; the cause was not confirmed. Remaining: the installed port 4000 service still runs 0.11.121 and needs an update and restart.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Codex subagents failed when a Claude or Gemini parent spawned them: the task was readable text in encrypted_content, and the inherited spawn_agent call had no output. The gateway now sends readable tasks as input_text and answers unanswered calls that later items follow. Real ciphertext keeps its restricted routing. Replays of three failed requests complete, and live Codex subagents on AI Decide Auto and GPT-6.3 Astra return the expected answer through a source gateway. Released in 0.11.123. The installed port 4000 service has not been updated.
<!-- SECTION:FINAL_SUMMARY:END -->
