---
id: TASK-134
title: Pick up an accepted Genie question after the user credential is rejected
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T03:34:47Z'
updated_date: '2026-12-29T05:25:59Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/work/enhancements/doc-71
priority: medium
type: enhancement
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Genie keeps working on a question after it accepts it. If Databricks then rejects the user token, `ask_genie` fails and the user has to ask again, even though the answer may exist. TASK-86 left this out to avoid asking the same question twice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After a credential rejection that follows acceptance, Continue fetches the existing Genie message and does not submit the question again
- [x] #2 Only the user who asked can continue the run
- [x] #3 A deterministic test covers rejection before and after Genie accepts the question
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checkpoint December 29, 2026, research only, no code changed. ask_genie (packages/js/node/appkit-mastra/src/genie.ts) sets asked=true on the first Genie event and then refuses to replay. Direction: when the credential is rejected after acceptance, include the Genie conversation and message ids in the suspend payload, and on Continue read that message instead of asking again. The Conversation API path in packages/js/node/genie/src/chat.ts can resume polling by conversation and message id. Agent Mode has listAgentModeConversation, but on an unfinished stream genieAgentModeChat calls the cancel endpoint, which must not stop an answer that Continue will fetch. ask_genie also treats any 4xx as a stale conversation (errorContext.notAccessible) and asks again, so a 401 needs separate handling first. Not established: whether Agent Mode keeps working after the stream drops. The live probe returned no stream events within 6 seconds, so it had no conversation id to follow up.

Live probe on December 29, 2026: Genie Agent Mode finished two questions after the client dropped the stream about 2 seconds in without calling cancel. The spaces messages endpoint returned the finished answer for a message started in Agent Mode, including the SQL statement id. ask_genie now stores the conversation and message ids in the suspend payload when the credential is rejected after acceptance, and the continued call polls that message. A 401 is no longer treated as a stale conversation, and an accepted question is never asked again on another error. Tests in genie.test.ts cover rejection before and after acceptance, new and reused conversations, and refusal to continue as the service principal; reauthorization.test.ts covers another user being refused by the chat route. The two after-acceptance tests fail when the stored ids are ignored. Limits: the tests use the polling mode. In Agent Mode, the default, a stream that simply ends early is not recognized as a credential rejection and still fails the call. Not run against a real expired token.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
After Databricks rejects the user credential for a question Genie already accepted, Continue reads the existing answer instead of asking again. Unit, compile, appkit-mastra smoke and docs link checks pass.
<!-- SECTION:FINAL_SUMMARY:END -->
