---
id: doc-357
title: OpenCode measurement - compaction-current.json
type: other
created_date: '2026-12-11T22:57:48Z'
updated_date: '2026-12-11T22:57:49Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/compaction-current.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `7993f04366917afce42067dcfd6f4448b7b4def95106bfa773c049d708cbcc63`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:42:43.399Z",
  "rows": 900,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "compactionStrategy": "current",
  "compactionModel": "databricks-gpt-5-4-nano",
  "results": [
    {
      "phase": "auto-compaction-initial",
      "sessionID": "ses_d99281496ffePwebaVUfjk6KwF",
      "totalWallMs": 1384.3506660000003,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 19026,
        "output": 5,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "text": "READY",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "auto-compaction-threshold",
      "sessionID": "ses_d99281496ffePwebaVUfjk6KwF",
      "totalWallMs": 4855.822709,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 643,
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
      "sessionID": "ses_d99281496ffePwebaVUfjk6KwF",
      "totalWallMs": 836.9399170000015,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 676,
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
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

