---
id: doc-370
title: OpenCode measurement - responses-final-spike.json
type: other
created_date: '2026-12-11T22:58:01Z'
updated_date: '2026-12-11T22:58:02Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/opencode/events/responses-final-spike.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `248fb903fef5b196046b7ecb319bbdef5f641b7a0e86ddbb83054300b38b732f`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "measuredAt": "2026-12-11T21:24:22.957Z",
  "results": [
    {
      "model": "system.ai.gpt-5-4-nano",
      "status": 200,
      "latencyMs": 958.035958,
      "firstByteMs": 955.4901659999999,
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
        "completed_at": 1797024257,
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
        "id": "resp_0aede768da28ea50016b1c6a00b5c887d29fee7b789939735a",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797024256,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "phase": "final_answer",
            "id": "msg_0aede768da28ea50016b1c6a00f5b087d2b68b399a4b47edb6",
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
      "latencyMs": 594.4612089999998,
      "firstByteMs": 546.8025420000001,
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
          "id": "resp_0cf89eb406e867d1016b1c6a018b3087d2af4e99942b938233",
          "object": "response",
          "created_at": 1797024257,
          "completed_at": 1797024257,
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
              "id": "msg_0cf89eb406e867d1016b1c6a01a80087d29944c12fc96ecc6e",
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
      "latencyMs": 739.1758749999999,
      "firstByteMs": 736.5749999999998,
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
        "completed_at": 1797024258,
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
        "id": "resp_068d785ebcdbe555016b1c6a01f92887d2b36df3a64df5921e",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797024258,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "name": "echo",
            "id": "fc_068d785ebcdbe555016b1c6a024c9887d2b84a8f3a39fb78df",
            "status": "completed",
            "type": "function_call",
            "call_id": "call_b31a342a8efd41caa45da14ab165badb",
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
      "latencyMs": 599.5779169999996,
      "firstByteMs": 596.6117499999996,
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
        "completed_at": 1797024259,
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
        "id": "resp_068d785ebcdbe555016b1c6a02a2a487d29f579ef6a154706f",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797024258,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "phase": "final_answer",
            "id": "msg_068d785ebcdbe555016b1c6a02d72087d29e07025ef5ead460",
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
      "latencyMs": 849.8715830000001,
      "firstByteMs": 843.3149160000003,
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
        "id": "resp_178ae4d819d24739b58c461d3b9eb5eb",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797024259,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "id": "msg_c7eab889882d4b259d1bf12a5ab9fa3e",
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
      "latencyMs": 766.8922080000002,
      "firstByteMs": 764.1795420000008,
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
        "id": "resp_3e888fb4671b4fbaa47d265f2dce6037",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797024260,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "id": "msg_29aba3f960314fe19f4f0ef1975fef72",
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
      "latencyMs": 526.7606669999996,
      "firstByteMs": 514.445584,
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
          "id": "resp_25c50bcbc3ac42d99c2417a85688e759",
          "error": null,
          "status": "completed",
          "metadata": {},
          "created_at": 1797024261,
          "incomplete_details": null,
          "instructions": null,
          "output": [
            {
              "role": "assistant",
              "id": "msg_ff30652855614947a8efc80dc87638f8",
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
      "latencyMs": 613.179083,
      "firstByteMs": 607.5590409999995,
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
        "id": "resp_847969af6fbc441eb38d8af20fcd1923",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797024261,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "name": "echo",
            "id": "fc_960ce1033e64418898ec1b11d5b06f2f",
            "status": "completed",
            "type": "function_call",
            "encrypted_function_args": [],
            "call_id": "toolu_bdrk_015tnbmU86qVZRhQcNr8Vpb8",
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
      "latencyMs": 556.3955410000008,
      "firstByteMs": 553.832375,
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
        "id": "resp_ea67f68b43f141ea85f58ca7155b71b7",
        "error": null,
        "status": "completed",
        "metadata": {},
        "created_at": 1797024262,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "id": "msg_807403920cff4d3aad11a5cf352847de",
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
      "latencyMs": 673.6956659999996,
      "firstByteMs": 673.6192080000001,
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
        "completed_at": 1797024262,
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
        "id": "resp_02ba509f9618af37016b1c6a069d5887d2a494aa126808dc76",
        "error": null,
        "prompt_cache_retention": "in_memory",
        "status": "completed",
        "metadata": {},
        "created_at": 1797024262,
        "incomplete_details": null,
        "instructions": null,
        "output": [
          {
            "role": "assistant",
            "phase": "final_answer",
            "id": "msg_02ba509f9618af37016b1c6a06bfb887d2847180545bf2d851",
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

