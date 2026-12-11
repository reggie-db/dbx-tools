---
id: doc-356
title: OpenCode AI Decide - user-handoff.md
type: other
created_date: '2026-12-11T22:57:47Z'
updated_date: '2026-12-11T22:57:48Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/user-handoff.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `baf3e1529f8a7e20696bb468b563e02e9d01ff558b6023cea72234ad48e466b3`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
switch course a bit. i think move all of this into a pure set of models in opencode and i can just leave codex and claude alone. use all of this research. save it and then start

Agent Handoff: OpenCode + Databricks Intelligent Model Routing

1. Objective

Implement an OpenCode provider and routing plugin that dynamically selects Databricks-hosted foundation models using Databricks ai_decide over REST.

All inference should use the Databricks Unified Responses API, regardless of the underlying model family.

The implementation must support switching between OpenAI and Anthropic models within an existing agent session while maintaining conversation continuity, tool execution, subagent functionality, context compaction, and prompt caching wherever possible.

OpenCode will ultimately run behind Paseo, but the integration should be implemented entirely at the OpenCode layer so that it also works independently.

2. Implementation principles

* Prefer documented OpenCode extension points over modifying OpenCode source.
* Use the Unified Responses API as the primary inference protocol.
* Resolve the actual model before OpenCode constructs the inference request.
* Preserve model-specific OpenCode optimizations wherever possible.
* Avoid unnecessary model switching that reduces prompt cache utilization.
* Maintain portable conversation history across model families.
* Make routing decisions observable and configurable.
* Avoid introducing a separate inference proxy unless technically necessary.
* Do not require changes to Paseo.
* Support Bun and TypeScript.

3. Provided inputs

Assume the following will be supplied:

* Databricks workspace URL.
* Databricks authentication token.
* REST endpoint and request contract for invoking ai_decide.
* A list of available model identifiers.
* Any available model capability metadata.

Do not hardcode model names, context windows, pricing, or authentication credentials.

Example environment variables:

DATABRICKS_HOST=
DATABRICKS_TOKEN=
DATABRICKS_AI_DECIDE_URL=
DATABRICKS_RESPONSES_BASE_URL=

The exact ai_decide REST contract will be supplied separately. Do not invent its request or response schema.

4. Target architecture

Paseo / OpenCode TUI / OpenCode SDK
                |
          OpenCode Runtime
                |
    +-----------+------------+
    |                        |
Model Resolution       Context Management
    |                        |
Routing Plugin         Summary Compaction
    |                  History Normalization
    |                  Context Budgeting
    |
Databricks ai_decide
    |
Resolved Model
    |
OpenCode Model-Specific Request Construction
    |
Databricks Unified Responses API
    |
    +-- OpenAI Models
    +-- Anthropic Models
    +-- Other Compatible Models

5. Research and compatibility verification

Before implementation, inspect the installed OpenCode version and current upstream source.

Determine:

* Whether experimental.model.resolve is available.
* Whether it supports asynchronous model resolution.
* Whether it executes before system prompt and tool construction.
* Whether it executes on every inference step or only at the beginning of a turn.
* Whether it exposes session ID, agent ID, operation type, and conversation context.
* Whether it can access the current user message.
* Whether resolved models must belong to the same provider.
* Whether the resolved model is recorded in session history.
* Whether context overflow checks use the resolved model’s limits.
* Whether native and summary compaction can be configured per model.
* Whether model resolution applies to native subagents.
* Whether an inference error hook supports retries with a different model.

Do not assume that previously documented OpenCode V2 APIs exist in the installed release. Verify actual types, source code, and runtime behavior.

If the model resolution hook is unavailable, evaluate alternative documented extension points before considering a source patch.

6. Databricks provider

Configure a single logical OpenCode provider named databricks.

Use the Databricks Unified Responses API.

Expected base URL, subject to verification against the supplied workspace configuration:

https://<workspace>/ai-gateway/mlflow/v1

Expected inference endpoint:

POST /ai-gateway/mlflow/v1/responses
Authorization: Bearer <token>
Content-Type: application/json

Example request:

{
  "model": "<resolved-model-id>",
  "input": [
    {
      "role": "user",
      "content": "Inspect the repository and identify failing tests."
    }
  ],
  "stream": true
}

Use an OpenAI Responses-compatible provider implementation rather than a Chat Completions-only adapter.

Verify the provider supports:

* Streaming text.
* Streaming reasoning, where available.
* Function calling.
* Parallel function calling.
* Tool result submission.
* Multi-turn conversations.
* Usage reporting.
* Structured outputs.
* Reasoning effort configuration.
* Cancellation.
* Error propagation.

The same provider must expose both Anthropic and OpenAI models.

Do not assume that every Responses API parameter is supported by every Databricks model.

7. Model registry

Build a normalized model registry from the supplied model list.

Suggested internal representation:

interface DatabricksModel {
  id: string;
  displayName: string;
  family: "openai" | "anthropic" | "google" | "other";
  contextWindow?: number;
  maxOutputTokens?: number;
  supportsTools?: boolean;
  supportsParallelTools?: boolean;
  supportsReasoning?: boolean;
  supportsVision?: boolean;
  supportsStreaming?: boolean;
  supportsStructuredOutput?: boolean;
  supportsPromptCaching?: boolean;
  supportsNativeCompaction?: boolean;
  reasoningEfforts?: string[];
  inputCost?: number;
  outputCost?: number;
  cachedInputCost?: number;
}

Register actual models with OpenCode rather than exposing only a generic auto model.

The routing plugin should resolve virtual model identifiers to real registered models.

Suggested virtual identifiers:

databricks/auto
databricks/fast
databricks/economy
databricks/deep
databricks/auto-gpt
databricks/auto-claude

Explicitly selected real models should bypass intelligent routing unless fallback is enabled.

8. Model-specific OpenCode behavior

A major objective is to retain OpenCode’s model-specific behavior even though all models use the same Databricks inference protocol.

Inspect how OpenCode determines:

* System prompt templates.
* Tool definitions.
* File editing strategies.
* Provider-specific request transformations.
* Reasoning parameters.
* Prompt cache configuration.
* Context window limits.
* Output token limits.

Determine whether these decisions depend on:

* Provider identifier.
* Model identifier.
* Model family metadata.
* SDK implementation.
* Hardcoded model name matching.

Databricks model identifiers may differ from native provider identifiers.

For example:

databricks-claude-sonnet
databricks-gpt-6-1

Verify that registering these models under a single custom provider does not cause OpenCode to use generic prompts and tools for every model.

Where supported, explicitly supply model family metadata or compatibility settings.

If OpenCode does not recognize the model family, investigate using an internal canonical model identifier mapped to the actual Databricks endpoint identifier.

The outbound inference request must still use the correct Databricks model ID.

9. Intelligent routing using ai_decide

Implement a dedicated routing module.

The routing module should use ai_decide to select from an eligible list of models.

Conceptually:

interface RoutingContext {
  sessionId: string;
  agentId?: string;
  operation: string;
  currentModel?: string;
  requestedModel: string;
  userMessage?: string;
  estimatedContextTokens?: number;
  availableModels: DatabricksModel[];
}
interface RoutingDecision {
  modelId: string;
  reason?: string;
  confidence?: number;
}

These are internal interfaces, not the assumed Databricks REST contract.

Before calling ai_decide, filter candidates based on:

* Required tool support.
* Required context window.
* Required reasoning capabilities.
* Image or multimodal input.
* User-selected model family.
* Model availability.
* Configured cost constraints.
* Recent rate-limit failures.
* Agent-specific restrictions.

The selected model must exist in the registered model list.

Reject unknown or ineligible model identifiers returned by the router.

Do not allow the routing request to recursively invoke the OpenCode routing plugin.

10. OpenCode model resolution integration

Use the documented model resolution hook if supported.

Conceptual implementation:

async function resolveModel(event: ModelResolutionEvent) {
  if (!isVirtualModel(event.model.id)) {
    return;
  }
  const context = await buildRoutingContext(event);
  const decision = await router.resolve(context);
  event.model = {
    providerID: "databricks",
    id: decision.modelId,
  };
}

The actual plugin implementation must use verified OpenCode types and APIs.

The selected model should be resolved before:

1. Selecting system instructions.
2. Constructing tool definitions.
3. Applying provider transformations.
4. Calculating context limits.
5. Constructing the inference request.

If the available hook executes too late, document which model-specific behaviors cannot be preserved.

11. Routing frequency and model affinity

Do not invoke ai_decide on every tool execution by default.

A coding agent may execute dozens of inference requests within a single user turn. Routing every request could increase latency, cost, cache misses, and behavioral inconsistency.

Implement configurable routing modes:

Mode	Behavior
Session	Select once per session
Turn	Select at the beginning of each user turn
Step	Select before every inference request
Adaptive	Maintain affinity and reroute when justified

Default to adaptive routing.

Maintain the selected model throughout an active tool execution loop unless:

* The model becomes unavailable.
* A rate limit is encountered.
* The context exceeds the model’s capacity.
* The user explicitly requests another model.
* A required capability is unavailable.
* The routing policy identifies a meaningful benefit from switching.

Prefer switching models at clean user-turn boundaries.

Do not switch while a tool call is partially streamed or while a tool execution is awaiting completion.

Consider incorporating a switching penalty into routing decisions to account for:

* Potential prompt cache loss.
* Different system prompt templates.
* Conversation normalization overhead.
* Different context limits.
* Different reasoning behavior.

Persist routing affinity across OpenCode restarts where practical.

12. Operation-specific routing

Determine whether OpenCode exposes distinct inference operation types.

If supported, configure separate routing policies for:

Operation	Preferred behavior
Primary agent	Intelligent routing with affinity
Session title	Fast, inexpensive model
Compaction	Reliable summarization model
Repository exploration	Fast tool-capable model
Architecture planning	Strong reasoning model
Code review	Independent capable model
Auxiliary generation	Inexpensive model
Subagents	Explicit model or independent routing

Avoid calling ai_decide for trivial operations such as title generation if a configured inexpensive model is sufficient.

13. Prompt caching

Databricks performs inference-side prompt caching where supported. However, the implementation must verify whether the Unified Responses API exposes or automatically translates provider-specific caching behavior.

Do not assume that using a unified protocol makes caches portable between models.

Expected caching behavior

Scenario	Expected result
Same model, identical prefix	Potential cache hit
Same model, appended messages	Potential prefix reuse
OpenAI to Anthropic	Separate cache
Anthropic to OpenAI	Separate cache
Sonnet to Opus	Separate cache
Switch back to previous model	Potential reuse of previous cache
Changed system prompt	Reduced prefix reuse
Changed tool definitions	Reduced prefix reuse
Conversation compaction	Conversation cache likely rebuilt

These expectations must be validated experimentally.

Preserve stable request prefixes

Where possible:

* Keep system instructions stable.
* Maintain deterministic tool ordering.
* Maintain deterministic JSON schema serialization.
* Avoid injecting timestamps into system prompts.
* Avoid changing tool descriptions between requests.
* Avoid dynamically reordering MCP tools.
* Append conversation messages instead of rewriting previous messages.
* Avoid unnecessary changes to agent instructions.
* Avoid injecting routing decisions into the beginning of the conversation.

Inspect the actual serialized request bodies to identify unexpected prefix changes.

Anthropic caching

Determine whether the Databricks Unified Responses API:

* Automatically inserts Anthropic cache breakpoints.
* Accepts explicit cache-control parameters.
* Translates OpenAI-compatible caching parameters.
* Returns Anthropic cache creation and cache read metrics.
* Supports different cache lifetimes.

Inspect OpenCode’s provider compatibility options for Anthropic caching through compatible gateways.

Do not send Anthropic-native fields through the Responses API unless Databricks explicitly supports them or testing confirms correct behavior.

OpenAI caching

Determine whether the Unified Responses API supports:

* Automatic prefix caching.
* prompt_cache_key.
* Cache retention configuration.
* Cached input token reporting.

Test whether a stable session-level cache key improves cache utilization.

A cache key must not contain credentials or sensitive conversation content.

Cache warming

If the installed OpenCode version supports cache warming, leave it disabled initially.

Benchmark cache warming separately to determine:

* Additional inference cost.
* Improvement in cache hit rate.
* Whether Databricks honors the warming request.
* Whether warming uses the same effective request prefix.
* Whether warming remains useful after model switching.

Do not introduce periodic inference traffic without measurable benefit.

14. Cross-model conversation compatibility

This is a critical implementation area.

Although Databricks exposes a unified protocol, some Responses API conversation items may remain model-specific.

Inspect OpenCode’s persisted message representation and outbound request transformation.

Test portability of:

* User messages.
* Assistant text.
* Function calls.
* Function call IDs.
* Function call results.
* Parallel tool calls.
* Reasoning items.
* Encrypted reasoning content.
* Provider-specific metadata.
* Response identifiers.
* Native compaction checkpoints.
* Images and attachments.

Maintain a canonical, portable representation of the conversation wherever possible.

Reasoning items

OpenAI encrypted reasoning content and Anthropic thinking blocks may not be portable across model families.

When switching models:

* Preserve user-visible conversation content.
* Preserve completed tool calls and their results.
* Preserve assistant text.
* Remove or transform incompatible provider-specific reasoning items from the outbound request when necessary.
* Retain original provider-specific data in session storage if supported.

Do not delete original conversation history simply to make an outbound request compatible.

Do not fabricate reasoning items for the destination model.

Server-side response state

Determine whether OpenCode or Databricks uses previous_response_id for conversation continuation.

Do not assume a response ID generated by one model can be continued by another.

Prefer explicit portable conversation history for dynamically routed sessions unless cross-model response continuation is verified.

Test whether stateless requests using store: false are supported and whether this affects caching, reasoning continuity, or other functionality.

15. Context compaction

Prefer OpenCode-managed summary compaction for dynamically routed sessions.

Summary compaction produces a model-independent representation of the conversation, making it more suitable for switching between OpenAI and Anthropic models.

Conceptually:

Before compaction:
System instructions
Tool definitions
Historical conversation
Historical tool output
Recent conversation
Current task
After compaction:
System instructions
Tool definitions
Portable conversation summary
Recent conversation
Current task

Verify the actual OpenCode compaction implementation rather than assuming the above is its exact behavior.

Compaction configuration

Inspect the installed version for support of:

* Automatic compaction.
* Background compaction.
* Configurable context reserve.
* Recent message retention.
* Tool output pruning.
* Dedicated compaction models.
* Custom compaction prompts.
* Compaction plugin hooks.
* Per-model compaction settings.

Use the verified configuration schema.

Initial tuning targets:

Setting	Initial target
Automatic compaction	Enabled
Background compaction	Enabled if supported
Recent context retention	Approximately 15k to 24k tokens
Context reserve	Approximately 20%
Native provider compaction	Disabled for dynamic sessions
Tool output pruning	Enabled if supported

Treat these as starting points for testing, not fixed production requirements.

Compaction model selection

Compare three strategies:

1. Use the currently active model.
2. Use a dedicated inexpensive summarization model.
3. Use a dedicated high-quality summarization model.

Using the active model may benefit from existing prompt caches.

Using a cheaper model may reduce nominal inference costs but require reprocessing a large uncached conversation.

Evaluate total cost rather than model price alone.

Compaction summary quality

The summary should preserve:

* Original user objective.
* Explicit user constraints.
* Repository structure.
* Relevant file paths.
* Important symbols and functions.
* Completed modifications.
* Architectural decisions and rationale.
* Outstanding work.
* Test results.
* Known errors.
* Failed approaches.
* Pending approvals.
* Subagent findings.
* Current execution state.

Avoid summaries that contain only a general description of the conversation.

Where supported, customize the compaction prompt to preserve engineering-specific state.

Native provider compaction

Investigate whether Databricks exposes native Responses API compaction and whether OpenCode can use it.

Specifically test whether the applicable Databricks endpoint supports the native compaction operation and returns reusable compaction items.

Native compaction may preserve model-specific reasoning state more effectively than text summarization, but it may introduce provider or model affinity.

Do not enable native compaction globally for dynamically routed sessions until portability is verified.

It may be appropriate for explicitly pinned OpenAI sessions.

If native compaction is enabled and the session later switches models, ensure OpenCode can reconstruct a portable conversation from the original stored history.

16. Context window differences

Model switching must account for different context limits.

For example, a conversation that fits within a large-context model may exceed the capacity of a smaller model.

Before selecting a destination model:

const requiredContext =
  estimatedInputTokens +
  reservedOutputTokens +
  safetyBufferTokens;

Only select models that can accommodate the request.

If the desired model cannot accommodate the current context:

* Keep the current model.
* Select another eligible model.
* Trigger portable summary compaction before switching.

Make this behavior configurable.

Use the destination model’s tokenization characteristics where possible.

Do not assume OpenAI and Anthropic token counts are interchangeable.

For virtual models, determine whether OpenCode performs context checks against the virtual model or the resolved model. If it uses the virtual model, implement a conservative limit or an additional preflight check.

17. Subagent support

The integration must work with native OpenCode subagents and Paseo-managed agents.

Support independent routing affinity for each agent session.

Example:

Primary agent
  Model: databricks/auto
  Resolved: OpenAI model
  Explore subagent
    Model: databricks/fast
    Resolved: Anthropic model
  Architecture subagent
    Model: databricks/deep
    Resolved: Anthropic model
  Review subagent
    Model: Explicit OpenAI model

Native subagents should retain:

* Independent context.
* Independent model selection.
* Independent compaction.
* Agent-specific instructions.
* Agent-specific permissions.
* Tool execution.
* Parent-child session relationships.

Ensure routing state is keyed by the actual agent session, not solely by the top-level conversation.

Do not assume that a child agent should inherit its parent’s resolved model.

Allow explicit subagent model configurations to override routing.

Use subagents to reduce unnecessary model switching in the primary session. For example, delegate architecture analysis to an Anthropic subagent while retaining an OpenAI primary agent’s cache.

Verify that Paseo can display and interact with native OpenCode subagents when this plugin is active.

18. Rate limiting and fallback

Handle transient inference failures without unnecessarily restarting the agent session.

Distinguish:

* HTTP 429 rate limits.
* HTTP 5xx transient errors.
* Authentication failures.
* Invalid request errors.
* Unsupported model capabilities.
* Context overflow.
* Network timeouts.
* Partial streaming failures.

Suggested fallback order:

1. Retry the same model when appropriate.
2. Select another available model in the same family.
3. Select another compatible model family.
4. Surface the error if safe recovery is unavailable.

Use exponential backoff and respect Retry-After when provided.

Maintain temporary model cooldowns after rate-limit failures.

Avoid retrying authentication failures across every model.

Do not automatically retry a partially completed agent operation if doing so could duplicate a tool execution or external side effect.

Track tool call IDs and execution state where available.

19. Telemetry

Implement structured telemetry for routing and inference.

Suggested event schema:

interface InferenceTelemetry {
  timestamp: string;
  sessionId: string;
  agentId?: string;
  parentSessionId?: string;
  operation: string;
  requestedModel: string;
  resolvedModel: string;
  previousModel?: string;
  modelFamily?: string;
  routingReason?: string;
  routingLatencyMs?: number;
  modelSwitched: boolean;
  fallbackAttempt?: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  uncachedInputTokens?: number;
  compacted?: boolean;
  compactionModel?: string;
  contextTokensBefore?: number;
  contextTokensAfter?: number;
  timeToFirstTokenMs?: number;
  totalLatencyMs?: number;
  statusCode?: number;
  errorType?: string;
}

Normalize usage metrics from different model families.

Distinguish unavailable metrics from actual zero values.

Capture routing overhead separately from inference latency.

Do not log authentication tokens, complete conversation contents, or sensitive tool results by default.

Provide optional sanitized request tracing for debugging protocol compatibility and cache behavior.

20. Test plan

A. Basic inference compatibility

Test	Expected result
OpenAI text generation	Successful
Anthropic text generation	Successful
OpenAI streaming	Successful
Anthropic streaming	Successful
OpenAI tool calling	Successful
Anthropic tool calling	Successful
Parallel tool calls	Correct execution where supported
Tool results	Correctly associated with calls
Reasoning configuration	Applied or safely omitted
Cancellation	Request terminates correctly

B. Dynamic routing

Test	Expected result
Virtual Auto model	Resolves to a registered model
Explicit model	Bypasses routing
Invalid routing result	Safe fallback
Unavailable routing endpoint	Configured fallback
Repeated inference steps	Maintains affinity
New user turn	Reroutes according to policy
Rate-limited model	Cooldown and fallback
Smaller context model	Rejected or compacted
Unsupported tool capability	Model excluded

C. Cross-model switching

Execute each test in both directions: OpenAI to Anthropic and Anthropic to OpenAI.

* Switch after a simple text response.
* Switch after multiple conversation turns.
* Switch after a completed tool call.
* Switch after multiple parallel tool calls.
* Switch after a failed tool call.
* Switch after reasoning-heavy inference.
* Switch after image input.
* Switch after summary compaction.
* Switch after native compaction, if supported.
* Switch back to the original model.
* Restart OpenCode and resume a mixed-model session.

Verify that conversation history remains valid and completed tool calls are not executed again.

D. Prompt caching

Use a reproducible conversation with a large stable prefix, such as 50k to 100k tokens.

Test	Purpose
A → A → A	Baseline same-model caching
A → B → B	Cache establishment after switching
A → B → A	Original cache reuse
A → B → A → B	Alternating model behavior
A → A with changed tools	Tool definition sensitivity
A → A with changed system prompt	System prompt sensitivity
A → A with appended history	Prefix reuse
A → compact → A	Compaction cache impact
A → compact → B	Portable compaction behavior
A with cache warming	Warming effectiveness
A with stable cache key	Cache key effectiveness

Run these tests for both model families.

Record:

* Cache read tokens.
* Cache write tokens.
* Uncached input tokens.
* Time to first token.
* Total latency.
* Total inference cost where available.
* Request prefix differences.

Do not infer cache hits solely from latency improvements.

E. Compaction

Use a long-running repository task that requires multiple file modifications, tool calls, and test executions.

Test:

* Automatic compaction threshold.
* Manual compaction.
* Background compaction, if supported.
* Same-model compaction.
* Dedicated-model compaction.
* Compaction followed by model switching.
* Repeated compaction.
* Context overflow recovery.
* Tool output pruning.
* Session recovery after restart.
* Preservation of unfinished work.
* Preservation of explicit user instructions.
* Preservation of file paths and implementation decisions.

Compare task completion quality before and after compaction.

F. Subagents

Test:

* Primary OpenAI agent with Anthropic subagent.
* Primary Anthropic agent with OpenAI subagent.
* Multiple concurrent subagents.
* Independently routed subagents.
* Explicitly pinned subagents.
* Subagent-specific compaction.
* Subagent rate-limit fallback.
* Parent session cache utilization during delegation.
* Native subagent visibility in Paseo.
* Paseo-managed agent creation.
* MCP tool availability in child sessions.

G. Native harness comparison

Run representative tasks using:

1. OpenCode with a pinned OpenAI model.
2. OpenCode with a pinned Anthropic model.
3. OpenCode with intelligent routing.
4. Codex using an equivalent model and Databricks endpoint, if available.
5. Claude Code using an equivalent model and Databricks endpoint, if available.

Measure:

* Task completion rate.
* Tests passed.
* Incorrect modifications.
* Tool execution count.
* Unnecessary file reads.
* Recovery from failures.
* Input and output token consumption.
* Cache utilization.
* Compaction frequency.
* Total inference cost.
* Total execution time.

The objective is to identify actual harness-related differences rather than assume native harnesses are necessarily superior.

21. Suggested project structure

opencode-databricks/
  package.json
  tsconfig.json
  README.md
  src/
    index.ts
    config.ts
    types.ts
    databricks/
      auth.ts
      responses.ts
      ai-decide.ts
      models.ts
      usage.ts
    routing/
      router.ts
      affinity.ts
      eligibility.ts
      fallback.ts
      cooldown.ts
      policy.ts
    context/
      compatibility.ts
      token-estimation.ts
      compaction.ts
      history-normalization.ts
    opencode/
      plugin.ts
      provider.ts
      model-resolution.ts
      capabilities.ts
    telemetry/
      events.ts
      logger.ts
      metrics.ts
  tests/
    unit/
    integration/
    routing/
    caching/
    compaction/
    subagents/
    compatibility/
  examples/
    opencode.jsonc
    agents/
    routing-config.jsonc
  scripts/
    verify-opencode-version.ts
    inspect-models.ts
    benchmark-cache.ts
    benchmark-compaction.ts
    benchmark-routing.ts
    verify-responses-api.ts

Adjust this structure based on the actual OpenCode plugin APIs. Avoid implementing redundant inference or context-management functionality that OpenCode already provides.

22. Implementation phases

Phase 1: Compatibility spike

Verify OpenCode extension points, Databricks Unified Responses compatibility, streaming, tool calls, model metadata, and cross-family conversation portability.

Deliver a written compatibility matrix before implementing advanced routing.

Phase 2: Basic provider

Register the supplied Databricks models under one provider.

Support explicit model selection and verify model-specific behavior.

Phase 3: Intelligent routing

Integrate ai_decide, virtual models, model eligibility filtering, session affinity, and operation-specific routing.

Phase 4: Cross-model compatibility

Implement only the history transformations required for safe model switching.

Verify context window handling and tool-call continuity.

Phase 5: Caching and compaction

Instrument usage metrics, benchmark cache behavior, configure summary compaction, and evaluate optional native compaction.

Phase 6: Subagents and Paseo

Verify native subagents, independently routed sessions, Paseo integration, and concurrent agent execution.

Phase 7: Production hardening

Implement fallback, rate-limit handling, telemetry, configuration validation, restart recovery, and documentation.

23. Acceptance criteria

The implementation is complete when:

* OpenCode can use Databricks-hosted OpenAI and Anthropic models through the same Unified Responses provider.
* Users can select individual models or virtual routing models.
* ai_decide can select the actual inference model dynamically.
* OpenCode resolves model-specific behavior correctly, or limitations are documented.
* Sessions can switch between OpenAI and Anthropic models without losing user-visible conversation history.
* Completed tool calls remain valid after switching.
* Context window differences are handled safely.
* Summary compaction works across model families.
* Cache utilization is measurable where Databricks exposes metrics.
* Routing avoids unnecessary cache loss.
* Native OpenCode subagents can independently select models.
* Paseo works without modification.
* Explicitly pinned models remain supported.
* Rate-limit fallback does not duplicate tool side effects.
* Installation and configuration are reproducible.
* No credentials are hardcoded or logged.

24. Required deliverables

Produce:

1. Working OpenCode plugin and provider configuration.
2. Installation instructions.
3. Example configuration using environment variables.
4. Model registry implementation.
5. ai_decide integration.
6. Configurable routing and affinity policies.
7. Cross-model compatibility tests.
8. Prompt caching benchmark script and results.
9. Compaction benchmark script and results.
10. Subagent and Paseo compatibility results.
11. Documentation of unsupported or partially supported capabilities.
12. Recommendations based on measured results.

25. Reference documentation

Consult current versions of the following documentation and upstream source:

* OpenCode providers: https://opencode.ai/docs/providers/
* OpenCode models: https://opencode.ai/docs/models/
* OpenCode plugins: https://opencode.ai/docs/plugins/
* OpenCode server plugins: https://opencode.ai/docs/build/plugins/server/
* OpenCode compaction: https://opencode.ai/docs/compaction/
* OpenCode agents: https://opencode.ai/docs/agents/
* OpenCode configuration: https://opencode.ai/docs/config/
* Databricks unified model APIs: https://docs.databricks.com/aws/en/ai-gateway/query-model-services
* Databricks foundation model APIs: https://docs.databricks.com/aws/en/machine-learning/foundation-model-apis/api-reference
* Databricks foundation model inference and caching: https://docs.databricks.com/aws/en/machine-learning/model-serving/score-foundation-models
* Paseo repository: https://github.com/getpaseo/paseo

Treat the installed OpenCode source, actual Databricks API responses, and reproducible integration tests as the final authority.

26. Open questions requiring verification

Do not silently assume support for the following:

* Availability and exact semantics of OpenCode’s experimental model resolution hook.
* Whether model resolution occurs before model-specific prompt construction.
* Whether OpenCode recognizes Anthropic models registered under a unified OpenAI-compatible provider.
* Whether Databricks automatically translates Anthropic cache controls through the Unified Responses API.
* Whether OpenAI cache keys and retention parameters are supported.
* Whether cached token metrics are consistently exposed across model families.
* Whether encrypted reasoning items can be reused after switching models.
* Whether previous_response_id supports cross-model continuation.
* Whether native Responses compaction is exposed by Databricks.
* Whether OpenCode can compact before resolving a smaller destination model.
* Whether Paseo exposes all relevant native OpenCode subagent events.
* Whether dynamic routing introduces meaningful degradation relative to pinned-model execution.

Document each finding with the relevant source reference, test procedure, and observed behavior.

Prioritize a minimal working implementation before introducing speculative optimizations.

Key design decisions and limitations: I selected adaptive model affinity, portable summary compaction, a single logical Databricks provider, and direct API integration as the defaults. These are proposed implementation choices, not requirements you explicitly specified.

The exact ai_decide REST contract, installed OpenCode plugin API, Databricks cache-control translation, and native compaction compatibility remain unverified. The handoff explicitly requires the implementing agent to validate these before relying on them.
````

