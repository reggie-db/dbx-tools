---
id: doc-381
title: Historical routing experiment - ai-decide-chat - results - validation.txt
type: other
created_date: '2026-12-11T22:58:15Z'
updated_date: '2026-12-11T22:58:15Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/results/validation.txt`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `d3b10009789f8249165e5b70fa506a1edec76f4ec30e969f3068b9f66737bd1b`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````text
$ tsc --noEmit
bun test v1.4.4 (38afee6c8)

plugin/server/events.test.ts:
(pass) event log retains complete content but redacts credential fields and registered tokens [1.60ms]

plugin/server/chat.test.ts:
(pass) catalog-based routing policy > conservative context/input/output guards include reserves, and unknown windows fail closed [0.05ms]
(pass) catalog-based routing policy > UTF-8 ceiling protects non-ASCII histories and always exceeds display estimate [0.07ms]
(pass) catalog-based routing policy > exact context edge fits; one extra token excludes the model [0.02ms]
(pass) catalog-based routing policy > unknown prices stay unknown; read and write tokens are not double-counted [0.06ms]
(pass) catalog-based routing policy > short and long prices are different scenarios, not an invented threshold [0.01ms]
(pass) catalog-based routing policy > bounded router excerpt retains relevant recent context and reports omissions [0.24ms]
(pass) catalog-based routing policy > shortlist keeps current and cheapest across tiers, bounded to eight [0.19ms]
(pass) catalog-based routing policy > shortlist includes a runner-up domain model instead of only cheap and strongest [0.11ms]
(pass) catalog-based routing policy > rejects requests ending in assistant without artificial message length caps [0.26ms]
(pass) direct HTTP boundaries > keeps genuine confidence separate from probability; absent rationale stays null [0.75ms]
(pass) direct HTTP boundaries > preserves actual rationale, rejects malformed confidence [0.31ms]
(pass) direct HTTP boundaries > fetches fresh auth on every POST and refuses redirects [0.39ms]
(pass) direct HTTP boundaries > honors cancellation before acquiring credentials or sending [0.07ms]
(pass) direct HTTP boundaries > handles HTTP, error envelope, and non-JSON responses without retry [0.16ms]
(pass) direct HTTP boundaries > Responses usage/cached reads are priced and incomplete answers remain flagged [0.57ms]
(pass) direct HTTP boundaries > unknown token usage stays null, not fabricated zero [0.02ms]
(pass) direct HTTP boundaries > Claude uses standard direct invocations; GPT uses Responses [0.41ms]
(pass) routed turn and reconnect protection > decision uses native expandable details with timings, raw data and completed-turn stats [8.08ms]
(pass) routed turn and reconnect protection > emits decision before answer and sends full conversation to direct inference [0.68ms]
(pass) routed turn and reconnect protection > out-of-shortlist or malformed decisions cannot trigger inference [0.34ms]
(pass) routed turn and reconnect protection > stale workspace and all-inaccessible models fail before routing [0.10ms]
(pass) routed turn and reconnect protection > aborting on the decision event prevents inference [0.22ms]
(pass) routed turn and reconnect protection > replays completed receipts without rebilling; mismatched IDs fail [0.26ms]
(pass) routed turn and reconnect protection > active duplicate is rejected deterministically without starting work twice [0.07ms]
(pass) routed turn and reconnect protection > canceled receipts never automatically run again [0.05ms]
(pass) routed turn and reconnect protection > scope requires the exact test workspace ID and directory [0.24ms]
(pass) routed turn and reconnect protection > native plugin registers no chat UI and leaves unrelated providers untouched [0.33ms]

 28 pass
 0 fail
 105 expect() calls
Ran 28 tests across 2 files. [69.00ms]
````

