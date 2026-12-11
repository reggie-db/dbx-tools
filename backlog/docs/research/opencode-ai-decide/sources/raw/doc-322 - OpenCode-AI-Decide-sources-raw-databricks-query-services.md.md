---
id: doc-322
title: OpenCode AI Decide - sources/raw/databricks-query-services.md
type: other
created_date: '2026-12-11T22:56:59Z'
updated_date: '2026-12-11T22:56:59Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/raw/databricks-query-services.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `3e78fcbacde30ce63cbabc39fcf810bce30b0656cf48d83b990f0e3809d0c36f`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
---
title: Query foundation and embedding models
description: Query models through one unified API by using model services in Unity Catalog with OpenAI-compatible SDKs, native provider APIs, or ai\_query in SQL.
canonical_url: https://docs.databricks.com/aws/en/ai-gateway/query-model-services
---

# Query foundation and embedding models

Databricks provides several ways to query foundation models. Choose an interface based on whether you need a provider-independent API, provider-specific features, or batch inference.

## Ways to query a model

| Approach                                                                                                                     | When to use it                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Unified APIs](https://docs.databricks.com/aws/en/ai-gateway/query-model-services.md#query-model-services-with-unified-apis) | Use interfaces compatible with OpenResponses and OpenAI Chat Completions. Databricks translates each request to the downstream model's native format, so you can switch models across providers without changing client code. |
| [Provider-native APIs](https://docs.databricks.com/aws/en/machine-learning/model-serving/provider-native-apis.md)            | Use provider-specific features or existing OpenAI, Anthropic, or Google SDK code.                                                                                                                                             |
| [`ai_query`](https://docs.databricks.com/aws/en/ai-gateway/query-model-services.md#ai-query)                                 | Run batch inference from SQL or Python.                                                                                                                                                                                       |
| [AI Playground](https://docs.databricks.com/aws/en/ai-gateway/query-models-playground.md)                                    | Test a supported chat model on its details page, or compare model services in the standalone playground without writing code.                                                                                                 |

## Quickstart

Query a model service in two steps:

### Step 1: Pick a model

Databricks provides models out of the box, such as `claude-sonnet-4-5` or `gpt-5-6-sol`. Databricks-provided models are registered in Unity Catalog under `system.ai`.

### Step 2: Send a request using the unified OpenAI-compatible API

Use the MLflow Chat Completions API with the OpenAI Python SDK:

```python
from openai import OpenAI
import os

DATABRICKS_TOKEN = os.environ.get('DATABRICKS_TOKEN')

client = OpenAI(
  api_key=DATABRICKS_TOKEN,  # your personal access token
  base_url="https://<workspace-url>/ai-gateway/mlflow/v1"  # your Databricks workspace instance
)

chat_completion = client.chat.completions.create(
  messages=[
    {"role": "user", "content": "What is Databricks?"},
  ],
  model="system.ai.claude-sonnet-4-5",
  max_tokens=256
)

print(chat_completion.choices[0].message.content)
```

## Requirements

* A Databricks workspace in a [Unity Gateway supported region](https://docs.databricks.com/aws/en/resources/feature-region-support.md#model-serving-features-availability).
* Unity Catalog enabled for your workspace. See [Enable a workspace for Unity Catalog](https://docs.databricks.com/aws/en/data-governance/unity-catalog/enable-workspaces.md).
* Workspace entitlement to query: Workspace access or Consumer access. See [Manage entitlements](https://docs.databricks.com/aws/en/security/auth/entitlements.md).

## <a id="query-model-services-with-unified-apis" /> Query model services with unified APIs

Unified APIs offer an OpenAI-compatible interface to query models on Databricks. Use unified APIs to seamlessly switch between models from different providers without changing your code.

**Unified Responses API**

### Unified Responses API

The Unified Responses API (`/mlflow/v1/responses`) is an [OpenResponses](https://www.openresponses.org/)-compatible, provider-agnostic API for querying models on Databricks. Databricks recommends it over the MLflow Chat Completions API. Pick the best model for your use case across providers, without changing your code.

#### Python

```python
from openai import OpenAI
import os

DATABRICKS_TOKEN = os.environ.get('DATABRICKS_TOKEN')

client = OpenAI(
  api_key=DATABRICKS_TOKEN,
  base_url="https://<workspace-url>/ai-gateway/mlflow/v1"
)

response = client.responses.create(
  model="<model-service>",
  input=[{"role": "user", "content": "What is Databricks?"}]
)

print(response.output_text)
```

#### REST API

```bash
curl \
  -u token:$DATABRICKS_TOKEN \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{
    "model": "<model-service>",
    "input": [
      {"role": "user", "content": "What is Databricks?"}
    ]
  }' \
  https://<workspace-url>/ai-gateway/mlflow/v1/responses
```

Replace `<workspace-url>` with your Databricks workspace URL and `<model-service>` with the fully qualified name of your model service.

**MLflow Chat Completions API**

### MLflow Chat Completions API

#### Python

```python
from openai import OpenAI
import os

DATABRICKS_TOKEN = os.environ.get('DATABRICKS_TOKEN')

client = OpenAI(
  api_key=DATABRICKS_TOKEN,
  base_url="https://<workspace-url>/ai-gateway/mlflow/v1"
)

chat_completion = client.chat.completions.create(
  messages=[
    {"role": "user", "content": "Hello!"},
    {"role": "assistant", "content": "Hello! How can I assist you today?"},
    {"role": "user", "content": "What is Databricks?"},
  ],
  model="system.ai.gpt-5-6-sol",
  max_tokens=256
)

print(chat_completion.choices[0].message.content)
```

#### REST API

```bash
curl \
  -u token:$DATABRICKS_TOKEN \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{
    "model": "system.ai.gpt-5-6-sol",
    "max_tokens": 256,
    "messages": [
      {"role": "user", "content": "Hello!"},
      {"role": "assistant", "content": "Hello! How can I assist you today?"},
      {"role": "user", "content": "What is Databricks?"}
    ]
  }' \
  https://<workspace-url>/ai-gateway/mlflow/v1/chat/completions
```

Replace `<workspace-url>` with your Databricks workspace URL.

**MLflow Embeddings API**

### MLflow Embeddings API

#### Python

```python
from openai import OpenAI
import os

DATABRICKS_TOKEN = os.environ.get('DATABRICKS_TOKEN')

client = OpenAI(
  api_key=DATABRICKS_TOKEN,
  base_url="https://<workspace-url>/ai-gateway/mlflow/v1"
)

embeddings = client.embeddings.create(
  input="What is Databricks?",
  model="<model-service>"
)

print(embeddings.data[0].embedding)
```

#### REST API

```bash
curl \
  -u token:$DATABRICKS_TOKEN \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{
    "model": "<model-service>",
    "input": "What is Databricks?"
  }' \
  https://<workspace-url>/ai-gateway/mlflow/v1/embeddings
```

Replace `<workspace-url>` with your Databricks workspace URL and `<model-service>` with the fully qualified name of your model service.

## <a id="ai-query" /> Query model services with `ai_query`

You can use the [`ai_query`](https://docs.databricks.com/aws/en/large-language-models/ai-query.md) function to query model services directly from SQL or Python. This allows you to capture [usage tracking](https://docs.databricks.com/aws/en/ai-gateway/usage-tracking.md) information for your batch inference workloads.

To query a model service with `ai_query`, run `ai_query` against a model service:

```sql
SELECT ai_query(
  'system.ai.claude-sonnet-4-5',
  'Summarize the following text: ' || text_column
) AS summary
FROM my_table
LIMIT 10
```

The [usage tracking](https://docs.databricks.com/aws/en/ai-gateway/usage-tracking.md) system table (`system.ai_gateway.usage`) captures requests made through `ai_query` to model services. These requests also appear in the [built-in usage dashboard](https://docs.databricks.com/aws/en/ai-gateway/usage-tracking.md#built-in-usage-dashboard).

For full `ai_query` syntax and parameter reference, see [`ai_query` function](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_query.md). For best practices and supported models, see [Use `ai_query`](https://docs.databricks.com/aws/en/large-language-models/ai-query.md).

### Limitations

* `ai_query` support for Unity Gateway is only available for Databricks-provided models. Pass the `system.ai` model service name (for example, `system.ai.claude-sonnet-4-5` or `system.ai.gpt-5-6-sol`). Model services that you create in Unity Gateway are not yet supported.
* Only [usage tracking](https://docs.databricks.com/aws/en/ai-gateway/usage-tracking.md) applies to `ai_query` batch inference workloads. Other Unity Gateway features such as rate limits, guardrails implemented with [service policies](https://docs.databricks.com/aws/en/data-governance/unity-catalog/service-policies/index.md), inference tables, and fallbacks do not apply.

## <a id="query-model-services-with-native-apis" /> Query model services with native APIs

[Native APIs](https://docs.databricks.com/aws/en/machine-learning/model-serving/provider-native-apis.md) offer provider-specific interfaces to query models on Databricks. Use native APIs to access the latest provider-specific features.

Each native API works only with model services whose underlying model uses the matching API format:

* Use the [OpenAI Responses API](https://docs.databricks.com/aws/en/machine-learning/model-serving/query-openai-responses.md) to query model services backed by OpenAI (GPT) models.
* Use the [Anthropic Messages API](https://docs.databricks.com/aws/en/machine-learning/model-serving/query-anthropic-messages.md) to query model services backed by Claude models.
* Use the [Google Gemini API](https://docs.databricks.com/aws/en/machine-learning/model-serving/query-gemini-api.md) to query model services backed by Gemini models.

To query a model service regardless of its underlying model, use the [unified APIs](https://docs.databricks.com/aws/en/ai-gateway/query-model-services.md#query-model-services-with-unified-apis) instead.

## Next steps

* [Scale model inference throughput](https://docs.databricks.com/aws/en/unity-gateway/scaling-throughput.md)
* [Discover and govern access to model services](https://docs.databricks.com/aws/en/ai-gateway/govern-model-services.md)
* [Integrate with coding agents](https://docs.databricks.com/aws/en/ai-gateway/coding-agent-quickstart.md)
````

