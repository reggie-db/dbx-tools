---
id: doc-371
title: OpenCode measurement - responses-spike.json
type: other
created_date: '2026-12-11T22:58:02Z'
updated_date: '2026-12-11T22:58:03Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/responses-spike.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `bd46b784b394f43a9771174dab95afc33eb6f29324105302508e3fd651c9f434`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T20:06:49.188Z",
  "results": [
    {
      "model": "system.ai.gpt-5-4-nano",
      "status": 200,
      "latencyMs": 1785.5333340000002,
      "firstByteMs": 1780.8948750000004,
      "streaming": false,
      "body": {
        "frequency_penalty": 0,
        "input_transformations": [],
        "model": "system.ai.gpt-5-4-nano",
        "access_programs": null,
        "service_tier": "default",
        "top_p": 0.98,
        "image": {
          "context_compression": "disabled"
        },
        "completed_at": 1797019601,
        "background": false,
        "usage": {
          "input_tokens_details": {
            "cache_write_tokens": 0,
            "cache_write_tokens_details": {
              "ttl_12h_tokens": 0,
              "ttl_30m_tokens": 0
            },
            "cached_tokens": 0
          },
          "input_tokens": 13,
          "output_tokens_details": {
            "reasoning_tokens": 0
          },
          "total_tokens": 21,
          "output_tokens": 8
        },
        "tool_choice": "auto",
        "max_output_tokens": 256,
        "presence_penalty": 0,
        "parallel_tool_calls": true,
        "temperature": 1,
        "tools": [],
        "store": false,
        "text": {
          "format": {
            "type": "text"
          },
          "verbosity": "medium"
        },
        "moderation": null,
        "top_logprobs": 0,
        "object": "response",
        "max_tool_calls": null,
        "reasoning": {
          "context": "current_turn",
          "effort": "none",
          "mode": "standard",
          "summary": null
        },
        "tool_usage": {
          "image_gen": {
            "input_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "input_tokens": 0,
            "output_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "total_tokens": 0,
            "output_tokens": 0
          },
          "web_search": {
            "num_requests": 0
          }
        },
        "id": "resp_08a52bf3d8712d76016b1c57d0487c87d29f656099bc736a23",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797019600,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "phase": "final_answer",
            "id": "msg_08a52bf3d8712d76016b1c57d0876887d29fa476899210ff45",
            "status": "completed",
            "content": [
              {
                "annotations": [],
                "logprobs": [],
                "text": "RESPONSES_OK",
                "type": "output_text"
              }
            ],
            "type": "message"
          }
        ],
        "billing": {
          "payer": "developer"
        },
        "previous_response_id": null,
        "safety_identifier": "org_7474652124440999",
        "user": null,
        "truncation": "disabled",
        "prompt_cache_key": null
      }
    },
    {
      "model": "system.ai.gpt-5-4-nano",
      "status": 200,
      "latencyMs": 960.8028749999994,
      "firstByteMs": 890.1766249999991,
      "streaming": true,
      "body": {
        "eventTypes": [
          "response.created",
          "response.in_progress",
          "response.output_item.added",
          "response.content_part.added",
          "response.output_text.delta",
          "response.output_text.done",
          "response.content_part.done",
          "response.output_item.done",
          "response.completed"
        ],
        "completed": {
          "input_transformations": [],
          "id": "resp_0201a5022175749c016b1c57d229ec87d2a390fba6274394ce",
          "object": "response",
          "created_at": 1797019602,
          "completed_at": 1797019602,
          "status": "completed",
          "background": false,
          "frequency_penalty": 0,
          "presence_penalty": 0,
          "moderation": null,
          "model": "system.ai.gpt-5-4-nano",
          "access_programs": null,
          "previous_response_id": null,
          "instructions": null,
          "output": [
            {
              "type": "message",
              "id": "msg_0201a5022175749c016b1c57d2571887d2a075de26538faa8a",
              "role": "assistant",
              "status": "completed",
              "content": [
                {
                  "type": "output_text",
                  "text": "STREAM_OK",
                  "annotations": [],
                  "logprobs": []
                }
              ],
              "phase": "final_answer"
            }
          ],
          "error": null,
          "incomplete_details": null,
          "tools": [],
          "tool_choice": "auto",
          "parallel_tool_calls": true,
          "prompt_cache_key": null,
          "prompt_cache_retention": "in_memory",
          "text": {
            "format": {
              "type": "text"
            },
            "verbosity": "medium"
          },
          "top_p": 0.98,
          "top_logprobs": 0,
          "temperature": 1,
          "reasoning": {
            "context": "current_turn",
            "effort": "none",
            "summary": null,
            "mode": "standard"
          },
          "user": null,
          "usage": {
            "input_tokens": 11,
            "input_tokens_details": {
              "cached_tokens": 0,
              "cache_write_tokens": 0,
              "cache_write_tokens_details": {
                "ttl_30m_tokens": 0,
                "ttl_12h_tokens": 0
              }
            },
            "output_tokens": 6,
            "output_tokens_details": {
              "reasoning_tokens": 0
            },
            "total_tokens": 17
          },
          "tool_usage": {
            "image_gen": {
              "input_tokens": 0,
              "output_tokens": 0,
              "total_tokens": 0,
              "input_tokens_details": {
                "text_tokens": 0,
                "image_tokens": 0
              },
              "output_tokens_details": {
                "image_tokens": 0,
                "text_tokens": 0
              }
            },
            "web_search": {
              "num_requests": 0
            }
          },
          "safety_identifier": "org_7474652124440999",
          "store": false,
          "metadata": {},
          "max_output_tokens": 256,
          "max_tool_calls": null,
          "service_tier": "default",
          "truncation": "disabled",
          "image": {
            "context_compression": "disabled"
          }
        },
        "errors": []
      }
    },
    {
      "model": "system.ai.gpt-5-4-nano",
      "status": 200,
      "latencyMs": 782.4476669999995,
      "firstByteMs": 782.4069589999999,
      "streaming": false,
      "body": {
        "frequency_penalty": 0,
        "input_transformations": [],
        "model": "system.ai.gpt-5-4-nano",
        "access_programs": null,
        "service_tier": "default",
        "top_p": 0.98,
        "image": {
          "context_compression": "disabled"
        },
        "completed_at": 1797019603,
        "background": false,
        "usage": {
          "input_tokens_details": {
            "cache_write_tokens": 0,
            "cache_write_tokens_details": {
              "ttl_12h_tokens": 0,
              "ttl_30m_tokens": 0
            },
            "cached_tokens": 0
          },
          "input_tokens": 46,
          "output_tokens_details": {
            "reasoning_tokens": 0
          },
          "total_tokens": 65,
          "output_tokens": 19
        },
        "tool_choice": {
          "name": "echo",
          "type": "function"
        },
        "max_output_tokens": 256,
        "presence_penalty": 0,
        "parallel_tool_calls": true,
        "temperature": 1,
        "tools": [
          {
            "name": "echo",
            "strict": true,
            "description": "Echo a value.",
            "output_schema": null,
            "type": "function",
            "parameters": {
              "additionalProperties": false,
              "properties": {
                "value": {
                  "type": "string"
                }
              },
              "required": [
                "value"
              ],
              "type": "object"
            }
          }
        ],
        "store": false,
        "text": {
          "format": {
            "type": "text"
          },
          "verbosity": "medium"
        },
        "moderation": null,
        "top_logprobs": 0,
        "object": "response",
        "max_tool_calls": null,
        "reasoning": {
          "context": "current_turn",
          "effort": "none",
          "mode": "standard",
          "summary": null
        },
        "tool_usage": {
          "image_gen": {
            "input_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "input_tokens": 0,
            "output_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "total_tokens": 0,
            "output_tokens": 0
          },
          "web_search": {
            "num_requests": 0
          }
        },
        "id": "resp_08b1269ccd244cf5016b1c57d2d31087d280eff6d3354e9c03",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797019602,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "name": "echo",
            "id": "fc_08b1269ccd244cf5016b1c57d2fb5487d2b76fe1121d0c75b0",
            "status": "completed",
            "type": "function_call",
            "call_id": "call_8508670409ab45fc8bb84170d2caf12e",
            "arguments": "{\"value\":\"TOOL_OK\"}"
          }
        ],
        "billing": {
          "payer": "developer"
        },
        "previous_response_id": null,
        "safety_identifier": "org_7474652124440999",
        "user": null,
        "truncation": "disabled",
        "prompt_cache_key": null
      }
    },
    {
      "model": "system.ai.gpt-5-4-nano",
      "status": 200,
      "latencyMs": 580.0929999999998,
      "firstByteMs": 580.046292,
      "streaming": false,
      "body": {
        "frequency_penalty": 0,
        "input_transformations": [],
        "model": "system.ai.gpt-5-4-nano",
        "access_programs": null,
        "service_tier": "default",
        "top_p": 0.98,
        "image": {
          "context_compression": "disabled"
        },
        "completed_at": 1797019603,
        "background": false,
        "usage": {
          "input_tokens_details": {
            "cache_write_tokens": 0,
            "cache_write_tokens_details": {
              "ttl_12h_tokens": 0,
              "ttl_30m_tokens": 0
            },
            "cached_tokens": 0
          },
          "input_tokens": 98,
          "output_tokens_details": {
            "reasoning_tokens": 0
          },
          "total_tokens": 105,
          "output_tokens": 7
        },
        "tool_choice": "none",
        "max_output_tokens": 256,
        "presence_penalty": 0,
        "parallel_tool_calls": true,
        "temperature": 1,
        "tools": [
          {
            "name": "echo",
            "strict": true,
            "description": "Echo a value.",
            "output_schema": null,
            "type": "function",
            "parameters": {
              "additionalProperties": false,
              "properties": {
                "value": {
                  "type": "string"
                }
              },
              "required": [
                "value"
              ],
              "type": "object"
            }
          }
        ],
        "store": false,
        "text": {
          "format": {
            "type": "text"
          },
          "verbosity": "medium"
        },
        "moderation": null,
        "top_logprobs": 0,
        "object": "response",
        "max_tool_calls": null,
        "reasoning": {
          "context": "current_turn",
          "effort": "none",
          "mode": "standard",
          "summary": null
        },
        "tool_usage": {
          "image_gen": {
            "input_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "input_tokens": 0,
            "output_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "total_tokens": 0,
            "output_tokens": 0
          },
          "web_search": {
            "num_requests": 0
          }
        },
        "id": "resp_08b1269ccd244cf5016b1c57d378a887d286bbe073ed158aa6",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797019603,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "phase": "final_answer",
            "id": "msg_08b1269ccd244cf5016b1c57d39c6887d28db7c5eef233b8d0",
            "status": "completed",
            "content": [
              {
                "annotations": [],
                "logprobs": [],
                "text": "TOOL_OK",
                "type": "output_text"
              }
            ],
            "type": "message"
          }
        ],
        "billing": {
          "payer": "developer"
        },
        "previous_response_id": null,
        "safety_identifier": "org_7474652124440999",
        "user": null,
        "truncation": "disabled",
        "prompt_cache_key": null
      }
    },
    {
      "model": "system.ai.claude-haiku-4-5",
      "status": 200,
      "latencyMs": 821.5734169999996,
      "firstByteMs": 799.9097499999998,
      "streaming": false,
      "body": {
        "model": "system.ai.claude-haiku-4-5",
        "top_p": null,
        "usage": {
          "input_tokens": 660,
          "output_tokens": 7,
          "total_tokens": 667,
          "input_tokens_details": {
            "cached_tokens": 0,
            "cache_write_tokens": 0
          }
        },
        "max_output_tokens": 256,
        "parallel_tool_calls": false,
        "temperature": null,
        "tools": [
          {
            "type": "function",
            "name": "echo",
            "description": "Echo a value.",
            "parameters": {
              "type": "object",
              "properties": {
                "value": {
                  "type": "string"
                }
              },
              "required": [
                "value"
              ],
              "additionalProperties": false
            }
          }
        ],
        "store": false,
        "object": "response",
        "reasoning": null,
        "id": "resp_0a264b3515914096a9f2445d7031b9d1",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797019604,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "id": "msg_b5d0190a8c3f4ff0b8592c306bcf2304",
            "status": "completed",
            "content": [
              {
                "type": "output_text",
                "text": "TOOL_OK",
                "annotations": []
              }
            ],
            "type": "message"
          }
        ],
        "safety_identifier": null,
        "user": null,
        "truncation": "disabled"
      }
    },
    {
      "model": "system.ai.claude-haiku-4-5",
      "status": 200,
      "latencyMs": 1307.684874999999,
      "firstByteMs": 1307.6214170000003,
      "streaming": false,
      "body": {
        "model": "system.ai.claude-haiku-4-5",
        "top_p": null,
        "usage": {
          "input_tokens": 14,
          "output_tokens": 7,
          "total_tokens": 21,
          "input_tokens_details": {
            "cached_tokens": 0,
            "cache_write_tokens": 0
          }
        },
        "max_output_tokens": 256,
        "parallel_tool_calls": false,
        "temperature": null,
        "tools": [],
        "store": false,
        "object": "response",
        "reasoning": null,
        "id": "resp_788ea4b2f5a3437bb00533f51c2631f1",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797019605,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "id": "msg_2b625812ef72485e89fa486dee575128",
            "status": "completed",
            "content": [
              {
                "type": "output_text",
                "text": "RESPONSES_OK",
                "annotations": []
              }
            ],
            "type": "message"
          }
        ],
        "safety_identifier": null,
        "user": null,
        "truncation": "disabled"
      }
    },
    {
      "model": "system.ai.claude-haiku-4-5",
      "status": 200,
      "latencyMs": 1032.6375000000007,
      "firstByteMs": 1032.4539160000004,
      "streaming": true,
      "body": {
        "eventTypes": [
          "response.created",
          "response.in_progress",
          "response.output_item.added",
          "response.content_part.added",
          "response.output_text.delta",
          "response.output_text.done",
          "response.content_part.done",
          "response.output_item.done",
          "response.completed"
        ],
        "completed": {
          "model": "system.ai.claude-haiku-4-5",
          "top_p": null,
          "usage": {
            "input_tokens": 14,
            "output_tokens": 7,
            "total_tokens": 21,
            "input_tokens_details": {
              "cached_tokens": 0,
              "cache_write_tokens": 0
            }
          },
          "max_output_tokens": 256,
          "parallel_tool_calls": false,
          "temperature": null,
          "tools": [],
          "store": false,
          "object": "response",
          "reasoning": null,
          "id": "resp_0a3867d4cf81493d902953ce379700d4",
          "error": null,
          "status": "completed",
          "metadata": {},
          "created_at": 1797019606,
          "incomplete_details": null,
          "instructions": null,
          "output": [
            {
              "role": "assistant",
              "id": "msg_10bfd2900d8e49039f9b647dead0e498",
              "status": "completed",
              "content": [
                {
                  "type": "output_text",
                  "text": "STREAM_OK",
                  "annotations": []
                }
              ],
              "type": "message"
            }
          ],
          "safety_identifier": null,
          "user": null,
          "truncation": "disabled"
        },
        "errors": []
      }
    },
    {
      "model": "system.ai.claude-haiku-4-5",
      "status": 200,
      "latencyMs": 591.8544170000005,
      "firstByteMs": 587.8055000000004,
      "streaming": false,
      "body": {
        "model": "system.ai.claude-haiku-4-5",
        "top_p": null,
        "usage": {
          "input_tokens": 663,
          "output_tokens": 36,
          "total_tokens": 699,
          "input_tokens_details": {
            "cached_tokens": 0,
            "cache_write_tokens": 0
          }
        },
        "max_output_tokens": 256,
        "parallel_tool_calls": false,
        "temperature": null,
        "tools": [
          {
            "type": "function",
            "name": "echo",
            "description": "Echo a value.",
            "parameters": {
              "type": "object",
              "properties": {
                "value": {
                  "type": "string"
                }
              },
              "required": [
                "value"
              ],
              "additionalProperties": false
            }
          }
        ],
        "store": false,
        "object": "response",
        "reasoning": null,
        "id": "resp_b983ee35f59c4861a387c445b77f3ccb",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797019607,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "name": "echo",
            "id": "fc_a9cf368481424e9f82ca00e904e49491",
            "status": "completed",
            "type": "function_call",
            "encrypted_function_args": [],
            "call_id": "toolu_bdrk_01BLhLXZxtjobtQU4pZxQx3z",
            "arguments": "{\"value\":\"TOOL_OK\"}"
          }
        ],
        "safety_identifier": null,
        "user": null,
        "truncation": "disabled"
      }
    },
    {
      "model": "system.ai.claude-haiku-4-5",
      "status": 200,
      "latencyMs": 942.8383750000012,
      "firstByteMs": 934.7935830000006,
      "streaming": false,
      "body": {
        "model": "system.ai.claude-haiku-4-5",
        "top_p": null,
        "usage": {
          "input_tokens": 660,
          "output_tokens": 7,
          "total_tokens": 667,
          "input_tokens_details": {
            "cached_tokens": 0,
            "cache_write_tokens": 0
          }
        },
        "max_output_tokens": 256,
        "parallel_tool_calls": false,
        "temperature": null,
        "tools": [
          {
            "type": "function",
            "name": "echo",
            "description": "Echo a value.",
            "parameters": {
              "type": "object",
              "properties": {
                "value": {
                  "type": "string"
                }
              },
              "required": [
                "value"
              ],
              "additionalProperties": false
            }
          }
        ],
        "store": false,
        "object": "response",
        "reasoning": null,
        "id": "resp_f5c1d8e96a5e4f268998f0dee232fc4e",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797019608,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "id": "msg_548bc07ac185418e96e9c6e8b21475c0",
            "status": "completed",
            "content": [
              {
                "type": "output_text",
                "text": "TOOL_OK",
                "annotations": []
              }
            ],
            "type": "message"
          }
        ],
        "safety_identifier": null,
        "user": null,
        "truncation": "disabled"
      }
    },
    {
      "model": "system.ai.gpt-5-4-nano",
      "status": 200,
      "latencyMs": 895.8872079999983,
      "firstByteMs": 874.4447079999991,
      "streaming": false,
      "body": {
        "frequency_penalty": 0,
        "input_transformations": [],
        "model": "system.ai.gpt-5-4-nano",
        "access_programs": null,
        "service_tier": "default",
        "top_p": 0.98,
        "image": {
          "context_compression": "disabled"
        },
        "completed_at": 1797019609,
        "background": false,
        "usage": {
          "input_tokens_details": {
            "cache_write_tokens": 0,
            "cache_write_tokens_details": {
              "ttl_12h_tokens": 0,
              "ttl_30m_tokens": 0
            },
            "cached_tokens": 0
          },
          "input_tokens": 98,
          "output_tokens_details": {
            "reasoning_tokens": 0
          },
          "total_tokens": 105,
          "output_tokens": 7
        },
        "tool_choice": "none",
        "max_output_tokens": 256,
        "presence_penalty": 0,
        "parallel_tool_calls": true,
        "temperature": 1,
        "tools": [
          {
            "name": "echo",
            "strict": true,
            "description": "Echo a value.",
            "output_schema": null,
            "type": "function",
            "parameters": {
              "additionalProperties": false,
              "properties": {
                "value": {
                  "type": "string"
                }
              },
              "required": [
                "value"
              ],
              "type": "object"
            }
          }
        ],
        "store": false,
        "text": {
          "format": {
            "type": "text"
          },
          "verbosity": "medium"
        },
        "moderation": null,
        "top_logprobs": 0,
        "object": "response",
        "max_tool_calls": null,
        "reasoning": {
          "context": "current_turn",
          "effort": "none",
          "mode": "standard",
          "summary": null
        },
        "tool_usage": {
          "image_gen": {
            "input_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "input_tokens": 0,
            "output_tokens_details": {
              "image_tokens": 0,
              "text_tokens": 0
            },
            "total_tokens": 0,
            "output_tokens": 0
          },
          "web_search": {
            "num_requests": 0
          }
        },
        "id": "resp_03dd59e653a5da43016b1c57d8d88887d288babb42ff9aa451",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797019609,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "phase": "final_answer",
            "id": "msg_03dd59e653a5da43016b1c57d9132487d28ea78dc3dd7686b9",
            "status": "completed",
            "content": [
              {
                "annotations": [],
                "logprobs": [],
                "text": "TOOL_OK",
                "type": "output_text"
              }
            ],
            "type": "message"
          }
        ],
        "billing": {
          "payer": "developer"
        },
        "previous_response_id": null,
        "safety_identifier": "org_7474652124440999",
        "user": null,
        "truncation": "disabled",
        "prompt_cache_key": null
      }
    }
  ]
}
````

