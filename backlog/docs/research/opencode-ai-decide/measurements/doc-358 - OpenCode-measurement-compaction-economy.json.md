---
id: doc-358
title: OpenCode measurement - compaction-economy.json
type: other
created_date: '2026-12-11T22:57:49Z'
updated_date: '2026-12-11T22:57:50Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/compaction-economy.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `8a4bf65798f1fa489f670bd292017aab910b12bcadec9df69591cb35dd8880c8`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:42:51.425Z",
  "rows": 900,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "compactionStrategy": "economy",
  "compactionModel": "databricks-gpt-5-4-nano",
  "results": [
    {
      "phase": "auto-compaction-initial",
      "sessionID": "ses_d9927efa6ffegm7kJI6bIkQIMA",
      "totalWallMs": 1278.3449170000004,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 594,
        "output": 5,
        "reasoning": 0,
        "cache": {
          "read": 36352,
          "write": 0
        }
      },
      "text": "READY",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "auto-compaction-threshold",
      "sessionID": "ses_d9927efa6ffegm7kJI6bIkQIMA",
      "totalWallMs": 3300.8504159999998,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 664,
        "output": 5,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "text": "READY",
      "compactionCount": 1,
      "completedTools": 0
    },
    {
      "phase": "auto-compaction-recall",
      "sessionID": "ses_d9927efa6ffegm7kJI6bIkQIMA",
      "totalWallMs": 1075.680875,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 697,
        "output": 33,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "text": "I can’t recall any “four literal field values” from the memory-only exercise because they aren’t present in this chat history I can access.",
      "compactionCount": 1,
      "completedTools": 0
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

