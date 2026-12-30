/**
 * Gateway virtual models: Smart Router, AI Decide tiers, and fallback chains.
 *
 * One owner parses a requested model into a selection and builds the
 * `ModelTarget` each virtual model lists, from the concrete members it routes to.
 *
 * @module
 */

import { TierSchema, type Tier } from "@dbx-tools/dbx-model-catalog/browser";
import {
  AI_DECIDE_AUTO_TIER,
  ReasoningEffort,
  toModelDisplayName,
  type AiDecideTier,
  type ServingEndpointSummary,
} from "@dbx-tools/shared-model";
import {
  AI_DECIDE_TIERS,
  aiDecideModelId,
  aiDecideTierFromModelId,
  isSmartRouterModelId,
  MODEL_TIER_HEADER,
  SMART_ROUTER_MODEL_ID,
  virtualModelAliases,
  type FallbackChain,
  type ModelCapabilities,
  type ModelTarget,
} from "@dbx-tools/shared-model-gateway";

/** A listed virtual model and the concrete models it can route to. */
export interface VirtualModel {
  readonly target: ModelTarget;
  readonly members: readonly ModelTarget[];
}

/** What a request asked for, after virtual model names are resolved. */
export type GatewayModelSelection =
  | { readonly kind: "smart-router" }
  | { readonly kind: "ai-decide"; readonly tier: AiDecideTier }
  | { readonly kind: "chain"; readonly chain: FallbackChain }
  | { readonly kind: "model"; readonly model: string }
  | { readonly kind: "tier"; readonly modelTier: Tier }
  | { readonly kind: "default" };

/** Error for a malformed model selection; the gateway maps it to HTTP 400. */
export class ModelSelectionError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = "ModelSelectionError";
  }
}

/** Resolve request, header, and configured model selection inputs. */
export function gatewayModelSelection(
  body: Readonly<Record<string, unknown>>,
  headers: Headers,
  defaults: { readonly model?: string; readonly modelTier?: Tier } = {},
  chains: readonly FallbackChain[] = [],
): GatewayModelSelection {
  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;
  const header = headers.get(MODEL_TIER_HEADER)?.trim();
  const parsedTier = header ? TierSchema.safeParse(header) : undefined;
  if (parsedTier && !parsedTier.success) {
    throw new ModelSelectionError(`Invalid model tier: ${header}`);
  }
  if (model && parsedTier?.data) {
    throw new ModelSelectionError("Model and model tier are mutually exclusive");
  }
  const named = model ?? (parsedTier?.data ? undefined : defaults.model);
  if (named) return namedSelection(named, chains);
  const modelTier = parsedTier?.data ?? defaults.modelTier;
  return modelTier ? { kind: "tier", modelTier } : { kind: "default" };
}

function namedSelection(model: string, chains: readonly FallbackChain[]): GatewayModelSelection {
  if (isSmartRouterModelId(model)) return { kind: "smart-router" };
  const tier = aiDecideTierFromModelId(model);
  if (tier) return { kind: "ai-decide", tier };
  const chain = fallbackChain(chains, model);
  return chain ? { kind: "chain", chain } : { kind: "model", model };
}

/** The chain whose name or alias equals `model`, case-insensitively. */
export function fallbackChain(
  chains: readonly FallbackChain[],
  model: string,
): FallbackChain | undefined {
  const normalized = model.trim().toLowerCase();
  return chains.find((chain) =>
    virtualModelAliases(chain.name).some((alias) => alias.toLowerCase() === normalized),
  );
}

/** Whether an endpoint belongs to an AI Decide tier: every endpoint for auto, catalog members otherwise. */
export function inAiDecideTier(
  tier: AiDecideTier,
  endpoint: ServingEndpointSummary | undefined,
): boolean {
  return (
    tier === AI_DECIDE_AUTO_TIER ||
    endpoint?.catalog?.tiers?.some((membership) => membership.tier === tier) === true
  );
}

/** Chat models eligible for one AI Decide tier. */
export function aiDecideTierMembers(
  tier: AiDecideTier,
  targets: readonly ModelTarget[],
): ModelTarget[] {
  return targets.filter(
    (target) => target.capabilities.chat && inAiDecideTier(tier, target.endpoint),
  );
}

/** Listed endpoint for one AI Decide tier's virtual model. */
export function aiDecideVirtualEndpoint(tier: AiDecideTier): ServingEndpointSummary {
  const name = toModelDisplayName(tier);
  return {
    name: aiDecideModelId(tier),
    displayName: `AI Decide - ${name}`,
    description:
      tier === AI_DECIDE_AUTO_TIER
        ? "Uses Databricks AI Decide to choose a model and reasoning effort across every eligible catalog tier."
        : `Uses Databricks AI Decide to choose a model and reasoning effort within the ${name} catalog tier.`,
    task: "llm/v1/chat",
    modelSource: "foundation",
  };
}

/** AI Decide tiers that have at least one member among `endpoints`. */
export function aiDecideTiersFor(
  endpoints: readonly (ServingEndpointSummary | undefined)[],
): AiDecideTier[] {
  return AI_DECIDE_TIERS.filter((tier) =>
    endpoints.some((endpoint) => endpoint && inAiDecideTier(tier, endpoint)),
  );
}

/** Smart Router over the chat models it can route to. */
export function smartRouterModel(members: readonly ModelTarget[]): VirtualModel {
  return virtualModel({ endpoint: SMART_ROUTER_ENDPOINT, members, combine: "any" });
}

/** Listed endpoint for the Smart Router virtual model. */
export const SMART_ROUTER_ENDPOINT: ServingEndpointSummary = Object.freeze({
  name: SMART_ROUTER_MODEL_ID,
  displayName: "Smart Router",
  description: "Uses Databricks Smart Router to choose a model for each subagent task.",
  task: "llm/v1/chat",
  modelSource: "foundation",
});

/** One AI Decide virtual model per tier that has at least one eligible member. */
export function aiDecideModels(targets: readonly ModelTarget[]): VirtualModel[] {
  return aiDecideTiersFor(
    targets.filter(({ capabilities }) => capabilities.chat).map(({ endpoint }) => endpoint),
  ).map((tier) =>
    virtualModel({
      endpoint: aiDecideVirtualEndpoint(tier),
      members: aiDecideTierMembers(tier, targets),
      combine: "any",
    }),
  );
}

/** One fallback chain over its resolved members, which it tries in order. */
export function chainModel(chain: FallbackChain, members: readonly ModelTarget[]): VirtualModel {
  return virtualModel({
    endpoint: {
      name: chain.name,
      displayName: toModelDisplayName(chain.name),
      description: `Fallback chain ${chain.name}: ${members.map((member) => member.id).join(", ")}.`,
      task: "llm/v1/chat",
      modelSource: "foundation",
    },
    aliases: virtualModelAliases(chain.name),
    members,
    combine: "every",
  });
}

/**
 * Build a virtual model target. A router (`any`) offers what at least one
 * member supports; a chain (`every`) offers only what every member supports,
 * because any member may serve the request.
 */
function virtualModel(input: {
  readonly endpoint: ServingEndpointSummary;
  readonly aliases?: readonly string[];
  readonly members: readonly ModelTarget[];
  readonly combine: "any" | "every";
}): VirtualModel {
  const { members } = input;
  const all = input.combine === "every";
  const supports = (capability: keyof ModelCapabilities) =>
    all
      ? members.every((member) => member.capabilities[capability])
      : members.some((member) => member.capabilities[capability]);
  const routerTransport = (capability: keyof ModelCapabilities) => !all || supports(capability);
  const reasoningEfforts = supports("reasoning")
    ? Object.values(ReasoningEffort).filter((effort) =>
        all
          ? members.every((member) => member.reasoningEfforts.includes(effort))
          : members.some((member) => member.reasoningEfforts.includes(effort)),
      )
    : [];
  const defaultReasoningEffort = members[0]?.defaultReasoningEffort;
  return {
    members,
    target: {
      id: input.endpoint.name,
      aliases: [...(input.aliases ?? [input.endpoint.name])],
      displayName: input.endpoint.displayName ?? input.endpoint.name,
      endpoint: { ...input.endpoint },
      capabilities: {
        responses: routerTransport("responses"),
        openResponses: routerTransport("openResponses"),
        chat: true,
        anthropic: routerTransport("anthropic"),
        embeddings: false,
        aiGatewayCodex: routerTransport("aiGatewayCodex"),
        tools: supports("tools"),
        reasoning: reasoningEfforts.length > 0,
        streaming: routerTransport("streaming"),
        parallelTools: supports("parallelTools"),
        customTools: supports("customTools"),
        structuredOutput: supports("structuredOutput"),
        webSearch: supports("webSearch"),
        imageInput: supports("imageInput"),
        applyPatch: supports("applyPatch"),
      },
      reasoningEfforts,
      ...(all &&
      defaultReasoningEffort &&
      reasoningEfforts.includes(defaultReasoningEffort) &&
      members.every((member) => member.defaultReasoningEffort === defaultReasoningEffort)
        ? { defaultReasoningEffort }
        : {}),
    },
  };
}
