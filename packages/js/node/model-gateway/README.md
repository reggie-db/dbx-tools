# @dbx-tools/model-gateway

Serve Databricks models through a standalone HTTP proxy for OpenAI- and Anthropic-compatible clients. The gateway uses `@dbx-tools/model-runtime` for model discovery, routing, and failover.

## Start the proxy

```sh
dbx model-gateway --profile MY-PROFILE
```

The proxy uses the configured Databricks profile for outbound model calls. Clients authenticate to the proxy with its gateway bearer token; retrieve it with `dbx model-gateway token`. Keep the listener bound to loopback unless remote clients need access.

## Use the runtime without an HTTP listener

For in-process calls from applications such as Mastra, use [`@dbx-tools/model-runtime`](../model-runtime) instead. The runtime does not start a proxy or require AppKit.

## AI Decide sessions and subagents

`ai-decide-*` requests reuse one routing decision according to `aiDecideAffinity` (`session`, `turn` or `request`). The session comes from `x-dbx-tools-session-id`, `x-claude-code-session-id`, `session-id`, `session_id`, Codex turn metadata, `x-mastra-thread-id`, or the request body. A subagent is a request whose `x-claude-code-agent-id` or `thread-id` differs from that session id. A lead whose thread id equals its session id, and a client that sends neither header, is not a subagent.

`aiDecideSubagentScope` selects which records a subagent uses:

| Value             | Affinity, replans and decisions         | Upgrades                                               |
| ----------------- | --------------------------------------- | ------------------------------------------------------ |
| `agent` (default) | Separate for the lead and each subagent | Apply only to the lead or subagent that requested them |
| `session`         | Shared by the lead and every subagent   | Apply to the whole session                             |

`agent` scope adds at least one routing call per new subagent, and a subagent that moves to another model cannot reuse the lead's prompt cache. Set `session` to keep every subagent on the lead's model.

Codex auto-review (`guardian_review`) requests carry the lead's `session-id` and their own `thread-id` (observed with Codex 0.175.0), so they are subagents: they get their own routing under `agent` scope and share the lead's under `session` scope.

Under either scope, AI Decide is told when a request comes from a subagent, and the decision record has `subagent: true`. When a task arrives as encrypted agent messages, the gateway offers only models that have been probed to read them. AI Decide is told it has not seen the task, and the record has `unreadableAgentMessages: true`.

### Records and upgrades

| Route                                            | Purpose                                              |
| ------------------------------------------------ | ---------------------------------------------------- |
| `GET /v1/ai-decide/decisions/:decisionId`        | One decision record                                  |
| `GET /v1/ai-decide/sessions/:sessionId`          | Affinity, upgrade and recent decisions for a session |
| `POST /v1/ai-decide/sessions/:sessionId/upgrade` | Require a stronger model on the next routed request  |

Under `agent` scope, add `?agent=<id>` to the session and upgrade routes to address a subagent; without it they address the lead. Routed responses name the ids in `x-dbx-tools-ai-decide-session` and `x-dbx-tools-ai-decide-agent`.
