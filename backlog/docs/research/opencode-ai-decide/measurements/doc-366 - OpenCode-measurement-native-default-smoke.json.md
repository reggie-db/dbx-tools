---
id: doc-366
title: OpenCode measurement - native-default-smoke.json
type: other
created_date: '2026-12-11T22:57:57Z'
updated_date: '2026-12-11T22:57:57Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/native-default-smoke.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `fc088b12d592bb0926ba297cb4eb819081710e057a89221b7327556f6f11400a`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T21:25:32.631Z",
  "rows": 1800,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "results": [
    {
      "phase": "native-gpt-tool",
      "sessionID": "ses_d9900dc4fffeD16l28fkFe82nv",
      "totalWallMs": 2150.983792,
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
      "sessionID": "ses_d9900dc4fffeD16l28fkFe82nv",
      "totalWallMs": 1397.9857089999996,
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
      "compactions": [],
      "text": "The directory returned by `pwd` is:\n\n`/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace`",
      "compactionCount": 0,
      "completedTools": 1
    },
    {
      "phase": "native-auto",
      "sessionID": "ses_d9900dc4fffeD16l28fkFe82nv",
      "totalWallMs": 1158.4847920000002,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks"
      },
      "usage": {
        "input": 705,
        "output": 8,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "compactions": [],
      "text": "ROUTING_OK",
      "compactionCount": 0,
      "completedTools": 1
    },
    {
      "phase": "workspace-default",
      "sessionID": "ses_d9900c9e0ffeu0COZfccTbkDTQ",
      "requestedPolicy": "auto",
      "resolvedModel": {
        "id": "databricks-gpt-6-luna",
        "providerID": "databricks"
      },
      "text": "DEFAULT_MODEL_OK",
      "outcome": "succeeded"
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

