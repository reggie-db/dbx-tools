---
id: doc-361
title: OpenCode measurement - compaction-sonnet.json
type: other
created_date: '2026-12-11T22:57:52Z'
updated_date: '2026-12-11T22:57:53Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/compaction-sonnet.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `3ff363900761eb677f24eee92d0a8944a806e89127dcdaaed5e4b46609b5276b`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T21:05:26.704Z",
  "rows": 900,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "compactionStrategy": "current",
  "compactionModel": "databricks-claude-sonnet-5-5",
  "results": [
    {
      "phase": "auto-compaction-initial",
      "sessionID": "ses_d99134d26ffe1oM2v0UQ458YLG",
      "totalWallMs": 1576.6520419999997,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 36946,
        "output": 5,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "text": "READY",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "auto-compaction-threshold",
      "sessionID": "ses_d99134d26ffe1oM2v0UQ458YLG",
      "totalWallMs": 5883.178375,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 688,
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
      "sessionID": "ses_d99134d26ffe1oM2v0UQ458YLG",
      "totalWallMs": 1147.401041000001,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 721,
        "output": 30,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "text": "objective=repair-routing; path=src/router.ts; approval=production-deploy; sentinel=ROUTE_PINE_731.",
      "compactionCount": 1,
      "completedTools": 0
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

