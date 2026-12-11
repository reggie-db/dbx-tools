---
id: doc-318
title: OpenCode AI Decide - sources/raw/databricks-ai-decide.md
type: other
created_date: '2026-12-11T22:56:55Z'
updated_date: '2026-12-11T22:56:55Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/raw/databricks-ai-decide.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `59e4d8297888d6eec1b42c6b3651d703004e8fd296a0febc3ccf4088bd340f05`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
---
title: ai_decide function
description: Learn the syntax of the ai\_decide SQL function to evaluate questions and return probabilities, choices, and scores from text, structured data, or images.
canonical_url: https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_decide
---

# `ai_decide` function

**Applies to:** ![check marked yes](https://docs.databricks.com/aws/en/images/icons/check.png) Databricks SQL ![check marked yes](https://docs.databricks.com/aws/en/images/icons/check.png) Databricks Runtime

The `ai_decide()` function evaluates one or more questions against text, structured data, or images. For each question, it returns either a probability, a choice from named criteria, or a score on an ordered scale. Use it to route support tickets, assess whether an event needs attention, or prioritize work using a rubric you define.

All questions in a call use the same input, called `state`. You can combine different question types in one call and use the returned answers in downstream SQL queries.

To call `ai_decide` outside of SQL, use the [AI Functions REST API](https://docs.databricks.com/api/ai-functions/v1/ai-decide).

## Data security

Your document data is processed within the Databricks security perimeter. Databricks does not store the parameters that are passed into the AI function calls, but does retain metadata run details, such as the Databricks Runtime version used.

## Requirements

**Apache 2.0 license**

The underlying models that might be used at this time are licensed under the [Apache 2.0 License](https://www.apache.org/licenses/LICENSE-2.0), Copyright © The Apache Software Foundation. Customers are responsible for ensuring compliance with applicable model licenses.

Databricks recommends reviewing these licenses to ensure compliance with any applicable terms. If models emerge in the future that perform better according to Databricks's internal benchmarks, Databricks might change the model (and the list of applicable licenses provided on this page).

The model powering this function is made available using Model Serving Foundation Model APIs. See [Applicable model terms](https://docs.databricks.com/aws/en/machine-learning/model-serving/acceptable-use-models.md) for information about which models are available on Databricks and the licenses and policies that govern the use of those models.

If models emerge that perform better according to Databricks's internal benchmarks, Databricks might change the models and update the documentation.

* This function is only available in some regions, see [AI function availability](https://docs.databricks.com/aws/en/resources/feature-region-support.md#ai-functions-aws).
* For workspaces with the [Enhanced Security and Compliance add-on](https://docs.databricks.com/aws/en/security/privacy/enhanced-security-compliance.md),
  * See regional support for `ai_decide` for the appropriate [compliance standard](https://docs.databricks.com/aws/en/security/privacy/security-profile.md).
  * See [Manage Databricks previews](https://docs.databricks.com/aws/en/admin/workspace-settings/manage-previews.md) for how to enable it on your workspace.
* This function is not available on Databricks SQL Classic.
* Databricks Runtime 15.4 LTS or above is required. For an upcoming change to this requirement, see [AI Functions require Databricks Runtime 17.3 LTS or above](https://docs.databricks.com/aws/en/release-notes/whats-coming.md#ai-functions-runtime-support). Databricks Runtime 18.2 or above is recommended for the best performance and access to the latest features.
* To use image inputs, enable the [FILE preview](https://docs.databricks.com/aws/en/unstructured/file.md). Images are only available in some regions. See [Image availability](https://docs.databricks.com/aws/en/resources/feature-region-support.md#ai-functions-aws).
* Check the [Databricks SQL pricing page](https://www.databricks.com/product/pricing/databricks-sql).

> [!NOTE]
>
> The version 1.0 `ai_decide` syntax introduced during beta supporting strings, objects, and arrays directly in `state` and objects and arrays in `instructions` will no longer be supported starting February 1, 2027. See [What’s coming](https://docs.databricks.com/aws/en/release-notes/whats-coming.md#ai-decide-v1-deprecation) for the deprecation timeline.
>
> To use `ai_decide`, explicitly select version 2.0 by passing `options => map('version', '2.0')`, and pass an array of content parts to `state` and a nonblank string to `instructions`.

## Syntax

```sql
ai_decide(
  state => state,
  questions => questions,
  options => map('version', '2.0')
)
```

## Arguments

* `state`: A `VARIANT` expression containing a nonempty array of content parts. The value can vary by row. See [State content parts](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_decide.md#input-content-parts).
* `questions`: A constant `VARIANT` expression containing a nonempty object keyed by nonblank question IDs. The same question definitions apply to every row. See [Question definitions](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_decide.md#question-definitions).
* `options`: A constant `MAP<STRING, STRING>` expression. Set `version` to `'2.0'`.

### <a id="input-content-parts" /> State content parts

In version 2.0, each content part is an object with a `type` field and the corresponding content field:

| Type    | Content field | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text`  | `text`        | A nonblank string.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `json`  | `data`        | A JSON object or array.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `image` | `file`        | An external `FILE` value referencing a PNG or JPEG image in a Unity Catalog volume. Values stored in `FILE MANAGED` columns are not supported. Each row’s `state` can contain up to five images. Each image can be up to 4 MiB, with a resolution up to 1,568 × 1,568 pixels (or an equivalent pixel count). For regional availability and compute requirements, see [Requirements](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_decide.md#requirements). |

The following examples construct the `VARIANT` value to pass as `state`.

For a text input, use a `text` part:

```sql
SELECT parse_json('[{
  "type": "text",
  "text": "The ceramic mug arrived with a broken handle."
}]') AS state;
```

For structured data, use a `json` part with an object or array in `data`. This input contains one of each:

```sql
SELECT parse_json('[
  {
    "type": "json",
    "data": {"product": "ceramic mug", "issue": "broken handle"}
  },
  {
    "type": "json",
    "data": [{"rating": 1}, {"rating": 2}]
  }
]') AS state;
```

For an image input, build the part in SQL to preserve the `FILE` value. A JSON string containing a file path does not create a `FILE` value:

```sql
SELECT to_variant_object(array(
  to_variant_object(named_struct(
    'type', 'image',
    'file', file
  ))
)) AS state
FROM read_files(
  '/Volumes/main/demo/images/candidates/',
  format => 'file',
  fileNamePattern => '*.{jpg,jpeg,png,JPG,JPEG,PNG}'
);
```

You can combine content types in one input array. See [Evaluate images from a volume](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_decide.md#evaluate-images-from-a-volume) for a complete call that combines text, JSON, and an image.

## <a id="question-definitions" /> Question definitions

Each question definition requires `type` and `instructions`, plus `criteria` when required by the question type. Required fields cannot be `null`. Other fields are not supported.

* `type`: One of `noul`, `choice`, or `score`.
* `instructions`: A nonblank string containing instructions for evaluating the input. This field is required even when `criteria` is provided.
* `criteria`: The descriptions that define how to answer. The required shape depends on `type`.

### <a id="noul-questions" /> Noul questions

Use `noul` to estimate the likelihood that a question is true. The result is a number from 0 to 1.

The optional `criteria` object can contain `true` and `false` keys to describe those outcomes. Each description must be a nonblank string. Omit `criteria` when you do not need these descriptions. If supplied, `criteria` must be an object and cannot be `null`.

```json
{
  "needs_escalation": {
    "type": "noul",
    "instructions": "Does this ticket need immediate escalation?",
    "criteria": {
      "true": "An active service outage blocks the customer from working.",
      "false": "The customer can continue working or has a workaround."
    }
  }
}
```

### <a id="choice-questions" /> Choice questions

Use `choice` to select one label from a set of named criteria.

The required `criteria` object maps 1 to 255 nonblank labels to descriptions. Each description must be a nonblank string.

```json
{
  "team": {
    "type": "choice",
    "instructions": "Which team should handle this ticket?",
    "criteria": {
      "shipping": "Delivery or shipment issues",
      "billing": "Payment or invoice issues",
      "technical_support": "Product technical problems"
    }
  }
}
```

### <a id="score-questions" /> Score questions

Use `score` to evaluate the input against an ordered scale.

The required `criteria` array contains 2 to 10 unique descriptions, ordered from lowest to highest. Each description must be a nonblank string. The first criterion has index `0`, the next has index `1`, and so on.

The result is the probability-weighted average of these indices. It can be fractional and ranges from `0` to the number of criteria minus one. For example, probabilities of `0.1`, `0.3`, and `0.6` across three criteria produce a score of `1.5`.

```json
{
  "urgency": {
    "type": "score",
    "instructions": "How urgent is this ticket?",
    "criteria": [
      "Routine request with no time pressure",
      "Time-sensitive issue with a workaround",
      "Critical issue that blocks the customer"
    ]
  }
}
```

## Returns

Returns a `VARIANT` with the fields `response`, `metadata`, and `error_message`. The `response` field contains an `answers` object with one entry per question. Question IDs exactly match those provided in the `questions` parameter. Each answer includes a `type` field that matches the question type: `noul`, `choice`, or `score`. The following examples show the `response` field for each question type:

* **Noul questions**: A `probability` from 0 to 1 estimating the likelihood that the question is true.

  ```json
  {
    "answers": {
      "needs_escalation": {
        "type": "noul",
        "probability": 0.1
      }
    }
  }
  ```

* **Choice questions**: A `choice` containing the label with the highest probability and a `probabilities` object mapping every label to its probability. `confidence` is a number from 0 to 1 indicating how well the input supports the assessment. The `probabilities` values sum to 1. Label names exactly match those provided in `criteria`.

  ```json
  {
    "answers": {
      "team": {
        "type": "choice",
        "choice": "shipping",
        "probabilities": {
          "shipping": 0.8,
          "billing": 0.1,
          "technical_support": 0.1
        },
        "confidence": 0.9
      }
    }
  }
  ```

* **Score questions**: A `score` containing the probability-weighted average of the criterion indices, a `legend` mapping string indices (such as `"0"`) to the original criterion descriptions, and a `probabilities` object mapping those indices to probabilities. `confidence` is a number from 0 to 1 indicating how well the input supports the assessment. The `probabilities` values sum to 1.

  ```json
  {
    "answers": {
      "urgency": {
        "type": "score",
        "score": 1.5,
        "legend": {
          "0": "Routine request with no time pressure",
          "1": "Time-sensitive issue with a workaround",
          "2": "Critical issue that blocks the customer"
        },
        "probabilities": {
          "0": 0.1,
          "1": 0.3,
          "2": 0.6
        },
        "confidence": 0.8
      }
    }
  }
  ```

On success, `metadata.version` identifies the function version used and `error_message` is `null`.

On failure, `response` is `null` and `error_message` describes the failure. Invalid argument types or nonconstant question definitions can also cause query errors.

## Examples

The following examples show how to evaluate structured data and images. Generated answers can vary between calls.

### <a id="evaluate-multiple-question-types" /> Evaluate multiple question types

This example evaluates a product listing for its category, use of recycled materials, and suitability for hiking in rainy weather:

```sql
SELECT ai_decide(
  state => parse_json('[{
    "type": "json",
    "data": {
      "name": "TrailShell jacket",
      "description": "Lightweight waterproof hiking jacket made from recycled polyester. Packs into its own pocket."
    }
  }]'),
  questions => parse_json('{
    "category": {
      "type": "choice",
      "instructions": "Which product category best fits this item?",
      "criteria": {
        "outerwear": "Jackets, coats, and other protective outer layers",
        "footwear": "Shoes, boots, and sandals",
        "accessories": "Bags, hats, and other accessories"
      }
    },
    "recycled_materials": {
      "type": "noul",
      "instructions": "Does the listing state that the product uses recycled materials?"
    },
    "hiking_suitability": {
      "type": "score",
      "instructions": "How suitable is this product for hiking in rainy weather?",
      "criteria": [
        "Not suitable for outdoor use in rain",
        "Offers some protection from rain",
        "Designed for hiking with waterproof protection"
      ]
    }
  }'),
  options => map('version', '2.0')
) AS decision;
```

Example response:

```json
{
  "response": {
    "answers": {
      "category": {
        "type": "choice",
        "choice": "outerwear",
        "probabilities": { "outerwear": 0.95, "footwear": 0.01, "accessories": 0.04 },
        "confidence": 0.95
      },
      "recycled_materials": { "type": "noul", "probability": 0.98 },
      "hiking_suitability": {
        "type": "score",
        "score": 1.8,
        "legend": {
          "0": "Not suitable for outdoor use in rain",
          "1": "Offers some protection from rain",
          "2": "Designed for hiking with waterproof protection"
        },
        "probabilities": { "0": 0.05, "1": 0.1, "2": 0.85 },
        "confidence": 0.9
      }
    }
  },
  "metadata": { "version": "2.0" },
  "error_message": null
}
```

### <a id="evaluate-images-from-a-volume" /> Evaluate images from a volume

This example checks each product photo for visible damage. The text part identifies the task, the JSON part supplies product context, and the image part supplies the `FILE` value returned by `read_files`.

For parts with different fields, convert each part to `VARIANT` with [`to_variant_object`](https://docs.databricks.com/aws/en/sql/language-manual/functions/to_variant_object.md) before combining them in an array. Convert the array to `VARIANT` for the `state` argument.

```sql
SELECT
  path,
  ai_decide(
    state => to_variant_object(array(
      to_variant_object(named_struct(
        'type', 'text',
        'text', 'Inspect the product in this photo. Ignore shadows and damage to the packaging.'
      )),
      to_variant_object(named_struct(
        'type', 'json',
        'data', named_struct('product', 'ceramic mug')
      )),
      to_variant_object(named_struct(
        'type', 'image',
        'file', file
      ))
    )),
    questions => parse_json('{
      "damaged": {
        "type": "noul",
        "instructions": "Does the mug have visible damage?",
        "criteria": {
          "true": "The mug has a crack, chip, or broken handle.",
          "false": "The mug is intact; only shadows or packaging damage are visible."
        }
      }
    }'),
    options => map('version', '2.0')
  ) AS decision
FROM read_files(
  '/Volumes/main/demo/images/candidates/',
  format => 'file',
  fileNamePattern => '*.{jpg,jpeg,png,JPG,JPEG,PNG}'
);
```

## Related functions

* [`ai_classify` function](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_classify.md)
* [`ai_extract` function](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_extract.md)
* [`ai_query` function](https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_query.md)
* [Transform unstructured data using AI Functions](https://docs.databricks.com/aws/en/large-language-models/ai-functions.md)
````

