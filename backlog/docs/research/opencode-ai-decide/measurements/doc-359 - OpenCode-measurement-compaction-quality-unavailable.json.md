---
id: doc-359
title: OpenCode measurement - compaction-quality-unavailable.json
type: other
created_date: '2026-12-11T22:57:50Z'
updated_date: '2026-12-11T22:57:51Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/compaction-quality-unavailable.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `519ba1e5f0e555765e35f46c5cd51729fbdbba18cb143d4848d0f2cbba164882`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:42:55.000Z",
  "rows": 900,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "compactionStrategy": "quality",
  "compactionModel": "databricks-claude-fable-5-2",
  "results": [
    {
      "phase": "auto-compaction-initial",
      "sessionID": "ses_d9927d104ffeVJUBe4aIJbxPlB",
      "totalWallMs": 931.143916,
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
      "sessionID": "ses_d9927d104ffeVJUBe4aIJbxPlB",
      "totalWallMs": 443.24958300000026,
      "outcome": "failed",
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
      "compactionCount": 1,
      "completedTools": 0
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

