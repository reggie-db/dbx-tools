---
id: doc-367
title: OpenCode measurement - native-final-smoke.json
type: other
created_date: '2026-12-11T22:57:58Z'
updated_date: '2026-12-11T22:57:58Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/native-final-smoke.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `5d07545cb9198aa22b608cefc647f908fbe9379441ed8be1a8cb5da5fba80cb4`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T21:17:07.866Z",
  "rows": 1800,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "results": [
    {
      "phase": "native-gpt-tool",
      "sessionID": "ses_d99088cacffeK2hSisSvFAc2om",
      "totalWallMs": 2313.836875,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 458,
        "output": 26,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "text": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
      "compactionCount": 0,
      "completedTools": 1
    },
    {
      "phase": "native-claude-replay",
      "sessionID": "ses_d99088cacffeK2hSisSvFAc2om",
      "totalWallMs": 1546.1562919999997,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-claude-haiku-4-5",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 21917,
        "output": 39,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "text": "The directory returned by `pwd` is:\n\n`/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace`",
      "compactionCount": 0,
      "completedTools": 1
    },
    {
      "phase": "native-auto",
      "sessionID": "ses_d99088cacffeK2hSisSvFAc2om",
      "totalWallMs": 1264.9917079999996,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks"
      },
      "usage": {
        "input": 18625,
        "output": 8,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "text": "ROUTING_OK",
      "compactionCount": 0,
      "completedTools": 1
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

