/** TypeScript-owned model-family and serving capability policy. */

import type { ReasoningEffort, ServingEndpointSummary } from "@dbx-tools/shared-model";

import {
  compareVersionTuples,
  endpointCapabilities,
  supportsToolsByFamily,
  versionTuple,
} from "./classify.ts";

/** Recognized model families used by routing and provider policy. */
export const ModelFamily = {
  Claude: "claude",
  Gpt: "gpt",
  Gemini: "gemini",
  Llama: "llama",
  Grok: "grok",
  Deepseek: "deepseek",
  Qwen: "qwen",
  Glm: "glm",
  Kimi: "kimi",
  Gemma: "gemma",
  Inkling: "inkling",
  Bge: "bge",
  Gte: "gte",
} as const;

/** Recognized model family value. */
export type ModelFamily = (typeof ModelFamily)[keyof typeof ModelFamily];

const FAMILIES = Object.values(ModelFamily);
const OPEN_WEIGHT_FAMILIES = new Set<ModelFamily>([
  ModelFamily.Llama,
  ModelFamily.Deepseek,
  ModelFamily.Qwen,
  ModelFamily.Glm,
  ModelFamily.Kimi,
  ModelFamily.Gemma,
]);

const STANDARD: ReasoningEffort[] = ["low", "medium", "high"];
const GPT_5_6: ReasoningEffort[] = ["none", "low", "medium", "high", "xhigh", "max"];
const GPT_5_5_PRO: ReasoningEffort[] = ["medium", "high", "xhigh"];
const CLAUDE: ReasoningEffort[] = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const GEMINI: ReasoningEffort[] = ["minimal", "low", "medium", "high"];

interface ParsedModelName {
  family: ModelFamily;
  version: number[];
  model: string[];
}

/** Return the normalized family parsed from a model identity. */
export function modelFamily(name: string): ModelFamily | undefined {
  return parseModelName(name)?.family;
}

/** Rank a family by how major it is; unrecognized families sort last. */
export function modelFamilyRank(family: string): number {
  const index = FAMILIES.indexOf(family as ModelFamily);
  return index >= 0 ? index : FAMILIES.length;
}

/** Normalize a recognized model identity into family, version, and variant tokens. */
export function modelSearchQuery(name: string): string | undefined {
  const parsed = parseModelName(name);
  if (!parsed) return undefined;
  return [parsed.family, ...parsed.version.map(String), ...parsed.model].join(" ");
}

/**
 * Return whether `name` has native web search: an exact documented identity, or
 * a later {@link versionTuple} in the same family as a documented native
 * web-search model. Intra-family floors use the name digit parser so identities
 * like `databricks-claude-opus-4-8` and `system.ai.gpt-6-1-sol` compare.
 * Hosted GPT-OSS weights never inherit.
 */
export function inheritsNativeWebSearch(name: string, documented: Iterable<string>): boolean {
  const documentedKeys = documented instanceof Set ? documented : new Set(documented);
  const key = modelSearchQuery(name)?.replaceAll(" ", "-");
  if (key && documentedKeys.has(key)) return true;
  const family = modelFamily(name);
  if (!family || isOpenWeightsGpt(name)) return false;
  const version = versionTuple(name);
  if (isZeroVersion(version)) return false;
  let floor: readonly number[] | undefined;
  for (const entry of documentedKeys) {
    if (modelFamily(entry) !== family || isOpenWeightsGpt(entry)) continue;
    const documentedVersion = versionTuple(entry);
    if (isZeroVersion(documentedVersion)) continue;
    if (!floor || compareVersionTuples(documentedVersion, floor) < 0) {
      floor = documentedVersion;
    }
  }
  return floor !== undefined && compareVersionTuples(version, floor) >= 0;
}

/** Normalize a served-entity identity to its AI Gateway model-service name. */
export function modelServiceName(value: string | undefined): string | undefined {
  const normalized = value?.trim().replace(/^databricks\//, "");
  if (!normalized) return undefined;
  if (normalized.startsWith("system.ai.databricks-")) {
    return `system.ai.${normalized.slice("system.ai.databricks-".length)}`;
  }
  if (normalized.startsWith("databricks-")) {
    return `system.ai.${normalized.slice("databricks-".length)}`;
  }
  return normalized;
}

/** Protocol a gateway-only model is invoked with through Unity Gateway. */
export type UnityGatewayProtocol = "responses" | "chat" | "anthropic" | "embeddings";

/** Unity Gateway API types dbx-tools can invoke, keyed to their protocol. */
const UNITY_GATEWAY_PROTOCOLS: Readonly<Record<string, UnityGatewayProtocol>> = {
  "mlflow/v1/responses": "responses",
  "mlflow/v1/chat/completions": "chat",
  "anthropic/v1/messages": "anthropic",
  "mlflow/v1/embeddings": "embeddings",
};

/** Where to send a request for a model reachable only through Unity Gateway. */
export interface UnityGatewayRoute {
  /** Model service name to send as the request model. */
  readonly service: string;
  /** Protocol of the selected Unity Gateway API. */
  readonly protocol: UnityGatewayProtocol;
}

/**
 * Unity Gateway protocols in the order a model should use them: its native API
 * first. Claude on Unified Responses loses forced tool choice, structured output,
 * web search, custom tools and reasoning items, so it prefers Anthropic Messages.
 */
export function unityGatewayProtocols(
  endpoint: Pick<ServingEndpointSummary, "name" | "family" | "task">,
): readonly UnityGatewayProtocol[] {
  if (endpoint.task === "llm/v1/embeddings") return ["embeddings"];
  return (endpoint.family?.toLowerCase() ?? modelFamily(endpoint.name)) === ModelFamily.Claude
    ? ["anthropic", "responses", "chat"]
    : ["responses", "chat", "embeddings"];
}

/**
 * Return the Unity Gateway route for an endpoint that has no invocable serving
 * endpoint, or undefined when it has one or supports none of the protocols.
 *
 * It uses the first protocol of `preferred` (default: the model's native order,
 * {@link unityGatewayProtocols}) that the model service lists in
 * `unityGatewayApis`. Without a service listing, the first preferred protocol is
 * assumed available, as the model's documentation names only the service.
 */
export function unityGatewayRoute(
  endpoint:
    | Pick<
        ServingEndpointSummary,
        "name" | "family" | "task" | "unityGatewayOnly" | "modelServiceName" | "unityGatewayApis"
      >
    | undefined,
  preferred?: readonly UnityGatewayProtocol[],
): UnityGatewayRoute | undefined {
  if (!endpoint?.unityGatewayOnly || !endpoint.modelServiceName) return undefined;
  const order = preferred ?? unityGatewayProtocols(endpoint);
  const listed = endpoint.unityGatewayApis?.flatMap((api) => UNITY_GATEWAY_PROTOCOLS[api] ?? []);
  const protocol = listed ? order.find((candidate) => listed.includes(candidate)) : order[0];
  return protocol ? { service: endpoint.modelServiceName, protocol } : undefined;
}

/** Return the `system.ai.*` AI Gateway Codex service behind an endpoint, when one exists. */
export function systemModelService(
  endpoint: Pick<ServingEndpointSummary, "name" | "modelServiceName">,
): string | undefined {
  const service = modelServiceName(endpoint.modelServiceName);
  if (!service?.startsWith("system.ai.")) return undefined;
  const family = modelFamily(endpoint.name);
  return family === ModelFamily.Claude || family === ModelFamily.Gemini ? undefined : service;
}

/**
 * Return whether a request should use the `system.ai.*` service instead of the
 * serving endpoint. An exact endpoint id or exact service name always wins;
 * otherwise `preferSystemModels` decides.
 */
export function prefersSystemModelService(
  requested: string | undefined,
  endpointName: string,
  serviceName: string,
  preferSystemModels: boolean,
): boolean {
  const name = requested
    ?.trim()
    .replace(/^(?:dbx|databricks)\//i, "")
    .toLowerCase();
  if (name === endpointName.toLowerCase()) return false;
  if (name === serviceName.toLowerCase()) return true;
  return preferSystemModels;
}

/** Return whether an identity is hosted GPT-OSS rather than a GPT generation. */
export function isOpenWeightsGpt(name: string): boolean {
  return modelFamily(name) === "gpt" && /(?:^|[-_.])oss(?:[-_.]|$)/i.test(name);
}

/** Return whether policy recognizes a hosted identity as an open-weight model. */
export function isOpenWeightsModel(name: string): boolean {
  if (isOpenWeightsGpt(name)) return true;
  const family = modelFamily(name);
  return family !== undefined && OPEN_WEIGHT_FAMILIES.has(family);
}

function isZeroVersion(version: readonly number[]): boolean {
  return version.every((part) => (part ?? 0) === 0);
}

/** Return the reasoning efforts accepted by a model family. */
export function modelReasoningEfforts(name: string): ReasoningEffort[] {
  const normalized = name.toLowerCase();
  const parsed = parseModelName(name);
  let efforts: ReasoningEffort[] = [];
  if (parsed?.family === "gpt" && parsed.version.length > 0) {
    const [major = 0, minor = 0] = parsed.version;
    if (major >= 5) {
      efforts =
        major === 5 && minor === 5 && parsed.model.includes("pro")
          ? GPT_5_5_PRO
          : major === 5 && minor === 6
            ? GPT_5_6
            : STANDARD;
    }
  }
  if (parsed?.family === "gpt" && parsed.model.includes("oss")) efforts = STANDARD;
  if (parsed?.family === "claude") {
    const [major = 0, minor = 0] = parsed.version;
    if (major > 3 || (major === 3 && minor >= 7)) efforts = CLAUDE;
  }
  if (parsed?.family === "gemini") efforts = GEMINI;
  if (normalized.includes("codex") || /(?:^|[-_./])o(?:1|3|4)(?:[-_./]|$)/i.test(name)) {
    efforts = STANDARD;
  }
  return efforts;
}

/** Return whether policy verifies a complete tool-calling round trip. */
export function modelSupportsTools(name: string): boolean {
  return supportsToolsByFamily(name);
}

/** Return whether a discovered endpoint can be used for a tool-calling chat. */
export function endpointSupportsTools(endpoint: ServingEndpointSummary): boolean {
  const capabilities = endpointCapabilities(endpoint);
  return capabilities.chat && (endpoint.supportsTools ?? modelSupportsTools(endpoint.name));
}

/** Return whether a model requires Databricks' native Responses endpoint. */
export function isResponsesOnly(name: string): boolean {
  if (name.toLowerCase().includes("codex")) return true;
  const parsed = parseModelName(name);
  if (!parsed || parsed.family !== "gpt" || parsed.model.includes("oss")) return false;
  const [major = 0, minor = 0] = parsed.version;
  return major > 5 || (major === 5 && minor >= 4);
}

/** Return the Databricks inference protocol required by a model. */
export function modelServingApi(name: string): "chat" | "responses" {
  return isResponsesOnly(name) ? "responses" : "chat";
}

/**
 * API to call a chat model with when no client protocol has to be kept: a
 * Mastra agent, or a gateway request it translates.
 *
 * Claude uses Anthropic Messages; its Chat endpoint rejects images inside tool
 * results. OpenAI's hosted GPT and Codex models, and any model whose catalog
 * record lists Responses, use Responses. Every other model, including the open
 * weights gpt-oss, uses Chat Completions. A Unity Gateway-only model uses its
 * catalog route instead; see {@link unityGatewayRoute}.
 */
export function preferredServingApi(
  model: string | Pick<ServingEndpointSummary, "name" | "family" | "catalog">,
): "anthropic" | "responses" | "chat" {
  const endpoint = typeof model === "string" ? { name: model } : model;
  const family = endpoint.family?.toLowerCase() ?? modelFamily(endpoint.name);
  if (family === ModelFamily.Claude) return "anthropic";
  const name = endpoint.name.toLowerCase();
  const hostedGpt =
    (family === "gpt" || family === "openai") && !name.split(/[^a-z0-9]+/).includes("oss");
  if (hostedGpt || name.includes("codex") || endpoint.catalog?.capabilities.responses === true) {
    return "responses";
  }
  return "chat";
}

/** Derive provider-specific model names from a Databricks model identity. */
export function modelServiceNames(name: string): Record<string, string> {
  const parsed = parseModelName(name);
  if (!parsed) return {};
  const version = parsed.version.join(".");
  const suffix = parsed.model.length ? `-${parsed.model.join("-")}` : "";
  switch (parsed.family) {
    case "gpt":
      return parsed.model.includes("oss") ? {} : { openai: `gpt-${version}${suffix}` };
    case "claude": {
      const [variant, ...rest] = parsed.model;
      return variant
        ? { anthropic: `claude-${variant}-${version}${rest.length ? `-${rest.join("-")}` : ""}` }
        : {};
    }
    case "gemini":
    case "gemma":
      return { google: `${parsed.family}-${version}${suffix}` };
    case "glm":
      return { zhipu: `glm-${version}${suffix}` };
    case "grok":
      return { xai: `grok-${version}${suffix}` };
    case "llama":
      return { meta: `llama-${version}${suffix}` };
    case "qwen":
      return { alibaba: `qwen${version}${suffix}` };
    case "deepseek":
      return { deepseek: `deepseek-v${parsed.version[0] ?? ""}${suffix}` };
    case "kimi":
      return { moonshot: `kimi-k${parsed.version[0] ?? ""}${suffix}` };
    default:
      return {};
  }
}

function parseModelName(name: string): ParsedModelName | undefined {
  const tokens = name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  let familyIndex = -1;
  let family: ParsedModelName["family"] | undefined;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    const compactQwen = /^qwen(\d+)$/.exec(token);
    if (compactQwen) {
      familyIndex = index;
      family = "qwen";
      break;
    }
    if (FAMILIES.includes(token as ModelFamily)) {
      familyIndex = index;
      family = token as ParsedModelName["family"];
      break;
    }
  }
  if (!family || familyIndex < 0) return undefined;
  const remainder = tokens.slice(familyIndex + 1);
  const numeric = (value: string) => /^\d+$/.test(value);
  let versionStart = remainder.findIndex(numeric);
  if (family === "qwen" && /^qwen\d+$/.test(tokens[familyIndex]!)) {
    versionStart = 0;
    remainder.unshift(tokens[familyIndex]!.slice(4));
  }
  if (family === "deepseek") {
    const prefixed = remainder.findIndex((value) => /^v\d+$/.test(value));
    if (prefixed >= 0) remainder[prefixed] = remainder[prefixed]!.slice(1);
    versionStart = remainder.findIndex(numeric);
  }
  if (family === "kimi") {
    const prefixed = remainder.findIndex((value) => /^k\d+$/.test(value));
    if (prefixed >= 0) remainder[prefixed] = remainder[prefixed]!.slice(1);
    versionStart = remainder.findIndex(numeric);
  }
  if (versionStart < 0) return { family, version: [], model: remainder };
  const version: number[] = [];
  let cursor = versionStart;
  while (cursor < remainder.length && version.length < 2 && numeric(remainder[cursor]!)) {
    version.push(Number(remainder[cursor]));
    cursor += 1;
  }
  return {
    family,
    version,
    model: [...remainder.slice(0, versionStart), ...remainder.slice(cursor)],
  };
}

/** Documented way a model takes reasoning control in a request. */
export type ReasoningControl = "adaptive" | "budget" | "effort";

/**
 * How `endpoint`'s model documents reasoning control, from its catalog record:
 * `adaptive` (Anthropic `thinking.type: "adaptive"` plus an effort), `budget`
 * (`thinking.type: "enabled"` with `budget_tokens`) or `effort` (an effort level
 * only). Undefined when the record does not say.
 */
export function reasoningControl(
  endpoint: Pick<ServingEndpointSummary, "catalog"> | undefined,
): ReasoningControl | undefined {
  const reasoning = endpoint?.catalog?.capabilities.reasoning;
  return reasoning?.supported === true ? (reasoning.mode ?? undefined) : undefined;
}

/**
 * Rewrite Anthropic Messages `thinking` into the control `endpoint` documents.
 * An adaptive-only model rejects `{ type: "enabled", budget_tokens }`; the
 * request still asks for thinking, so it becomes `{ type: "adaptive" }` and the
 * effort, if any, stays in `output_config.effort`.
 */
export function adaptAnthropicThinking(
  endpoint: Pick<ServingEndpointSummary, "catalog"> | undefined,
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const thinking = body.thinking;
  if (typeof thinking !== "object" || thinking === null || Array.isArray(thinking)) return body;
  if ((thinking as { type?: unknown }).type !== "enabled") return body;
  if (reasoningControl(endpoint) !== "adaptive") return body;
  const { budget_tokens: _budget, ...rest } = thinking as Record<string, unknown>;
  return { ...body, thinking: { ...rest, type: "adaptive" } };
}
