---
id: doc-376
title: Historical routing experiment - model-routing-lab - results - benchmark.json
type: other
created_date: '2026-12-11T22:58:09Z'
updated_date: '2026-12-11T22:58:09Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/model-routing-lab/results/benchmark.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `7c8fa91e123dcbb0bfd80f38cc547f47a50a4eb50b3c26ada1a3dd065505eb1c`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "recordedAt": "2026-12-11T06:12:05.743Z",
  "profile": "DEFAULT",
  "catalogUpdatedAt": "2026-12-10T22:53:54.173657Z",
  "calls": 26,
  "callBudget": 36,
  "methodology": {
    "repetitions": 5,
    "inputTokensScenario": 8000,
    "outputTokensScenario": 2048,
    "topologyComparison": "Same final candidate menu. Two-call shape adds a difficulty call but does not reproduce existing class pruning.",
    "tokenCounts": "Context sweeps change occupancy metadata locally; million-token inference was not executed.",
    "spend": "Catalog estimates only. ai_decide billing and realized quality/savings were not measured."
  },
  "topologyStats": [
    {
      "name": "compact-one-call",
      "runs": 5,
      "minMs": 357.8959589999995,
      "medianMs": 416.7701670000006,
      "maxMs": 734.9347089999992,
      "bytes": 2946
    },
    {
      "name": "full-metadata-one-call",
      "runs": 5,
      "minMs": 1067.4701249999998,
      "medianMs": 1269.8884170000001,
      "maxMs": 1958.3803750000006,
      "bytes": 59507
    },
    {
      "name": "two-call-shape",
      "runs": 5,
      "minMs": 656.3018749999992,
      "medianMs": 826.189792000001,
      "maxMs": 923.4172920000001,
      "bytes": 3262
    }
  ],
  "samples": [
    {
      "name": "compact-one-call",
      "ms": 357.8959589999995,
      "bytes": 2946,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "full-metadata-one-call",
      "ms": 1269.8884170000001,
      "bytes": 59507,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_1",
              "probabilities": {
                "model_1": 0.51,
                "model_2": 0.48,
                "model_3": 0.01
              },
              "confidence": 0.27
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "two-call-shape",
      "ms": 873.4920000000002,
      "bytes": 3262,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "full-metadata-one-call",
      "ms": 1067.4701249999998,
      "bytes": 59507,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_1",
              "probabilities": {
                "model_1": 0.51,
                "model_2": 0.48,
                "model_3": 0.01
              },
              "confidence": 0.27
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "two-call-shape",
      "ms": 656.3018749999992,
      "bytes": 3262,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "compact-one-call",
      "ms": 474.5171250000003,
      "bytes": 2946,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "two-call-shape",
      "ms": 923.4172920000001,
      "bytes": 3262,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "compact-one-call",
      "ms": 416.7701670000006,
      "bytes": 2946,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "full-metadata-one-call",
      "ms": 1958.3803750000006,
      "bytes": 59507,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_1",
              "probabilities": {
                "model_1": 0.51,
                "model_2": 0.48,
                "model_3": 0.01
              },
              "confidence": 0.27
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "compact-one-call",
      "ms": 734.9347089999992,
      "bytes": 2946,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "full-metadata-one-call",
      "ms": 1868.9876670000012,
      "bytes": 59507,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_1",
              "probabilities": {
                "model_1": 0.51,
                "model_2": 0.48,
                "model_3": 0.01
              },
              "confidence": 0.27
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "two-call-shape",
      "ms": 762.4967919999981,
      "bytes": 3262,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "full-metadata-one-call",
      "ms": 1081.7987079999984,
      "bytes": 59507,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_1",
              "probabilities": {
                "model_1": 0.51,
                "model_2": 0.48,
                "model_3": 0.01
              },
              "confidence": 0.27
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "two-call-shape",
      "ms": 826.189792000001,
      "bytes": 3262,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "compact-one-call",
      "ms": 365.6198750000003,
      "bytes": 2946,
      "result": {
        "response": {
          "answers": {
            "model": {
              "type": "choice",
              "choice": "model_2",
              "probabilities": {
                "model_1": 0.1,
                "model_2": 0.82,
                "model_3": 0.08
              },
              "confidence": 0.73
            }
          }
        },
        "metadata": {
          "version": "1.0"
        }
      }
    },
    {
      "name": "code-saver-rename",
      "ms": 453.0470000000023,
      "bytes": 2000,
      "result": {
        "id": "databricks-claude-sonnet-4-6",
        "confidence": 0.69,
        "quote": {
          "shortUsd": 0.05472,
          "longUsd": 0.05472
        }
      }
    },
    {
      "name": "code-balanced-rename",
      "ms": 368.82987499999945,
      "bytes": 1981,
      "result": {
        "id": "databricks-claude-sonnet-4-6",
        "confidence": 0.75,
        "quote": {
          "shortUsd": 0.05472,
          "longUsd": 0.05472
        }
      }
    },
    {
      "name": "code-quality-rename",
      "ms": 396.3075830000016,
      "bytes": 1965,
      "result": {
        "id": "databricks-claude-sonnet-4-6",
        "confidence": 0.53,
        "quote": {
          "shortUsd": 0.05472,
          "longUsd": 0.05472
        }
      }
    },
    {
      "name": "codex-saver-rename",
      "ms": 321.56479200000103,
      "bytes": 2904,
      "result": {
        "id": "databricks-gpt-6-1-terra",
        "confidence": 0.69,
        "quote": {
          "shortUsd": 0.01824,
          "longUsd": 0.03136
        }
      }
    },
    {
      "name": "codex-balanced-rename",
      "ms": 388.73966599999767,
      "bytes": 2885,
      "result": {
        "id": "databricks-gpt-6-1-terra",
        "confidence": 0.66,
        "quote": {
          "shortUsd": 0.01824,
          "longUsd": 0.03136
        }
      }
    },
    {
      "name": "codex-quality-rename",
      "ms": 268.4721669999999,
      "bytes": 2869,
      "result": {
        "id": "databricks-gpt-6-1-terra",
        "confidence": 0.52,
        "quote": {
          "shortUsd": 0.01824,
          "longUsd": 0.03136
        }
      }
    }
  ],
  "contextSweep": [
    {
      "usedTokens": 8000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": true,
          "headroomTokens": 1035856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.001824,
            "longUsd": 0.0031353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": true,
          "headroomTokens": 1035856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.01824,
            "longUsd": 0.03136
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": true,
          "headroomTokens": 1035856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.03648,
            "longUsd": 0.06272
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": true,
          "headroomTokens": 185856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.01824,
            "longUsd": 0.01824
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 985856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.05472,
            "longUsd": 0.05472
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 985856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.0912,
            "longUsd": 0.0912
          }
        }
      ]
    },
    {
      "usedTokens": 128000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": true,
          "headroomTokens": 915856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.013824,
            "longUsd": 0.027135385600000003
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": true,
          "headroomTokens": 915856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.13824,
            "longUsd": 0.27136
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": true,
          "headroomTokens": 915856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.27648,
            "longUsd": 0.54272
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": true,
          "headroomTokens": 65856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.13824,
            "longUsd": 0.13824
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 865856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.41472,
            "longUsd": 0.41472
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 865856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.6912,
            "longUsd": 0.6912
          }
        }
      ]
    },
    {
      "usedTokens": 190000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": true,
          "headroomTokens": 853856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.020024,
            "longUsd": 0.0395353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": true,
          "headroomTokens": 853856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.20024,
            "longUsd": 0.39536
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": true,
          "headroomTokens": 853856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.40048,
            "longUsd": 0.79072
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": true,
          "headroomTokens": 3856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.20024,
            "longUsd": 0.20024
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 803856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.60072,
            "longUsd": 0.60072
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 803856,
          "reasons": [],
          "quote": {
            "shortUsd": 1.0012,
            "longUsd": 1.0012
          }
        }
      ]
    },
    {
      "usedTokens": 194000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": true,
          "headroomTokens": 849856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.020424,
            "longUsd": 0.0403353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": true,
          "headroomTokens": 849856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.20424,
            "longUsd": 0.40336
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": true,
          "headroomTokens": 849856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.40848,
            "longUsd": 0.80672
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 0.20424,
            "longUsd": 0.20424
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 799856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.61272,
            "longUsd": 0.61272
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 799856,
          "reasons": [],
          "quote": {
            "shortUsd": 1.0212,
            "longUsd": 1.0212
          }
        }
      ]
    },
    {
      "usedTokens": 200000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": true,
          "headroomTokens": 843856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.021024,
            "longUsd": 0.0415353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": true,
          "headroomTokens": 843856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.21024,
            "longUsd": 0.41536
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": true,
          "headroomTokens": 843856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.42048,
            "longUsd": 0.83072
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -6144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 0.21024,
            "longUsd": 0.21024
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 793856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.63072,
            "longUsd": 0.63072
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 793856,
          "reasons": [],
          "quote": {
            "shortUsd": 1.0512,
            "longUsd": 1.0512
          }
        }
      ]
    },
    {
      "usedTokens": 800000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": true,
          "headroomTokens": 243856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.081024,
            "longUsd": 0.1615353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": true,
          "headroomTokens": 243856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.81024,
            "longUsd": 1.61536
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": true,
          "headroomTokens": 243856,
          "reasons": [],
          "quote": {
            "shortUsd": 1.62048,
            "longUsd": 3.23072
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -606144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 0.81024,
            "longUsd": 0.81024
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 193856,
          "reasons": [],
          "quote": {
            "shortUsd": 2.43072,
            "longUsd": 2.43072
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 193856,
          "reasons": [],
          "quote": {
            "shortUsd": 4.0512,
            "longUsd": 4.0512
          }
        }
      ]
    },
    {
      "usedTokens": 915000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": true,
          "headroomTokens": 128856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.092524,
            "longUsd": 0.18453538560000002
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": true,
          "headroomTokens": 128856,
          "reasons": [],
          "quote": {
            "shortUsd": 0.92524,
            "longUsd": 1.84536
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": true,
          "headroomTokens": 128856,
          "reasons": [],
          "quote": {
            "shortUsd": 1.85048,
            "longUsd": 3.69072
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -721144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 0.92524,
            "longUsd": 0.92524
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 78856,
          "reasons": [],
          "quote": {
            "shortUsd": 2.77572,
            "longUsd": 2.77572
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 78856,
          "reasons": [],
          "quote": {
            "shortUsd": 4.6262,
            "longUsd": 4.6262
          }
        }
      ]
    },
    {
      "usedTokens": 920000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": false,
          "headroomTokens": 123856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 0.093024,
            "longUsd": 0.18553538560000002
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": false,
          "headroomTokens": 123856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 0.93024,
            "longUsd": 1.85536
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": false,
          "headroomTokens": 123856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 1.86048,
            "longUsd": 3.71072
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -726144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 0.93024,
            "longUsd": 0.93024
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 73856,
          "reasons": [],
          "quote": {
            "shortUsd": 2.79072,
            "longUsd": 2.79072
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 73856,
          "reasons": [],
          "quote": {
            "shortUsd": 4.6512,
            "longUsd": 4.6512
          }
        }
      ]
    },
    {
      "usedTokens": 950000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": false,
          "headroomTokens": 93856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 0.096024,
            "longUsd": 0.1915353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": false,
          "headroomTokens": 93856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 0.96024,
            "longUsd": 1.91536
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": false,
          "headroomTokens": 93856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 1.92048,
            "longUsd": 3.83072
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -756144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 0.96024,
            "longUsd": 0.96024
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": true,
          "headroomTokens": 43856,
          "reasons": [],
          "quote": {
            "shortUsd": 2.88072,
            "longUsd": 2.88072
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": true,
          "headroomTokens": 43856,
          "reasons": [],
          "quote": {
            "shortUsd": 4.8012,
            "longUsd": 4.8012
          }
        }
      ]
    },
    {
      "usedTokens": 994000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": false,
          "headroomTokens": 49856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 0.100424,
            "longUsd": 0.2003353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": false,
          "headroomTokens": 49856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 1.00424,
            "longUsd": 2.00336
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": false,
          "headroomTokens": 49856,
          "reasons": [
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 2.00848,
            "longUsd": 4.00672
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -800144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 1.00424,
            "longUsd": 1.00424
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": false,
          "headroomTokens": -144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 3.01272,
            "longUsd": 3.01272
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": false,
          "headroomTokens": -144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 5.0212,
            "longUsd": 5.0212
          }
        }
      ]
    },
    {
      "usedTokens": 1045000,
      "models": [
        {
          "id": "databricks-gpt-6-luna",
          "eligible": false,
          "headroomTokens": -1144,
          "reasons": [
            "Context + output + reserve exceed context limit",
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 0.105524,
            "longUsd": 0.2105353856
          }
        },
        {
          "id": "databricks-gpt-6-1-terra",
          "eligible": false,
          "headroomTokens": -1144,
          "reasons": [
            "Context + output + reserve exceed context limit",
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 1.05524,
            "longUsd": 2.10536
          }
        },
        {
          "id": "databricks-gpt-6-1-sol",
          "eligible": false,
          "headroomTokens": -1144,
          "reasons": [
            "Context + output + reserve exceed context limit",
            "Input + reserve exceed input limit"
          ],
          "quote": {
            "shortUsd": 2.11048,
            "longUsd": 4.21072
          }
        },
        {
          "id": "databricks-claude-haiku-4-5",
          "eligible": false,
          "headroomTokens": -851144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 1.05524,
            "longUsd": 1.05524
          }
        },
        {
          "id": "databricks-claude-sonnet-4-6",
          "eligible": false,
          "headroomTokens": -51144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 3.16572,
            "longUsd": 3.16572
          }
        },
        {
          "id": "databricks-claude-opus-4-6",
          "eligible": false,
          "headroomTokens": -51144,
          "reasons": [
            "Context + output + reserve exceed context limit"
          ],
          "quote": {
            "shortUsd": 5.2762,
            "longUsd": 5.2762
          }
        }
      ]
    }
  ],
  "cacheScenarios": [
    {
      "id": "databricks-gpt-6-luna",
      "cold": {
        "shortUsd": 0.013824,
        "longUsd": 0.027135385600000003
      },
      "warm90Percent": {
        "shortUsd": 0.003456,
        "longUsd": 0.0063993856
      }
    },
    {
      "id": "databricks-gpt-6-1-terra",
      "cold": {
        "shortUsd": 0.13824,
        "longUsd": 0.27136
      },
      "warm90Percent": {
        "shortUsd": 0.0288,
        "longUsd": 0.05248
      }
    },
    {
      "id": "databricks-gpt-6-1-sol",
      "cold": {
        "shortUsd": 0.27648,
        "longUsd": 0.54272
      },
      "warm90Percent": {
        "shortUsd": 0.0576,
        "longUsd": 0.10496
      }
    },
    {
      "id": "databricks-claude-haiku-4-5",
      "cold": {
        "shortUsd": 0.13824,
        "longUsd": 0.13824
      },
      "warm90Percent": {
        "shortUsd": 0.03456,
        "longUsd": 0.03456
      }
    },
    {
      "id": "databricks-claude-sonnet-4-6",
      "cold": {
        "shortUsd": 0.41472,
        "longUsd": 0.41472
      },
      "warm90Percent": {
        "shortUsd": 0.10368,
        "longUsd": 0.10368
      }
    },
    {
      "id": "databricks-claude-opus-4-6",
      "cold": {
        "shortUsd": 0.6912,
        "longUsd": 0.6912
      },
      "warm90Percent": {
        "shortUsd": 0.1728,
        "longUsd": 0.1728
      }
    }
  ]
}
````

