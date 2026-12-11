---
id: doc-379
title: Historical routing experiment - model-routing-lab - results - generation.json
type: other
created_date: '2026-12-11T22:58:13Z'
updated_date: '2026-12-11T22:58:13Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/model-routing-lab/results/generation.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `251cb814c112156614ea46b242489119c2769e1ab63be6ca380b9bce9e22593d`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T06:22:00.814Z",
  "profile": "DEFAULT",
  "results": [
    {
      "id": "databricks-gpt-6-luna",
      "protocol": "responses",
      "firstTextMs": 2879.9834169999995,
      "totalMs": 3325.9463749999995,
      "usage": {
        "inputTokens": 41,
        "inputTokenDetails": {
          "noCacheTokens": 41,
          "cacheReadTokens": 0,
          "cacheWriteTokens": 0
        },
        "outputTokens": 121,
        "outputTokenDetails": {
          "textTokens": 27,
          "reasoningTokens": 94
        },
        "totalTokens": 162,
        "raw": {
          "input_tokens": 41,
          "input_tokens_details": {
            "cached_tokens": 0,
            "cache_write_tokens": 0,
            "cache_write_tokens_details": {
              "ttl_30m_tokens": 0,
              "ttl_12h_tokens": 0
            }
          },
          "output_tokens": 121,
          "output_tokens_details": {
            "reasoning_tokens": 94
          },
          "total_tokens": 162
        }
      },
      "finishReason": "stop",
      "text": "function uniqueInOrder<T>(items: T[]): T[] {\n  return [...new Set(items)];\n}",
      "quote": {
        "shortUsd": 0.0000646,
        "longUsd": 0.0000989137
      },
      "scope": "Single direct-generation smoke probe; no tools, no agent loop, no quality score."
    },
    {
      "id": "databricks-gpt-6-1-terra",
      "protocol": "responses",
      "firstTextMs": 1689.6482079999996,
      "totalMs": 1828.9300409999996,
      "usage": {
        "inputTokens": 41,
        "inputTokenDetails": {
          "noCacheTokens": 41,
          "cacheReadTokens": 0,
          "cacheWriteTokens": 0
        },
        "outputTokens": 25,
        "outputTokenDetails": {
          "textTokens": 25,
          "reasoningTokens": 0
        },
        "totalTokens": 66,
        "raw": {
          "input_tokens": 41,
          "input_tokens_details": {
            "cached_tokens": 0,
            "cache_write_tokens": 0,
            "cache_write_tokens_details": {
              "ttl_30m_tokens": 0,
              "ttl_12h_tokens": 0
            }
          },
          "output_tokens": 25,
          "output_tokens_details": {
            "reasoning_tokens": 0
          },
          "total_tokens": 66
        }
      },
      "finishReason": "stop",
      "text": "function uniqueInOrder<T>(items: T[]): T[] {\n  return [...new Set(items)];\n}",
      "quote": {
        "shortUsd": 0.000166,
        "longUsd": 0.0002695
      },
      "scope": "Single direct-generation smoke probe; no tools, no agent loop, no quality score."
    },
    {
      "id": "databricks-gpt-6-1-sol",
      "protocol": "responses",
      "firstTextMs": 2346.0892920000006,
      "totalMs": 2617.198708,
      "usage": {
        "inputTokens": 41,
        "inputTokenDetails": {
          "noCacheTokens": 41,
          "cacheReadTokens": 0,
          "cacheWriteTokens": 0
        },
        "outputTokens": 25,
        "outputTokenDetails": {
          "textTokens": 25,
          "reasoningTokens": 0
        },
        "totalTokens": 66,
        "raw": {
          "input_tokens": 41,
          "input_tokens_details": {
            "cached_tokens": 0,
            "cache_write_tokens": 0,
            "cache_write_tokens_details": {
              "ttl_30m_tokens": 0,
              "ttl_12h_tokens": 0
            }
          },
          "output_tokens": 25,
          "output_tokens_details": {
            "reasoning_tokens": 0
          },
          "total_tokens": 66
        }
      },
      "finishReason": "stop",
      "text": "function uniqueInOrder<T>(array: T[]): T[] {\n  return [...new Set(array)];\n}",
      "quote": {
        "shortUsd": 0.000332,
        "longUsd": 0.000539
      },
      "scope": "Single direct-generation smoke probe; no tools, no agent loop, no quality score."
    },
    {
      "id": "databricks-claude-haiku-4-5",
      "protocol": "anthropic",
      "firstTextMs": 3203.622374999999,
      "totalMs": 3205.013959,
      "usage": {
        "inputTokens": 46,
        "inputTokenDetails": {
          "noCacheTokens": 46,
          "cacheReadTokens": 0,
          "cacheWriteTokens": 0
        },
        "outputTokens": 99,
        "outputTokenDetails": {},
        "totalTokens": 145,
        "raw": {
          "service_tier": "standard",
          "input_tokens": 46,
          "cache_creation_input_tokens": 0,
          "cache_read_input_tokens": 0,
          "cache_creation": {
            "ephemeral_5m_input_tokens": 0,
            "ephemeral_1h_input_tokens": 0
          },
          "output_tokens": 99
        }
      },
      "finishReason": "stop",
      "text": "\n```typescript\nfunction uniqueInOrder<T>(arr: T[]): T[] {\n  const seen = new Set<T>();\n  const result: T[] = [];\n  \n  for (const item of arr) {\n    if (!seen.has(item)) {\n      seen.add(item);\n      result.push(item);\n    }\n  }\n  \n  return result;\n}\n```",
      "quote": {
        "shortUsd": 0.000541,
        "longUsd": 0.000541
      },
      "scope": "Single direct-generation smoke probe; no tools, no agent loop, no quality score."
    },
    {
      "id": "databricks-claude-sonnet-4-6",
      "protocol": "anthropic",
      "firstTextMs": 1113.980375000001,
      "totalMs": 1525.724666,
      "usage": {
        "inputTokens": 46,
        "inputTokenDetails": {
          "noCacheTokens": 46,
          "cacheReadTokens": 0,
          "cacheWriteTokens": 0
        },
        "outputTokens": 75,
        "outputTokenDetails": {},
        "totalTokens": 121,
        "raw": {
          "service_tier": "standard",
          "input_tokens": 46,
          "cache_creation_input_tokens": 0,
          "cache_read_input_tokens": 0,
          "cache_creation": {
            "ephemeral_5m_input_tokens": 0,
            "ephemeral_1h_input_tokens": 0
          },
          "output_tokens": 75
        }
      },
      "finishReason": "stop",
      "text": "```typescript\nfunction uniqueInOrder<T>(arr: T[]): T[] {\n  const seen = new Set<T>();\n  return arr.filter(item => {\n    if (seen.has(item)) return false;\n    seen.add(item);\n    return true;\n  });\n}\n```",
      "quote": {
        "shortUsd": 0.001263,
        "longUsd": 0.001263
      },
      "scope": "Single direct-generation smoke probe; no tools, no agent loop, no quality score."
    },
    {
      "id": "databricks-claude-opus-4-6",
      "protocol": "anthropic",
      "firstTextMs": 1170.124667,
      "totalMs": 1422.3282089999993,
      "usage": {
        "inputTokens": 46,
        "inputTokenDetails": {
          "noCacheTokens": 46,
          "cacheReadTokens": 0,
          "cacheWriteTokens": 0
        },
        "outputTokens": 36,
        "outputTokenDetails": {},
        "totalTokens": 82,
        "raw": {
          "service_tier": "standard",
          "input_tokens": 46,
          "cache_creation_input_tokens": 0,
          "cache_read_input_tokens": 0,
          "cache_creation": {
            "ephemeral_5m_input_tokens": 0,
            "ephemeral_1h_input_tokens": 0
          },
          "output_tokens": 36
        }
      },
      "finishReason": "stop",
      "text": "```typescript\nfunction uniqueInOrder<T>(arr: T[]): T[] {\n  return [...new Set(arr)];\n}\n```",
      "quote": {
        "shortUsd": 0.00113,
        "longUsd": 0.00113
      },
      "scope": "Single direct-generation smoke probe; no tools, no agent loop, no quality score."
    }
  ]
}
````

