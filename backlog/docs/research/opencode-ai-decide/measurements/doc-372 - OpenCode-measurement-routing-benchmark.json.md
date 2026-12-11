---
id: doc-372
title: OpenCode measurement - routing-benchmark.json
type: other
created_date: '2026-12-11T22:58:04Z'
updated_date: '2026-12-11T22:58:04Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/routing-benchmark.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `7aa099f4248fce9c2bb987a7df3323433d9fedf38866b16a5aabfc0c0e869055`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:41:56.813Z",
  "catalogUpdatedAt": "2026-12-10T22:53:54.173657Z",
  "method": "Routing only; no task execution, quality evaluation or measured savings. Quotes exclude router fees and assume uncached input.",
  "results": [
    {
      "name": "rename",
      "repeat": 1,
      "wallMs": 254.29783399999997,
      "model": {
        "id": "databricks-claude-haiku-5-5",
        "name": "Claude Haiku 5.5",
        "description": "Claude Haiku 5.5 is Anthropic's fastest model in the Claude 5.5 family, optimized for high-volume, speed-sensitive workloads. This endpoint is hosted by Databricks.",
        "publisher": "Anthropic",
        "contextLimit": 1000000,
        "inputLimit": null,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005201,
          "longUsd": 0.0026005
        }
      },
      "confidence": 0.4,
      "reason": null,
      "routingLatencyMs": 251.5474589999999,
      "preparationLatencyMs": 1.6830830000000105,
      "payloadBytes": 12405,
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
      "wallMs": 230.71229199999993,
      "model": {
        "id": "databricks-claude-haiku-5-5",
        "name": "Claude Haiku 5.5",
        "description": "Claude Haiku 5.5 is Anthropic's fastest model in the Claude 5.5 family, optimized for high-volume, speed-sensitive workloads. This endpoint is hosted by Databricks.",
        "publisher": "Anthropic",
        "contextLimit": 1000000,
        "inputLimit": null,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.0005201,
          "longUsd": 0.0026005
        }
      },
      "confidence": 0.4,
      "reason": null,
      "routingLatencyMs": 229.89437500000008,
      "preparationLatencyMs": 0.7259589999998752,
      "payloadBytes": 12405,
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
      "wallMs": 251.03766700000006,
      "model": {
        "id": "databricks-claude-sonnet-5-5",
        "name": "Claude Sonnet 5.5",
        "description": "Claude Sonnet 5.5 is Anthropic's model for building features, fixing bugs, and creating documents. It supports a 1 million token context window and up to 128,000 output tokens. This endpoint is hosted by Databricks.",
        "publisher": "Anthropic",
        "contextLimit": 1000000,
        "inputLimit": null,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.010534,
          "longUsd": 0.010534
        }
      },
      "confidence": 0.52,
      "reason": null,
      "routingLatencyMs": 250.551917,
      "preparationLatencyMs": 0.41487499999993815,
      "payloadBytes": 12628,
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
      "wallMs": 237.18720899999994,
      "model": {
        "id": "databricks-claude-sonnet-5-5",
        "name": "Claude Sonnet 5.5",
        "description": "Claude Sonnet 5.5 is Anthropic's model for building features, fixing bugs, and creating documents. It supports a 1 million token context window and up to 128,000 output tokens. This endpoint is hosted by Databricks.",
        "publisher": "Anthropic",
        "contextLimit": 1000000,
        "inputLimit": null,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.010534,
          "longUsd": 0.010534
        }
      },
      "confidence": 0.52,
      "reason": null,
      "routingLatencyMs": 236.52883299999985,
      "preparationLatencyMs": 0.5404579999999441,
      "payloadBytes": 12628,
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
      "wallMs": 234.47483300000022,
      "model": {
        "id": "databricks-claude-sonnet-5-5",
        "name": "Claude Sonnet 5.5",
        "description": "Claude Sonnet 5.5 is Anthropic's model for building features, fixing bugs, and creating documents. It supports a 1 million token context window and up to 128,000 output tokens. This endpoint is hosted by Databricks.",
        "publisher": "Anthropic",
        "contextLimit": 1000000,
        "inputLimit": null,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.010518,
          "longUsd": 0.010518
        }
      },
      "confidence": 0.41,
      "reason": null,
      "routingLatencyMs": 232.51125000000002,
      "preparationLatencyMs": 1.7606670000000122,
      "payloadBytes": 12543,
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
      "wallMs": 242.4498329999999,
      "model": {
        "id": "databricks-claude-sonnet-5-5",
        "name": "Claude Sonnet 5.5",
        "description": "Claude Sonnet 5.5 is Anthropic's model for building features, fixing bugs, and creating documents. It supports a 1 million token context window and up to 128,000 output tokens. This endpoint is hosted by Databricks.",
        "publisher": "Anthropic",
        "contextLimit": 1000000,
        "inputLimit": null,
        "outputLimit": 128000,
        "quote": {
          "shortUsd": 0.010518,
          "longUsd": 0.010518
        }
      },
      "confidence": 0.41,
      "reason": null,
      "routingLatencyMs": 241.88441699999998,
      "preparationLatencyMs": 0.4410000000000309,
      "payloadBytes": 12543,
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
      "wallMs": 294.5965419999998,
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
      "confidence": 0.52,
      "reason": null,
      "routingLatencyMs": 293.92262500000015,
      "preparationLatencyMs": 0.5795419999999467,
      "payloadBytes": 24757,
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
      "wallMs": 292.81104099999993,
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
      "confidence": 0.52,
      "reason": null,
      "routingLatencyMs": 291.67541600000004,
      "preparationLatencyMs": 0.9809579999996458,
      "payloadBytes": 24757,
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

