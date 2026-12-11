---
id: doc-369
title: OpenCode measurement - native-warming.json
type: other
created_date: '2026-12-11T22:58:00Z'
updated_date: '2026-12-11T22:58:01Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/native-warming.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `6dd9db5d68ce8480773f85b08e42b27e5daadc466729307cb419c97dc8abd523`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:38:51.423Z",
  "rows": 1800,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "results": [
    {
      "phase": "warming-prime",
      "sessionID": "ses_d992bb1b7ffeVbJqZbez8MsFIB",
      "totalWallMs": 1947.3853339999996,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-6-luna",
        "providerID": "databricks"
      },
      "usage": {
        "input": 3,
        "output": 5,
        "reasoning": 0,
        "cache": {
          "read": 18297,
          "write": 38279
        }
      },
      "text": "READY",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "native-warming",
      "sessionID": "ses_d992bb1b7ffeVbJqZbez8MsFIB",
      "generated": [
        {
          "type": "model.auxiliary",
          "sessionID": "ses_d992bb1b7ffeVbJqZbez8MsFIB",
          "operation": "generate",
          "resolvedModel": "databricks-gpt-6-luna"
        },
        {
          "type": "inference.request",
          "sessionID": "ses_d992bb1b7ffeVbJqZbez8MsFIB",
          "agent": "build",
          "operation": "generate",
          "model": {
            "id": "databricks-gpt-6-luna",
            "providerID": "databricks"
          },
          "outboundModel": "system.ai.gpt-6-luna",
          "endpoint": "/ai-gateway/mlflow/v1/responses",
          "prefixHash": "5f26d63581fba80125790e4dddfcb2460145e24816ffac798d951074a897411f",
          "inputItems": 4
        },
        {
          "type": "inference.response",
          "sessionID": "ses_d992bb1b7ffeVbJqZbez8MsFIB",
          "model": {
            "id": "databricks-gpt-6-luna",
            "providerID": "databricks"
          },
          "operation": "generate",
          "statusCode": 200
        }
      ],
      "beforeTokens": {
        "input": 3,
        "output": 5,
        "reasoning": 0,
        "cache": {
          "read": 18297,
          "write": 38279
        }
      },
      "afterTokens": {
        "input": 6,
        "output": 12,
        "reasoning": 8,
        "cache": {
          "read": 18297,
          "write": 94906
        }
      },
      "note": "A bounded lifecycle smoke, not evidence warming improves cache retention or total cost."
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

