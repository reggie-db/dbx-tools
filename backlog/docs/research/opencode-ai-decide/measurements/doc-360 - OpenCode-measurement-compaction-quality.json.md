---
id: doc-360
title: OpenCode measurement - compaction-quality.json
type: other
created_date: '2026-12-11T22:57:51Z'
updated_date: '2026-12-11T22:57:52Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/compaction-quality.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `533e6a9c555768f4ea09f4b810000d6be4ad84746685fa7180447dcaf08a9da7`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:46:44.274Z",
  "rows": 900,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "compactionStrategy": "quality",
  "compactionModel": "databricks-claude-opus-5-5",
  "results": [
    {
      "phase": "auto-compaction-initial",
      "sessionID": "ses_d99255c5dffe75x83Mo02fK0c2",
      "totalWallMs": 1288.5544579999996,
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
      "sessionID": "ses_d99255c5dffe75x83Mo02fK0c2",
      "totalWallMs": 67622.300625,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 698,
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
      "sessionID": "ses_d99255c5dffe75x83Mo02fK0c2",
      "totalWallMs": 788.6537499999977,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 731,
        "output": 29,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "text": "objective=repair-routing; path=src/router.ts; approval=production-deploy; sentinel=ROUTE_PINE_731",
      "compactionCount": 1,
      "completedTools": 0
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

