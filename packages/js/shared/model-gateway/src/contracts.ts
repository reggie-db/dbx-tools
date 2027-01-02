/**
 * Browser-safe model-gateway routing contracts.
 *
 * @module
 */

import {
  ClientProtocolSchema,
  ServingEndpointSummarySchema,
  ReasoningEffortSchema,
} from "@dbx-tools/shared-model";
import { z } from "zod";

/** Request header that selects a default model by catalog tier when no model is named. */
export const MODEL_TIER_HEADER = "x-dbx-tools-model-tier";

export const UpstreamProtocolSchema = z
  .enum([
    "databricks-ai-gateway-codex",
    "databricks-unified-responses",
    "databricks-responses",
    "databricks-open-responses",
    "databricks-chat",
    "databricks-anthropic",
    "databricks-unity-gateway-anthropic",
    "databricks-embeddings",
    "ai-sdk",
  ])
  .describe("Upstream protocol selected by capability routing.");

export type UpstreamProtocol = z.infer<typeof UpstreamProtocolSchema>;

export const EncryptedAgentMessageProbeSchema = z
  .object({
    version: z.literal(1).describe("Schema version of this probe record."),
    workspaces: z
      .record(
        z
          .string()
          .min(1)
          .describe("Workspace origin, such as https://example.cloud.databricks.com."),
        z
          .record(
            z.string().min(1).describe("Model id as the gateway lists it."),
            z
              .array(UpstreamProtocolSchema)
              .describe("Routes that returned the probe's expected answer."),
          )
          .describe("Probed models in one workspace. A model that is not listed is unsupported."),
      )
      .describe("Probe results by workspace, since only some backends hold a message's key."),
    probedAt: z.string().describe("ISO time of the latest probe run."),
    producer: z
      .string()
      .optional()
      .describe("Model whose backend encrypted the probe's message, when known."),
  })
  .describe(
    "Locally probed support for Codex encrypted agent messages, by workspace, model and upstream route.",
  );

export type EncryptedAgentMessageProbe = z.infer<typeof EncryptedAgentMessageProbeSchema>;

export const ModelCapabilitiesSchema = z
  .object({
    responses: z.boolean().describe("True when the model can serve the Databricks Responses API."),
    openResponses: z.boolean().describe("True when the model can serve OpenAI Responses."),
    chat: z.boolean().describe("True when the model can serve Chat Completions."),
    anthropic: z.boolean().describe("True when the model can serve Anthropic Messages."),
    embeddings: z.boolean().describe("True when the model can serve embeddings."),
    aiGatewayCodex: z
      .boolean()
      .describe("True when the model is reachable through AI Gateway Codex."),
    tools: z.boolean().describe("True when the model accepts tools."),
    reasoning: z.boolean().describe("True when the model accepts reasoning effort."),
    streaming: z.boolean().describe("True when the model can stream tokens."),
    parallelTools: z.boolean().describe("True when the model can run multiple tools in one turn."),
    customTools: z.boolean().describe("True when the model accepts custom tool definitions."),
    structuredOutput: z.boolean().describe("True when the model can return structured output."),
    webSearch: z.boolean().describe("True when the model can use web search."),
    imageInput: z.boolean().describe("True when the model accepts image input."),
    applyPatch: z.boolean().describe("True when the model accepts the apply-patch tool."),
    forcedToolChoice: z
      .boolean()
      .optional()
      .describe(
        "False when the model documents that it rejects a forced tool choice; absent when unknown.",
      ),
    encryptedAgentMessages: z
      .array(UpstreamProtocolSchema)
      .optional()
      .describe(
        "Upstream routes on which a probe showed the model reads Codex encrypted agent messages; absent or empty means unsupported.",
      ),
  })
  .describe("Capabilities used to determine whether a request can remain on a direct path.");

export type ModelCapabilities = z.infer<typeof ModelCapabilitiesSchema>;

export const ModelTargetSchema = z
  .object({
    id: z.string().min(1).describe("Canonical model id advertised by the gateway."),
    aliases: z.array(z.string().min(1)).describe("Additional names that resolve to this model."),
    displayName: z.string().min(1).describe("Human-readable label shown to clients."),
    family: z
      .string()
      .optional()
      .describe(
        "Model family used for grouping, from the model catalog or ai-decide for AI Decide models.",
      ),
    modelServiceName: z
      .string()
      .optional()
      .describe("Canonical model-service name for metadata lookup."),
    endpoint: ServingEndpointSummarySchema.optional().describe(
      "Normalized serving endpoint backing this target, when discovered.",
    ),
    capabilities: ModelCapabilitiesSchema.describe(
      "Protocol and feature capabilities for this target.",
    ),
    reasoningEfforts: z
      .array(ReasoningEffortSchema)
      .describe("Reasoning effort values this target accepts."),
    defaultReasoningEffort: ReasoningEffortSchema.optional().describe(
      "Documented reasoning effort used when the request omits an explicit value.",
    ),
  })
  .describe("One discovered model plus every alias accepted by the gateway.");

export type ModelTarget = z.infer<typeof ModelTargetSchema>;

export const RequestedFeaturesSchema = z
  .object({
    background: z.boolean().describe("True when the client requested a background run."),
    customTools: z.boolean().describe("True when the request includes custom tools."),
    parallelTools: z.boolean().describe("True when the request asks for parallel tool calls."),
    previousResponse: z.boolean().describe("True when the request continues a stored response."),
    reasoning: z
      .boolean()
      .describe("True when the request sets reasoning effort or Anthropic thinking control."),
    storage: z
      .boolean()
      .describe("True when the request asks the provider to persist the response."),
    structuredOutput: z.boolean().describe("True when the request requires structured output."),
    tools: z.boolean().describe("True when the request includes tools."),
    unsupportedOpenResponsesTools: z
      .boolean()
      .describe("True when tools cannot ride the Open Responses fast path."),
    webSearch: z.boolean().describe("True when the request includes web search."),
    imageInput: z.boolean().describe("True when the request includes image input."),
    applyPatch: z.boolean().describe("True when the request includes an apply-patch tool."),
    forcedToolChoice: z
      .boolean()
      .optional()
      .describe("True when the request requires a tool call or names the tool to call."),
    encryptedAgentMessages: z
      .boolean()
      .optional()
      .describe(
        "True when the Responses input carries a Codex agent message with encrypted content, such as a subagent task.",
      ),
  })
  .describe("Request features that constrain direct protocol routes.");

export type RequestedFeatures = z.infer<typeof RequestedFeaturesSchema>;

export const GatewayRouteSchema = z
  .object({
    clientProtocol: ClientProtocolSchema.describe("Protocol the caller used."),
    upstreamProtocol: UpstreamProtocolSchema.describe("Protocol selected for the upstream call."),
    target: ModelTargetSchema.describe("Discovered model this request will invoke."),
    upstreamModel: z.string().min(1).describe("Model identifier sent to the upstream provider."),
    translateRequest: z.boolean().describe("True when the request body must be translated."),
    translateResponse: z.boolean().describe("True when the response body must be translated."),
  })
  .describe("Deterministic route selected for one gateway request.");

export type GatewayRoute = z.infer<typeof GatewayRouteSchema>;

export const ModelCapabilityOverrideSchema = z
  .object({
    model: z.string().min(1).describe("Model id or alias whose capabilities are overridden."),
    capabilities: ModelCapabilitiesSchema.partial().describe(
      "Capability flags to merge onto the discovered model.",
    ),
  })
  .describe("Typed capability changes for one dynamically discovered model.");

export type ModelCapabilityOverride = z.infer<typeof ModelCapabilityOverrideSchema>;

export const ResolveRouteInputSchema = z
  .object({
    clientProtocol: ClientProtocolSchema.describe("Protocol the caller used."),
    requestedModel: z
      .string()
      .min(1)
      .optional()
      .describe("Model id or alias requested by the caller; omitted for class or default picks."),
    originator: z.string().optional().describe("Optional Originator header, such as codex."),
    preferSystemModels: z
      .boolean()
      .optional()
      .describe("Prefer system.ai services over serving endpoints for non-exact requests."),
    features: RequestedFeaturesSchema.describe("Request features that constrain routing."),
    target: ModelTargetSchema.describe("Discovered model selected for this request."),
  })
  .describe("Inputs required to select one deterministic gateway route.");

export type ResolveRouteInput = z.infer<typeof ResolveRouteInputSchema>;
