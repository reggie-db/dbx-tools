/**
 * OpenAI and Codex model-list payloads derived from the live registry.
 *
 * @module
 */

import {
  compareVersionTuples,
  endpointCapabilities,
  isOpenWeightsGpt,
  ModelFamily,
  modelFamily,
  modelFamilyRank,
  modelCatalogRecordFor,
  versionTuple,
} from "@dbx-tools/model";
import { aiDecideTierFromModelId, SMART_ROUTER_MODEL_ID } from "@dbx-tools/shared-model-gateway";
import type {
  CodexModel,
  CodexModelListResponse,
  ModelListResponse,
  ModelTarget,
  OpenAIModel,
  OpenAIModelListResponse,
} from "@dbx-tools/shared-model-gateway";

/**
 * Codex sends this as the system prompt for every gateway model. Codex's own
 * prompt asks its models for progress updates; without the same request,
 * models such as Claude chain tool calls and stay silent until the end.
 */
const CODEX_BASE_INSTRUCTIONS = [
  "You are a coding agent. Follow the user's instructions and use the available tools to work in the current repository.",
  "Keep the user informed while you work. Before a group of related tool calls, write one or two short sentences saying what you are about to do and why.",
  "After a finding or result that changes the plan, report the progress in a sentence before continuing.",
  "Skip an update for a trivial single read, and end with a concise summary of what changed and what is left.",
].join(" ");
const CODEX_VIRTUAL_PRIORITY_BASE = 9_000;
const CODEX_MODEL_PRIORITY_BASE = 10_000;
/**
 * Codex's own per-tool-output truncation, used unchanged. Every model in the
 * catalog bundled with Codex declares this policy, and Codex's catalog schema
 * requires the field.
 */
const CODEX_TOOL_OUTPUT_TRUNCATION = { mode: "tokens", limit: 10_000 } as const;
/** Input modalities Codex's catalog schema accepts; other catalog values are omitted. */
const CODEX_INPUT_MODALITIES: ReadonlySet<string> = new Set(["text", "image", "audio"]);
const CODEX_FAMILY_ORDER = [
  ModelFamily.Gpt,
  ...Object.values(ModelFamily).filter((family) => family !== ModelFamily.Gpt),
] as const;

const REASONING_DESCRIPTIONS: Readonly<Record<string, string>> = {
  none: "Disable explicit reasoning",
  minimal: "Use the smallest available reasoning budget",
  low: "Use a low reasoning budget",
  medium: "Use a medium reasoning budget",
  high: "Use a high reasoning budget",
  xhigh: "Use an extra-high reasoning budget",
  max: "Use the largest available reasoning budget",
};

/** Documented catalog token limits. A field is absent when the catalog does not publish it. */
export interface GatewayModelTokenLimits {
  readonly contextWindow?: number;
  readonly input?: number;
  readonly output?: number;
}
/**
 * Return documented catalog token limits. Unknown limits are never defaulted or
 * inferred from other token fields.
 *
 * A fallback chain (`every`) may send a request to any member, so it reports the
 * minimum per field only when every member documents that field. A router
 * (`any`) such as AI Decide picks a member whose documented limits fit each
 * request, so it reports the largest documented member limit; members without
 * one do not hide the others.
 */
export function gatewayModelTokenLimits(
  target: ModelTarget,
  members?: readonly ModelTarget[],
  combine: "any" | "every" = "every",
): GatewayModelTokenLimits {
  if (members) {
    const limits = members.map((member) => gatewayModelTokenLimits(member));
    const combined = (field: keyof GatewayModelTokenLimits): number | undefined => {
      const values = limits.map((value) => value[field]);
      if (combine === "any") {
        const documented = values.filter((value): value is number => value !== undefined);
        return documented.length > 0 ? Math.max(...documented) : undefined;
      }
      return values.length > 0 && values.every((value) => value !== undefined)
        ? Math.min(...values)
        : undefined;
    };
    const contextWindow = combined("contextWindow");
    const input = combined("input");
    const output = combined("output");
    return {
      ...(contextWindow !== undefined ? { contextWindow } : {}),
      ...(input !== undefined ? { input } : {}),
      ...(output !== undefined ? { output } : {}),
    };
  }
  const limits = modelCatalogRecordFor(target.endpoint ?? target.id)?.limits;
  const contextWindow = positiveTokenLimit(limits?.context);
  const input = positiveTokenLimit(limits?.input);
  const output = positiveTokenLimit(limits?.output);
  return {
    ...(contextWindow !== undefined ? { contextWindow } : {}),
    ...(input !== undefined ? { input } : {}),
    ...(output !== undefined ? { output } : {}),
  };
}

/** Options for {@link listModelsPayload}. */
export interface ListModelsPayloadOptions {
  /** Return the Codex catalogue instead of the OpenAI model list. */
  readonly codex: boolean;
  /** Virtual router models listed first, in this order. */
  readonly leading?: readonly ModelTarget[];
  /** Concrete members of each virtual model, keyed by virtual id, for limits and modalities. */
  readonly members?: ReadonlyMap<ModelTarget["id"], readonly ModelTarget[]>;
  /** Keep search ranking instead of catalogue ordering. */
  readonly preserveOrder?: boolean;
  readonly preferSystemModels?: boolean;
  /** Include the direct dbx-model-catalog record for each model. */
  readonly includeCatalog?: boolean;
}

/** Build the combined OpenAI and optional Codex model catalogue. */
export function listModelsPayload(
  targets: readonly ModelTarget[],
  options: ListModelsPayloadOptions & { readonly codex: true },
): CodexModelListResponse;
export function listModelsPayload(
  targets: readonly ModelTarget[],
  options: ListModelsPayloadOptions & { readonly codex: false },
): OpenAIModelListResponse;
export function listModelsPayload(
  targets: readonly ModelTarget[],
  options: ListModelsPayloadOptions,
): ModelListResponse;
export function listModelsPayload(
  targets: readonly ModelTarget[],
  options: ListModelsPayloadOptions,
): ModelListResponse {
  const { codex: includeCodex, members } = options;
  const preferSystemModels = options.preferSystemModels ?? false;
  const includeCatalog = options.includeCatalog ?? false;
  const available = targets
    .filter(
      (target) =>
        target.endpoint?.catalog?.status !== "deprecated" &&
        target.endpoint?.catalog?.status !== "retired",
    )
    .filter(
      (target) =>
        !includeCodex ||
        (target.capabilities.chat &&
          (target.endpoint === undefined || endpointCapabilities(target.endpoint).chat)),
    );
  if (!options.preserveOrder) {
    available.sort(
      includeCodex
        ? compareCodexCatalogueTargets
        : (left, right) => compareCatalogueTargets(left, right, (target) => target.displayName),
    );
  }
  const leading = options.leading ?? [];
  if (includeCodex) {
    return {
      models: [
        ...leading.map((target, index) =>
          codexModel(
            target,
            CODEX_VIRTUAL_PRIORITY_BASE + index,
            preferSystemModels,
            includeCatalog,
            members?.get(target.id),
            true,
          ),
        ),
        ...available.map((target, index) =>
          codexModel(
            target,
            CODEX_MODEL_PRIORITY_BASE + index,
            preferSystemModels,
            includeCatalog,
            members?.get(target.id),
          ),
        ),
      ],
    };
  }
  return {
    object: "list",
    data: [...leading, ...available].map((target) =>
      openAiModel(target, includeCatalog, members?.get(target.id), leading.includes(target)),
    ),
  };
}

function openAiModel(
  target: ModelTarget,
  includeCatalog: boolean,
  members: readonly ModelTarget[] | undefined,
  router: boolean,
): OpenAIModel {
  const limits = gatewayModelTokenLimits(target, members, router ? "any" : "every");
  const description = modelDescription(target);
  const task = members
    ? members.every((member) => member.endpoint?.task === members[0]?.endpoint?.task)
      ? members[0]?.endpoint?.task
      : undefined
    : target.endpoint?.task;
  return {
    id: target.id,
    object: "model",
    created: 0,
    owned_by: "databricks",
    name: target.displayName,
    ...(description ? { description } : {}),
    model_source: target.endpoint?.modelSource ?? "custom",
    task,
    ...(limits.contextWindow !== undefined ? { context_window: limits.contextWindow } : {}),
    ...(limits.input !== undefined ? { max_input_tokens: limits.input } : {}),
    ...(limits.output !== undefined ? { max_output_tokens: limits.output } : {}),
    reasoning_efforts: target.reasoningEfforts,
    ...(target.defaultReasoningEffort
      ? { default_reasoning_effort: target.defaultReasoningEffort }
      : {}),
    ...(includeCatalog ? { catalog: modelCatalogRecordFor(target.endpoint ?? target.id) } : {}),
    capabilities: {
      smart_router: router && target.id === SMART_ROUTER_MODEL_ID,
      ai_decide: router && aiDecideTierFromModelId(target.id) !== undefined,
      tools: target.capabilities.tools,
      chat: target.capabilities.chat,
      parallel_tools: target.capabilities.parallelTools,
      custom_tools: target.capabilities.customTools,
      structured_output: target.capabilities.structuredOutput,
      reasoning: target.reasoningEfforts,
      responses: target.capabilities.responses,
      open_responses: target.capabilities.openResponses,
      anthropic: target.capabilities.anthropic,
      embeddings: target.capabilities.embeddings,
      ai_gateway_codex: target.capabilities.aiGatewayCodex,
      streaming: target.capabilities.streaming,
      web_search: target.capabilities.webSearch,
      image_input: target.capabilities.imageInput,
      apply_patch: target.capabilities.applyPatch,
    },
  };
}

/** Codex `/v1/models` slug: the `system.ai.*` service when preferred, else the endpoint id. */
export function codexModelSlug(target: ModelTarget, preferSystemModels: boolean): string {
  if (target.id.includes("/")) return target.id;
  const model =
    preferSystemModels && target.capabilities.aiGatewayCodex && target.modelServiceName
      ? target.modelServiceName
      : target.id;
  return model.includes("/") ? model : `databricks/${model}`;
}

function codexModel(
  target: ModelTarget,
  priority: number,
  preferSystemModels: boolean,
  includeCatalog: boolean,
  members?: readonly ModelTarget[],
  router = false,
): CodexModel {
  const efforts = target.reasoningEfforts;
  const limits = gatewayModelTokenLimits(target, members, router ? "any" : "every");
  return {
    slug: codexModelSlug(target, preferSystemModels),
    display_name: codexDisplayName(target),
    description: modelDescription(target) ?? "Databricks model service",
    base_instructions: CODEX_BASE_INSTRUCTIONS,
    ...(includeCatalog ? { catalog: modelCatalogRecordFor(target.endpoint ?? target.id) } : {}),
    supported_reasoning_levels: efforts.map((effort) => ({
      effort,
      description: REASONING_DESCRIPTIONS[effort] ?? `Use the ${effort} reasoning budget`,
    })),
    ...(target.defaultReasoningEffort
      ? { default_reasoning_level: target.defaultReasoningEffort }
      : {}),
    shell_type: "unified_exec",
    visibility: "list",
    supported_in_api: true,
    priority,
    availability_nux: null,
    upgrade: null,
    support_verbosity: false,
    default_verbosity: null,
    apply_patch_tool_type: target.capabilities.customTools ? "freeform" : null,
    truncation_policy: CODEX_TOOL_OUTPUT_TRUNCATION,
    context_window: limits.contextWindow ?? null,
    // Codex compacts once its transcript reaches this count. The documented
    // input limit is the point past which Databricks rejects the request.
    ...(limits.input !== undefined ? { auto_compact_token_limit: limits.input } : {}),
    experimental_supported_tools: [],
    input_modalities: codexInputModalities(target, members),
    web_search_tool_type: "text",
    supports_search_tool: target.capabilities.webSearch,
    supports_image_detail_original: false,
  };
}

function codexInputModalities(target: ModelTarget, members?: readonly ModelTarget[]): string[] {
  const memberModalities = members?.map((member) => codexInputModalities(member));
  const modalities = memberModalities
    ? (memberModalities[0] ?? []).filter((modality) =>
        memberModalities.every((values) => values.includes(modality)),
      )
    : (target.endpoint?.catalog?.modalities.input ?? [
        "text",
        ...(target.capabilities.imageInput ? ["image"] : []),
      ]);
  return modalities.filter(
    (modality) =>
      CODEX_INPUT_MODALITIES.has(modality) &&
      (modality !== "image" || target.capabilities.imageInput),
  );
}

function modelDescription(target: ModelTarget): string | undefined {
  return target.endpoint?.description;
}

function positiveTokenLimit(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function codexDisplayName(target: ModelTarget): string {
  if (target.id.includes("/") && !/^(?:dbx|databricks)\//i.test(target.id)) {
    return target.displayName;
  }
  if (catalogueFamily(target) !== ModelFamily.Gpt) return target.displayName;
  const displayName = target.displayName.replace(/^gpt(?=[\s._-])/i, "GPT");
  return `Databricks ${displayName}`;
}

function compareCodexCatalogueTargets(left: ModelTarget, right: ModelTarget): number {
  const familyOrder = codexFamilyRank(left) - codexFamilyRank(right);
  if (familyOrder !== 0) return familyOrder;
  const modelKindOrder = codexModelKindRank(left) - codexModelKindRank(right);
  if (modelKindOrder !== 0) return modelKindOrder;
  const versionOrder = compareVersionTuples(codexVersion(right), codexVersion(left));
  if (versionOrder !== 0) return versionOrder;
  return compareCatalogueLabel(left.displayName, right.displayName);
}

function codexModelKindRank(target: ModelTarget): number {
  return [target.displayName, target.id, target.modelServiceName].some(
    (identity) => identity && isOpenWeightsGpt(identity),
  )
    ? 1
    : 0;
}

function codexFamilyRank(target: ModelTarget): number {
  const family = catalogueFamily(target);
  const index = family ? CODEX_FAMILY_ORDER.indexOf(family as ModelFamily) : -1;
  return index >= 0 ? index : CODEX_FAMILY_ORDER.length;
}

function codexVersion(target: ModelTarget): readonly number[] {
  return versionTuple(target.displayName);
}

/**
 * Order listed models in three groups: major-provider chat families, the
 * remaining chat models, then embeddings. Families keep a fixed provider
 * order; each family and the later groups sort by the published label
 * (`display_name` for Codex, `name` otherwise). Numeric segments sort
 * naturally so "Veo 3.1" precedes "Veo 3.10".
 */
function compareCatalogueTargets(
  left: ModelTarget,
  right: ModelTarget,
  label: (target: ModelTarget) => string,
): number {
  const group = catalogueGroup(left) - catalogueGroup(right);
  if (group !== 0) return group;
  const leftFamily = catalogueFamily(left);
  const rightFamily = catalogueFamily(right);
  if (leftFamily && rightFamily) {
    const familyOrder = modelFamilyRank(leftFamily) - modelFamilyRank(rightFamily);
    if (familyOrder !== 0) return familyOrder;
  }
  return compareCatalogueLabel(label(left), label(right));
}

function catalogueGroup(target: ModelTarget): number {
  if (isEmbeddingTarget(target)) return 2;
  return catalogueFamily(target) ? 0 : 1;
}

const IDENTITY_PREFIXES = new Set([
  "databricks",
  "system",
  "ai",
  "meta",
  "google",
  "openai",
  "anthropic",
]);

function catalogueFamily(target: ModelTarget): string | undefined {
  if (isEmbeddingTarget(target)) return undefined;
  for (const identity of [target.displayName, target.id, target.endpoint?.name]) {
    if (!identity) continue;
    const family = catalogueFamilyFromIdentity(identity);
    if (family) return family;
  }
  return undefined;
}

function catalogueFamilyFromIdentity(identity: string): string | undefined {
  const tokens = identity.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const start = tokens.find((token) => !IDENTITY_PREFIXES.has(token));
  if (!start) return undefined;
  if (start === "veo") return "gemini";
  const family = modelFamily(identity);
  return family && start === family ? family : undefined;
}

function isEmbeddingTarget(target: ModelTarget): boolean {
  return target.capabilities.embeddings === true || target.endpoint?.task === "llm/v1/embeddings";
}

function compareCatalogueLabel(left: string, right: string): number {
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}
