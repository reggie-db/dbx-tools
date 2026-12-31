/**
 * Pure capability-driven route selection for model-gateway requests.
 *
 * @module
 */

import { policy } from "@dbx-tools/model";
import { parseToolChoice } from "@dbx-tools/model-transport";
import { isRecord } from "@dbx-tools/shared-core";
import type {
  GatewayRoute,
  ModelTarget,
  RequestedFeatures,
  ResolveRouteInput,
  UpstreamProtocol,
} from "@dbx-tools/shared-model-gateway";
import type express from "express";

/** Error returned when preserving a requested protocol feature is impossible. */
export class UnsupportedGatewayFeatureError extends Error {
  readonly status = 400;

  /** `detail`, when set, follows the feature list as a second sentence. */
  constructor(
    readonly features: readonly string[],
    detail?: string,
  ) {
    super(
      `The selected model cannot preserve requested features: ${features.join(", ")}${
        detail ? `. ${detail}` : ""
      }`,
    );
    this.name = "UnsupportedGatewayFeatureError";
  }
}

/** Select the lowest-overhead upstream that preserves the client contract. */
export function resolveRoute(input: ResolveRouteInput): GatewayRoute {
  const { clientProtocol, features, target } = input;
  // The catalog marks models that reject or ignore a forced tool choice; GLM 5.x
  // ignores it and streams without end, so a forced request never reaches one.
  if (features.forcedToolChoice && target.capabilities.forcedToolChoice === false) {
    throw new UnsupportedGatewayFeatureError(
      ["tool_choice"],
      `${target.id} rejects or ignores a forced tool choice; send tool_choice: "auto" to use it`,
    );
  }
  if (features.encryptedAgentMessages && clientProtocol !== "openai-responses") {
    throw encryptedAgentMessagesError(target);
  }
  if (target.endpoint?.unityGatewayOnly) return resolveGatewayOnlyRoute(input);
  if (clientProtocol === "openai-embeddings") {
    if (!target.capabilities.embeddings) {
      throw new UnsupportedGatewayFeatureError(["embeddings"]);
    }
    return directRoute(input, "databricks-embeddings", target.id);
  }
  if (clientProtocol === "openai-responses") {
    rejectStatefulResponses(features);
    return preferredResponsesRoute(input, responsesRoutes(input));
  }

  if (clientProtocol === "openai-chat") {
    if (features.tools && target.capabilities.reasoning && target.capabilities.responses) {
      return translatedRoute(input);
    }
    if (target.capabilities.chat && supportsTools(target, features)) {
      return directRoute(input, "databricks-chat", target.id);
    }
    return translatedRoute(input);
  }

  if (target.capabilities.anthropic && supportsTools(target, features)) {
    return directRoute(input, "databricks-anthropic", target.id);
  }
  return translatedRoute(input);
}

/**
 * Models without a legacy endpoint use Unity Gateway. A client whose protocol is
 * the model's native gateway API (Anthropic Messages for Claude, Unified
 * Responses otherwise) passes through; every other client is translated onto that
 * native API.
 */
function resolveGatewayOnlyRoute(input: ResolveRouteInput): GatewayRoute {
  const { clientProtocol, features, target } = input;
  const gateway = policy.unityGatewayRoute(target.endpoint);
  if (clientProtocol === "openai-embeddings" || gateway?.protocol === "embeddings") {
    throw new UnsupportedGatewayFeatureError(["embeddings"]);
  }
  if (clientProtocol === "openai-responses") {
    rejectStatefulResponses(features);
    return preferredResponsesRoute(input, responsesRoutes(input));
  }
  if (
    clientProtocol === "anthropic-messages" &&
    gateway?.protocol === "anthropic" &&
    supportsTools(target, features)
  ) {
    return directRoute(input, "databricks-unity-gateway-anthropic", gateway.service);
  }
  return translatedRoute(input);
}

/** Feature name reported when no route can read a request's encrypted agent messages. */
const ENCRYPTED_AGENT_MESSAGE_FEATURE = "encrypted_agent_message";

/**
 * Every route that can serve a Responses request for `input.target`, in
 * preference order; translation is always last. The first one is the normal
 * choice. A probe sends each direct route separately to learn which can read
 * encrypted agent messages.
 */
export function responsesRoutes(input: ResolveRouteInput): GatewayRoute[] {
  const { features, target } = input;
  const routes: GatewayRoute[] = [];
  if (target.endpoint?.unityGatewayOnly) {
    const gateway = policy.unityGatewayRoute(target.endpoint);
    if (gateway?.protocol === "responses" && supportsDirectResponses(target, features)) {
      routes.push(directRoute(input, "databricks-unified-responses", gateway.service));
    }
    routes.push(translatedRoute(input));
    return routes;
  }
  const codex = canUseAiGatewayCodex(target, features);
  if (
    codex &&
    policy.prefersSystemModelService(
      input.requestedModel,
      target.id,
      target.modelServiceName!,
      input.preferSystemModels === true,
    )
  ) {
    routes.push(directRoute(input, "databricks-ai-gateway-codex", target.modelServiceName!));
  }
  if (target.capabilities.responses && supportsDirectResponses(target, features)) {
    routes.push(directRoute(input, "databricks-responses", target.id));
  }
  if (codex && !routes.some((route) => route.upstreamProtocol === "databricks-ai-gateway-codex")) {
    routes.push(directRoute(input, "databricks-ai-gateway-codex", target.modelServiceName!));
  }
  if (target.capabilities.openResponses && supportsOpenResponses(target, features)) {
    routes.push(directRoute(input, "databricks-open-responses", target.id));
  }
  routes.push(translatedRoute(input));
  return routes;
}

/**
 * The first of `routes`, or for a request with encrypted agent messages the
 * first route the target was probed to read them on. The ciphertext only
 * survives a direct route to a backend that holds its key; translation drops
 * it, and other backends reject it or ignore it.
 */
function preferredResponsesRoute(
  input: ResolveRouteInput,
  routes: readonly GatewayRoute[],
): GatewayRoute {
  if (!input.features.encryptedAgentMessages) return routes[0]!;
  const supported = input.target.capabilities.encryptedAgentMessages ?? [];
  const route = routes.find(
    ({ upstreamProtocol }) => upstreamProtocol !== "ai-sdk" && supported.includes(upstreamProtocol),
  );
  if (!route) throw encryptedAgentMessagesError(input.target);
  return route;
}

function encryptedAgentMessagesError(target: ModelTarget): UnsupportedGatewayFeatureError {
  return new UnsupportedGatewayFeatureError(
    [ENCRYPTED_AGENT_MESSAGE_FEATURE],
    `${target.id} has no route known to read Codex encrypted agent messages, such as a subagent task; choose a model that can`,
  );
}

/** True when a Responses input carries an agent message with encrypted content. */
function containsEncryptedAgentMessage(input: unknown): boolean {
  if (!Array.isArray(input)) return false;
  return input.some(
    (item) =>
      isRecord(item) &&
      item.type === "agent_message" &&
      Array.isArray(item.content) &&
      item.content.some(
        (part) =>
          isRecord(part) &&
          part.type === "encrypted_content" &&
          typeof part.encrypted_content === "string" &&
          part.encrypted_content.length > 0,
      ),
  );
}

/** Detect route-affecting features from an OpenAI or Anthropic request body. */
export function requestedFeatures(body: Readonly<Record<string, unknown>>): RequestedFeatures {
  const tools = Array.isArray(body.tools) ? body.tools : [];
  const toolRecords = tools.filter((tool): tool is Record<string, unknown> => isRecord(tool));
  const toolTypes = toolRecords.map((tool) => tool.type);
  const toolNames = toolRecords
    .map((tool) =>
      typeof tool.name === "string"
        ? tool.name
        : isRecord(tool.function) && typeof tool.function.name === "string"
          ? tool.function.name
          : undefined,
    )
    .filter((name): name is string => name !== undefined);
  const text = isRecord(body.text) ? body.text : {};
  const format = isRecord(text.format) ? text.format.type : text.format;
  const outputConfig = isRecord(body.output_config) ? body.output_config : {};
  return {
    background: body.background === true,
    customTools: toolTypes.some((type) => type === "custom"),
    parallelTools: body.parallel_tool_calls === true,
    previousResponse:
      typeof body.previous_response_id === "string" && body.previous_response_id.length > 0,
    reasoning:
      isRecord(body.reasoning) ||
      body.reasoning_effort !== undefined ||
      isRecord(body.thinking) ||
      outputConfig.effort !== undefined,
    storage: body.store === true,
    structuredOutput: format !== undefined && format !== "text",
    tools: tools.length > 0,
    unsupportedOpenResponsesTools: toolTypes.some(
      (type) => type !== "function" && type !== "web_search" && type !== "web_search_preview",
    ),
    webSearch: toolTypes.some((type) => type === "web_search" || type === "web_search_preview"),
    imageInput: containsImageInput(body.input) || containsImageInput(body.messages),
    applyPatch: toolNames.some((name) => /^apply[_-]?patch$/i.test(name)),
    ...(tools.length > 0 && parseToolChoice(body.tool_choice)?.mode === "required"
      ? { forcedToolChoice: true }
      : {}),
    ...(containsEncryptedAgentMessage(body.input) ? { encryptedAgentMessages: true } : {}),
  };
}

/** Return whether a request selects Codex compatibility behavior. */
export function isCodexRequest(request: express.Request): boolean {
  if (request.header("originator")?.toLowerCase().includes("codex") === true) return true;
  const clientVersion = request.query.client_version;
  return typeof clientVersion === "string" && clientVersion.trim().length > 0;
}

function directRoute(
  input: ResolveRouteInput,
  upstreamProtocol: Exclude<UpstreamProtocol, "ai-sdk">,
  upstreamModel: string,
): GatewayRoute {
  return {
    clientProtocol: input.clientProtocol,
    upstreamProtocol,
    target: input.target,
    upstreamModel,
    translateRequest: false,
    translateResponse: false,
  };
}

function translatedRoute(input: ResolveRouteInput): GatewayRoute {
  return {
    clientProtocol: input.clientProtocol,
    upstreamProtocol: "ai-sdk",
    target: input.target,
    upstreamModel: input.target.id,
    translateRequest: true,
    translateResponse: true,
  };
}

function supportsDirectResponses(target: ModelTarget, features: RequestedFeatures): boolean {
  return (
    supportsTools(target, features) &&
    (!features.customTools || target.capabilities.customTools) &&
    (!features.structuredOutput || target.capabilities.structuredOutput)
  );
}

function supportsOpenResponses(target: ModelTarget, features: RequestedFeatures): boolean {
  return (
    supportsTools(target, features) &&
    !features.customTools &&
    !features.previousResponse &&
    !features.storage &&
    !features.background &&
    !features.unsupportedOpenResponsesTools &&
    (!features.webSearch || target.capabilities.webSearch) &&
    (!features.structuredOutput || target.capabilities.structuredOutput)
  );
}

function supportsTools(target: ModelTarget, features: RequestedFeatures): boolean {
  return (
    (!features.tools || target.capabilities.tools) &&
    (!features.parallelTools || target.capabilities.parallelTools)
  );
}

function rejectStatefulResponses(features: RequestedFeatures): void {
  const unsupported = [
    ...(features.previousResponse ? ["previous_response_id"] : []),
    ...(features.storage ? ["store"] : []),
    ...(features.background ? ["background"] : []),
  ];
  if (unsupported.length > 0) throw new UnsupportedGatewayFeatureError(unsupported);
}

function canUseAiGatewayCodex(target: ModelTarget, features: RequestedFeatures): boolean {
  return (
    Boolean(target.capabilities.aiGatewayCodex && target.modelServiceName) &&
    supportsDirectResponses(target, features)
  );
}

function containsImageInput(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsImageInput);
  if (!isRecord(value)) return false;
  const type = typeof value.type === "string" ? value.type.toLowerCase() : "";
  if (type.includes("image")) return true;
  return Object.entries(value).some(
    ([key, nested]) => key !== "arguments" && key !== "input" && containsImageInput(nested),
  );
}
