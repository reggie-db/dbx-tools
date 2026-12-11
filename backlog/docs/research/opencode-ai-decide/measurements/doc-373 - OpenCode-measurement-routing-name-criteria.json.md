---
id: doc-373
title: OpenCode measurement - routing-name-criteria.json
type: other
created_date: '2026-12-11T22:58:05Z'
updated_date: '2026-12-11T22:58:05Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/routing-name-criteria.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `fed05f669f8a6feedc512ad2b69e058e566180ec5d8775d1484658582af28268`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:40:44.120Z",
  "catalogUpdatedAt": "2026-12-10T22:53:54.173657Z",
  "method": "Routing only; no task execution, quality evaluation or measured savings. Quotes exclude router fees and assume uncached input.",
  "results": [
    {
      "name": "rename",
      "repeat": 1,
      "wallMs": 330.0886669999999,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005201,
          "longUsd": 0.0007838928000000001
        }
      },
      "confidence": 0.5,
      "reason": null,
      "routingLatencyMs": 328.01037499999995,
      "preparationLatencyMs": 1.292833000000087,
      "payloadBytes": 10111,
      "context": {
        "estimatedTokens": 81,
        "upperBoundTokens": 705,
        "routerOmittedMessages": 0,
        "routerTruncated": false
      },
      "eligibleCount": 27
    },
    {
      "name": "rename",
      "repeat": 2,
      "wallMs": 690.645041,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005201,
          "longUsd": 0.0007838928000000001
        }
      },
      "confidence": 0.5,
      "reason": null,
      "routingLatencyMs": 689.7174579999999,
      "preparationLatencyMs": 0.7742090000001554,
      "payloadBytes": 10111,
      "context": {
        "estimatedTokens": 81,
        "upperBoundTokens": 705,
        "routerOmittedMessages": 0,
        "routerTruncated": false
      },
      "eligibleCount": 27
    },
    {
      "name": "production-migration",
      "repeat": 1,
      "wallMs": 232.707083,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005267000000000001,
          "longUsd": 0.0007970928000000001
        }
      },
      "confidence": 0.41,
      "reason": null,
      "routingLatencyMs": 231.3085000000001,
      "preparationLatencyMs": 1.2127500000001419,
      "payloadBytes": 10334,
      "context": {
        "estimatedTokens": 147,
        "upperBoundTokens": 971,
        "routerOmittedMessages": 0,
        "routerTruncated": false
      },
      "eligibleCount": 27
    },
    {
      "name": "production-migration",
      "repeat": 2,
      "wallMs": 237.484375,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005267000000000001,
          "longUsd": 0.0007970928000000001
        }
      },
      "confidence": 0.41,
      "reason": null,
      "routingLatencyMs": 236.27762499999972,
      "preparationLatencyMs": 1.0573750000000928,
      "payloadBytes": 10334,
      "context": {
        "estimatedTokens": 147,
        "upperBoundTokens": 971,
        "routerOmittedMessages": 0,
        "routerTruncated": false
      },
      "eligibleCount": 27
    },
    {
      "name": "architecture-deep",
      "repeat": 1,
      "wallMs": 229.46545799999967,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005258999999999999,
          "longUsd": 0.0007954928
        }
      },
      "confidence": 0.29,
      "reason": null,
      "routingLatencyMs": 228.199791,
      "preparationLatencyMs": 1.0816669999999249,
      "payloadBytes": 10249,
      "context": {
        "estimatedTokens": 139,
        "upperBoundTokens": 938,
        "routerOmittedMessages": 0,
        "routerTruncated": false
      },
      "eligibleCount": 27
    },
    {
      "name": "architecture-deep",
      "repeat": 2,
      "wallMs": 229.86058300000013,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005258999999999999,
          "longUsd": 0.0007954928
        }
      },
      "confidence": 0.29,
      "reason": null,
      "routingLatencyMs": 228.5798749999999,
      "preparationLatencyMs": 1.0725830000001224,
      "payloadBytes": 10249,
      "context": {
        "estimatedTokens": 139,
        "upperBoundTokens": 938,
        "routerOmittedMessages": 0,
        "routerTruncated": false
      },
      "eligibleCount": 27
    },
    {
      "name": "context-edge",
      "repeat": 1,
      "wallMs": 285.579917,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0061186,
          "longUsd": 0.011980892800000002
        }
      },
      "confidence": 0.61,
      "reason": null,
      "routingLatencyMs": 283.2652079999998,
      "preparationLatencyMs": 2.108874999999898,
      "payloadBytes": 22463,
      "context": {
        "estimatedTokens": 56066,
        "upperBoundTokens": 224648,
        "routerOmittedMessages": 0,
        "routerTruncated": true
      },
      "eligibleCount": 24
    },
    {
      "name": "context-edge",
      "repeat": 2,
      "wallMs": 277.98566600000004,
      "model": {
        "id": "databricks-gpt-6-luna",
        "name": "GPT-6 Luna",
        "description": "GPT-6 Luna is the fast, cost-efficient model in OpenAI's GPT-6 family, bringing strong reasoning and agentic capability at the lowest cost in the lineup. This model supports multimodal (text and image) inputs and a long context window. This",
        "publisher": "OpenAI",
        "contextLimit": 1050000,
        "inputLimit": 922000,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0061186,
          "longUsd": 0.011980892800000002
        }
      },
      "confidence": 0.61,
      "reason": null,
      "routingLatencyMs": 277.1431670000002,
      "preparationLatencyMs": 0.44812499999989086,
      "payloadBytes": 22463,
      "context": {
        "estimatedTokens": 56066,
        "upperBoundTokens": 224648,
        "routerOmittedMessages": 0,
        "routerTruncated": true
      },
      "eligibleCount": 24
    }
  ]
}
````

