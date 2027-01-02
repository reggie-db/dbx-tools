/**
 * Browser-safe Zod model contracts shared across dbx-tools runtimes.
 *
 * This module is the single owner for model wire validation and TypeScript
 * types. Define schemas here and derive exported types with `z.infer`; do not
 * maintain parallel interfaces or generated schema mirrors.
 *
 * @module
 */

import {
  CatalogModelRecordSchema,
  TierSchema,
  type CatalogModelRecord,
} from "@dbx-tools/dbx-model-catalog/browser";
import { z } from "zod";

const CatalogModelRecordWireSchema =
  CatalogModelRecordSchema as unknown as z.ZodType<CatalogModelRecord>;

export const ModelOptimizationSchema = z
  .enum(["quality", "speed", "cost"])
  .describe("Primary endpoint profile dimension used for automatic model ranking.");

export type ModelOptimization = z.infer<typeof ModelOptimizationSchema>;

export const ReasoningEffortSchema = z
  .enum(["none", "minimal", "low", "medium", "high", "xhigh", "max"])
  .describe("Reasoning effort value accepted by compatible model endpoints.");

export type ReasoningEffort = z.infer<typeof ReasoningEffortSchema>;

/** Named runtime values for the reasoning effort contract. */
export const ReasoningEffort = {
  None: "none",
  Minimal: "minimal",
  Low: "low",
  Medium: "medium",
  High: "high",
  Xhigh: "xhigh",
  Max: "max",
} as const satisfies Record<string, ReasoningEffort>;

/** Existing public name for reasoning effort runtime values. */
export const ReasoningEffortValues = ReasoningEffort;

export const ModelProfileSchema = z
  .object({
    quality: z.number().optional().describe("Relative quality score for ranking."),
    speed: z.number().optional().describe("Relative speed score for ranking."),
    cost: z.number().optional().describe("Relative cost score for ranking."),
  })
  .describe("Relative quality, speed, and cost scores for an endpoint.");

export type ModelProfile = z.infer<typeof ModelProfileSchema>;

export const ModelSourceSchema = z
  .enum(["foundation", "custom"])
  .describe(
    "Whether Databricks reports the endpoint as a hosted foundation model or a custom deployment.",
  );

export type ModelSource = z.infer<typeof ModelSourceSchema>;

export const ServingEndpointSummarySchema = z
  .object({
    name: z.string().describe("Serving endpoint invoke id."),
    displayName: z
      .string()
      .optional()
      .describe("Human-readable label when the workspace provides one."),
    family: z
      .string()
      .optional()
      .describe(
        "Model family used for grouping and sort order, from the model catalog or ai-decide for AI Decide models.",
      ),
    task: z.string().optional().describe("Databricks serving task reported for the endpoint."),
    state: z.string().optional().describe("Serving endpoint lifecycle state."),
    description: z.string().optional().describe("Workspace-provided endpoint description."),
    supportsTools: z.boolean().optional().describe("True when the endpoint accepts tool calls."),
    supportsStructuredOutput: z
      .boolean()
      .optional()
      .describe("True when published metadata documents structured output support."),
    profile: ModelProfileSchema.optional().describe("Relative quality, speed, and cost scores."),
    modelSource: ModelSourceSchema.optional().describe(
      "API-derived model source; foundation requires served_entities.foundation_model metadata.",
    ),
    serviceNames: z
      .record(z.string(), z.string())
      .optional()
      .describe("Provider-specific service name aliases keyed by protocol."),
    modelServiceName: z
      .string()
      .optional()
      .describe("Canonical model-service name used for metadata lookup."),
    unityGatewayOnly: z
      .boolean()
      .optional()
      .describe(
        "True when the model is callable only as a Unity Gateway model service and has no Model Serving endpoint.",
      ),
    unityGatewayApis: z
      .array(z.string())
      .optional()
      .describe(
        "Unity Gateway API types a gateway-only model's service supports, such as anthropic/v1/messages, as the workspace lists them. Absent when the model is gateway-only by published availability and no service listing applies.",
      ),
    reasoningEfforts: z
      .array(ReasoningEffortSchema)
      .optional()
      .describe("Reasoning effort values this endpoint accepts."),
    defaultReasoningEffort: ReasoningEffortSchema.optional().describe(
      "Documented reasoning effort used when the request omits an explicit value.",
    ),
    catalog: CatalogModelRecordWireSchema.optional().describe(
      "Public model-catalog record matched to this live serving endpoint.",
    ),
    dimension: z
      .number()
      .optional()
      .describe("Embedding vector size when the endpoint is an embedding model."),
  })
  .describe("Browser-safe normalized Model Serving endpoint metadata.");

export type ServingEndpointSummary = z.infer<typeof ServingEndpointSummarySchema>;

export const ModelQuerySchema = z
  .object({
    name: z.string().optional().describe("Exact serving endpoint name to retain."),
    search: z
      .string()
      .optional()
      .describe("Free-text query matched against endpoint names and labels."),
    modelTier: TierSchema.optional().describe("Restrict results to one catalog-owned model tier."),
    requiresTools: z
      .boolean()
      .optional()
      .describe("When true, only endpoints that accept tools are returned."),
    requiresStructuredOutput: z
      .boolean()
      .optional()
      .describe("When true, only endpoints documented for structured output are returned."),
    requiresImageInput: z
      .boolean()
      .optional()
      .describe(
        "When true, only endpoints whose published record accepts image input are returned.",
      ),
    requiresForcedToolChoice: z
      .boolean()
      .optional()
      .describe(
        "When true, endpoints whose catalog record sets forced_tool_choice to false are excluded; unknown values remain eligible.",
      ),
    optimizeFor: ModelOptimizationSchema.optional().describe(
      "Prefer endpoint quality, speed, or cost within the eligible models.",
    ),
    modelSource: ModelSourceSchema.optional().describe(
      "Restrict results to Databricks foundation models or custom deployments.",
    ),
    task: z.string().optional().describe("Exact Databricks serving task to retain."),
    dimension: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Exact embedding vector dimension to retain."),
    minDimension: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Minimum embedding vector dimension to retain."),
    maxDimension: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Maximum embedding vector dimension to retain."),
    reasoningEffort: ReasoningEffortSchema.optional().describe(
      "Reasoning effort that a retained endpoint must accept.",
    ),
    includeDeprecated: z
      .boolean()
      .optional()
      .describe("When true, retired endpoints remain in the result set."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("Maximum number of ranked results to return."),
    threshold: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Minimum fuzzy-match score in the range 0 to 1."),
  })
  .describe("Browser-safe model catalogue search and ranking controls.");

export type ModelQuery = z.infer<typeof ModelQuerySchema>;

export const RankedModelSchema = z
  .object({
    endpoint: ServingEndpointSummarySchema.describe("Normalized endpoint chosen for this result."),
    score: z.number().min(0).max(1).optional().describe("Fuzzy-match score in the range 0 to 1."),
  })
  .describe("One ranked model-search result.");

export type RankedModel = z.infer<typeof RankedModelSchema>;

export const EndpointCapabilitiesSchema = z
  .object({
    chat: z.boolean().describe("True when the endpoint can serve chat completions."),
    embedding: z.boolean().describe("True when the endpoint can serve embeddings."),
    tools: z.boolean().describe("True when the endpoint accepts tool calls."),
  })
  .describe("Capabilities derived from one normalized serving endpoint.");

export type EndpointCapabilities = z.infer<typeof EndpointCapabilitiesSchema>;

export const ResolvedModelSchema = z
  .object({
    modelId: z.string().describe("Resolved serving endpoint or model identifier."),
    matched: z.boolean().describe("True when the identifier matched a catalogue entry."),
    score: z.number().min(0).max(1).optional().describe("Fuzzy-match score in the range 0 to 1."),
  })
  .describe("Result of resolving a fuzzy model identifier.");

export type ResolvedModel = z.infer<typeof ResolvedModelSchema>;

export const ResolveModelOptionsSchema = ModelQuerySchema.pick({
  threshold: true,
  requiresTools: true,
  modelSource: true,
}).describe("Pure controls for fuzzy endpoint resolution.");

export type ResolveModelOptions = z.infer<typeof ResolveModelOptionsSchema>;

export const ScoredEndpointSchema = z
  .object({
    endpoint: ServingEndpointSummarySchema.describe("Candidate serving endpoint."),
    score: z.number().min(0).max(1).describe("Fuzzy-match distance in the range 0 to 1."),
  })
  .describe("One endpoint paired with its fuzzy-match distance.");

export type ScoredEndpoint = z.infer<typeof ScoredEndpointSchema>;

export const ResolveModelInputSchema = ModelQuerySchema.pick({
  threshold: true,
  requiresTools: true,
  requiresStructuredOutput: true,
  requiresForcedToolChoice: true,
  requiresImageInput: true,
  optimizeFor: true,
  modelSource: true,
  modelTier: true,
  task: true,
})
  .extend({
    explicit: z
      .string()
      .optional()
      .describe("Exact model id or display name supplied by the caller."),
    fuzzy: z.boolean().optional().describe("When true, unmatched explicit values may fuzzy-match."),
    fallbacks: z
      .array(z.string())
      .optional()
      .describe("Ordered model ids tried when no catalog model tier is requested."),
    liveOnly: z
      .boolean()
      .optional()
      .describe("When true, skip endpoints that are not currently ready."),
  })
  .describe("Caller intent used to resolve one model from a catalogue.");

export type ResolveModelInput = z.infer<typeof ResolveModelInputSchema>;

export const ResolvedModelSelectionSchema = z
  .object({
    modelId: z.string().describe("Selected serving endpoint identifier."),
    source: z
      .enum(["explicit", "fuzzy-match", "unmatched", "tier", "fallback"])
      .describe("Policy branch that selected this model."),
  })
  .describe("Selected model identifier and the policy branch that selected it.");

export type ResolvedModelSelection = z.infer<typeof ResolvedModelSelectionSchema>;
