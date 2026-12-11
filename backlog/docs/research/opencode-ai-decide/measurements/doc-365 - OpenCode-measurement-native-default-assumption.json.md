---
id: doc-365
title: OpenCode measurement - native-default-assumption.json
type: other
created_date: '2026-12-11T22:57:56Z'
updated_date: '2026-12-11T22:57:57Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/native-default-assumption.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `b69be664acd027fa62059286cd082f37b5955a558df10c8c55e81256da5fb325`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T21:24:26.911Z",
  "rows": 1800,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "results": [
    {
      "phase": "native-gpt-tool",
      "sessionID": "ses_d9901e911ffecK7tgdm69tbg6T",
      "totalWallMs": 1997.823958,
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
      "compactions": [],
      "text": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
      "compactionCount": 0,
      "completedTools": 1
    },
    {
      "phase": "native-claude-replay",
      "sessionID": "ses_d9901e911ffecK7tgdm69tbg6T",
      "totalWallMs": 1706.2446670000008,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-claude-haiku-4-5",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 21917,
        "output": 35,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "compactions": [],
      "text": "The `pwd` command returned:\n\n/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
      "compactionCount": 0,
      "completedTools": 1
    },
    {
      "phase": "native-auto",
      "sessionID": "ses_d9901e911ffecK7tgdm69tbg6T",
      "totalWallMs": 5356.265042,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-claude-haiku-5-5",
        "providerID": "databricks"
      },
      "usage": {
        "input": 30060,
        "output": 10,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "compactions": [],
      "text": "ROUTING_OK",
      "compactionCount": 0,
      "completedTools": 1
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

