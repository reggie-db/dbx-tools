---
id: doc-364
title: OpenCode measurement - native-benchmark.json
type: other
created_date: '2026-12-11T22:57:55Z'
updated_date: '2026-12-11T22:57:56Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/native-benchmark.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `7cda7ce82af1c1a7e4ac9abc81d15089bf3338eaac2150ac13df5400b663e5b1`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:36:31.266Z",
  "rows": 1800,
  "workspace": "/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace",
  "results": [
    {
      "phase": "gpt-initial",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 1335.086459,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 806,
        "output": 5,
        "reasoning": 0,
        "cache": {
          "read": 55808,
          "write": 0
        }
      },
      "text": "READY",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "gpt-repeat",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 917.2299579999994,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 832,
        "output": 14,
        "reasoning": 0,
        "cache": {
          "read": 55808,
          "write": 0
        }
      },
      "text": "ROUTE_PINE_731 — src/router.ts",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "gpt-to-claude",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 1898.4096659999996,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-claude-haiku-4-5",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 63721,
        "output": 34,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "text": "objective=repair-routing; sentinel=ROUTE_PINE_731; required path=src/router.ts; pending approval=production-deploy",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "claude-repeat",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 2320.4371249999995,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-claude-haiku-4-5",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 63777,
        "output": 34,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "text": "objective=repair-routing; required path=src/router.ts; pending approval=production-deploy; sentinel=ROUTE_PINE_731",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "gpt-return-before-compaction",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 1027.7669999999998,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 980,
        "output": 31,
        "reasoning": 0,
        "cache": {
          "read": 55808,
          "write": 0
        }
      },
      "text": "objective=repair-routing; required path=src/router.ts; pending approval=production-deploy; sentinel=ROUTE_PINE_731",
      "compactionCount": 0,
      "completedTools": 0
    },
    {
      "phase": "manual-summary-compaction",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 3510.6361669999987,
      "outcome": "succeeded",
      "text": "",
      "compactionCount": 1,
      "completedTools": 0
    },
    {
      "phase": "claude-after-compaction",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 1131.3238340000007,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-claude-haiku-4-5",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 22306,
        "output": 34,
        "reasoning": 0,
        "cache": {
          "read": 0,
          "write": 0
        }
      },
      "text": "objective=repair-routing; required path=src/router.ts; pending approval=production-deploy; sentinel=ROUTE_PINE_731",
      "compactionCount": 1,
      "completedTools": 0
    },
    {
      "phase": "claude-to-gpt-after-compaction",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 762.7382089999992,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-5-4-nano",
        "providerID": "databricks",
        "variant": "default"
      },
      "usage": {
        "input": 932,
        "output": 31,
        "reasoning": 0,
        "cache": {
          "read": 17920,
          "write": 0
        }
      },
      "text": "objective=repair-routing; required path=src/router.ts; pending approval=production-deploy; sentinel=ROUTE_PINE_731",
      "compactionCount": 1,
      "completedTools": 0
    },
    {
      "phase": "native-subagent",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 4606.682916,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-6-luna",
        "providerID": "databricks"
      },
      "usage": {
        "input": 3,
        "output": 30,
        "reasoning": 144,
        "cache": {
          "read": 18908,
          "write": 265
        }
      },
      "text": "I launched the explore subagent to inspect the current directory and list its files. It hasn’t returned its report yet.",
      "compactionCount": 1,
      "completedTools": 1
    },
    {
      "phase": "native-child-complete",
      "sessionID": "ses_d992db7e6ffea9ICxbe8iasUFU",
      "parentSessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "outcome": "succeeded",
      "selectedModel": {
        "id": "auto-claude",
        "providerID": "databricks",
        "variant": "default"
      },
      "resolvedModel": {
        "id": "databricks-claude-haiku-5-5",
        "providerID": "databricks"
      },
      "text": "The working directory has 4 files. I listed recursively with hidden files included, and there are no subdirectories other than `.opencode/`, which is hidden.\n\n- `access-check.txt`\n- `opencode.json`\n- `openspec-status-review.md`\n- `.opencode/databricks-routing/2026-12-11.jsonl`\n\nAbsolute paths are under `/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace/`. I didn't modify anything."
    },
    {
      "phase": "parent-after-subagent",
      "sessionID": "ses_d992df2ebffebp7H2oQ7JGAWJX",
      "totalWallMs": 2.707417000001442,
      "outcome": "succeeded",
      "model": {
        "id": "databricks-gpt-6-luna",
        "providerID": "databricks"
      },
      "usage": {
        "input": 3,
        "output": 61,
        "reasoning": 14,
        "cache": {
          "read": 19173,
          "write": 327
        }
      },
      "text": "The explore subagent found four files, including hidden files:\n\n- `access-check.txt`\n- `opencode.json`\n- `openspec-status-review.md`\n- `.opencode/databricks-routing/2026-12-11.jsonl`\n\nNo files were modified.",
      "compactionCount": 1,
      "completedTools": 1
    }
  ],
  "serverStopped": true,
  "serverErrorPresent": false
}
````

