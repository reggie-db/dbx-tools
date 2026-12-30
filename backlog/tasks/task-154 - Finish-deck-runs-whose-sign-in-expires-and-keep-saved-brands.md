---
id: TASK-154
title: Finish deck runs whose sign-in expires, and keep saved brands
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-30T06:54:22Z'
updated_date: '2026-12-30T07:14:08Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 21000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A 9-slide Tesla deck run on the deployed demo saved a valid deck, then ended with 'The response could not be completed.' Databricks rejected a model call with 403 and body 'Invalid Token' because the user's token had expired. Chat did not pause, all three fallback models failed with the same token, and the user never got the deck link. The same run regenerated the brand it had saved minutes earlier while looking for a white logo, which replaced the saved colors and fonts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A model call rejected with 403 and an invalid-token body or header pauses with Continue instead of trying fallback models
- [x] #2 A delegated agent with fallback models pauses the main chat, and continuing it finishes the delegated run with the new credential
- [x] #3 A 403 that is a real permission failure still fails
- [x] #4 When a delegated deck run fails after saving a deck, the calling agent receives the deck link
- [x] #5 The Deck Builder reuses a saved brand and cannot replace it
- [ ] #6 The fix is released and deployed to the demo
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reproduce with a delegated agent, fallback models and the recorded 403. 2. Recognize the rejection in the shared caller check. 3. Report the saved deck when delegation fails. 4. Guard brand generation in the Deck Builder. 5. Validate, release, deploy and check the demo.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
A 403 with an invalid_token header or an Invalid Token body now counts as a rejected credential; a permission 403 still fails (caller.test.ts). A delegated agent with fallback models pauses the main chat and finishes after Continue, for plain and durable runs; the resumed run previously kept the model built with the first credential (credential-pause.test.ts). savedWork gives the calling agent the deck link when a delegated run fails (delegated-activity.test.ts, deck-completion.test.ts); the lookup also found the right deck in two recorded Deck Builder transcripts. The Deck Builder has create_brand instead of generate_brand; create_brand returns a saved brand unchanged (brand-tools.test.ts). bun run test passed. Not explained: why the check for a token about to expire did not pause the live run first.
<!-- SECTION:NOTES:END -->
