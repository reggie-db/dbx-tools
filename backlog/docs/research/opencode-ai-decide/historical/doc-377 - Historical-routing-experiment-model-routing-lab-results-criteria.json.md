---
id: doc-377
title: Historical routing experiment - model-routing-lab - results - criteria.json
type: other
created_date: '2026-12-11T22:58:10Z'
updated_date: '2026-12-11T22:58:11Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/model-routing-lab/results/criteria.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `1e43145de0da35ec3b2fe3ad2057575b70bdd6e7eab26c04694521bef8764e91`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T06:44:43.232Z",
  "profile": "DEFAULT",
  "methodology": "Eight calls maximum. Same eligible shortlist, instructions, prices and task; move model metadata from state into choice criteria. Three rename repetitions, one migration follow-up per variant. Choice sensitivity only; selected models did not execute tasks.",
  "candidates": [
    "databricks-gpt-6-luna",
    "databricks-gpt-5-6-luna",
    "databricks-gpt-6-astra",
    "databricks-gpt-5-4-nano",
    "databricks-gpt-6-1-sol"
  ],
  "samples": [
    {
      "task": "rename",
      "variant": "state-only",
      "repetition": 0,
      "ms": 386.10137499999973,
      "payloadBytes": 3497,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    },
    {
      "task": "rename",
      "variant": "rich-criteria",
      "repetition": 0,
      "ms": 314.41316700000016,
      "payloadBytes": 3517,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    },
    {
      "task": "rename",
      "variant": "rich-criteria",
      "repetition": 1,
      "ms": 279.424583,
      "payloadBytes": 3517,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    },
    {
      "task": "rename",
      "variant": "state-only",
      "repetition": 1,
      "ms": 668.5424170000001,
      "payloadBytes": 3497,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    },
    {
      "task": "rename",
      "variant": "state-only",
      "repetition": 2,
      "ms": 507.7574170000007,
      "payloadBytes": 3497,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    },
    {
      "task": "rename",
      "variant": "rich-criteria",
      "repetition": 2,
      "ms": 219.30720800000017,
      "payloadBytes": 3517,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    },
    {
      "task": "migration-followup",
      "variant": "state-only",
      "repetition": 0,
      "ms": 264.1714170000005,
      "payloadBytes": 3539,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    },
    {
      "task": "migration-followup",
      "variant": "rich-criteria",
      "repetition": 0,
      "ms": 273.0625829999999,
      "payloadBytes": 3559,
      "selected": "databricks-gpt-6-astra",
      "quote": {
        "shortUsd": 0.1824,
        "longUsd": 0.3136002048
      }
    }
  ]
}
````

