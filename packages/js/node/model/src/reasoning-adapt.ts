/**
 * Reasoning effort on a model request: where each protocol keeps it, which
 * value a model accepts, and what to send after the model rejects one.
 *
 * @module
 */

import { isRecord, log, parse } from "@dbx-tools/shared-core";
import type {
  ClientProtocol,
  ReasoningEffort,
  ServingEndpointSummary,
} from "@dbx-tools/shared-model";

import {
  learnReasoningLevelsFromError,
  modelDefaultReasoningEffortFor,
  modelReasoningEffortsFor,
} from "./metadata.ts";
import { ModelFamily, modelFamily, type ReasoningControl } from "./policy.ts";
import {
  adaptRequestReasoning,
  adaptRequestReasoningEffort,
  parseReasoningEfforts,
  parseReasoningLevels,
  type AdaptedRequestReasoning,
} from "./reasoning-translation.ts";

/** A model request body in any client protocol. */
type RequestBody = Readonly<Record<string, unknown>>;

/** How Anthropic adaptive thinking appears in a response. */
export type ThinkingDisplay = "omitted" | "summarized" | "updates";

const THINKING_DISPLAYS: ReadonlySet<unknown> = new Set(["omitted", "summarized", "updates"]);

/**
 * Display that keeps Claude's adaptive thinking visible while it streams.
 *
 * Since Opus 4.7, Claude omits thinking text unless asked, so a client sees
 * nothing until the answer or a tool call starts. Every Claude model gets
 * `summarized`. Databricks accepts `updates` with its beta header, but on
 * Opus 5.6 it streams thinking blocks with empty text, with or without tools
 * (checked 2026-12-31), so it leaves the turn as silent as `omitted`.
 * Undefined for models other than Claude.
 */
export function thinkingDisplayFor(model: string): "summarized" | undefined {
  return modelFamily(model) === ModelFamily.Claude ? "summarized" : undefined;
}

/** The display a client set on Anthropic `thinking`, when it is one Anthropic defines. */
export function requestedThinkingDisplay(thinking: unknown): ThinkingDisplay | undefined {
  if (!isRecord(thinking) || !THINKING_DISPLAYS.has(thinking.display)) return undefined;
  return thinking.display as ThinkingDisplay;
}

/**
 * Anthropic `thinking` for a call to `model` that asks for `effort`: adaptive,
 * with the client's display or the one {@link thinkingDisplayFor} picks, when
 * the model documents adaptive control and the effort is not `none`. Undefined
 * otherwise; budgeted thinking needs a token budget the call does not carry.
 */
export function adaptiveThinkingFor(
  model: string,
  control: ReasoningControl | undefined,
  effort: unknown,
  display?: ThinkingDisplay,
): { readonly type: "adaptive"; readonly display?: ThinkingDisplay } | undefined {
  if (control !== "adaptive" || effort === undefined || effort === "none") return undefined;
  return withThinkingDisplay({ type: "adaptive", ...(display ? { display } : {}) }, model);
}

/**
 * Give adaptive `thinking` the display {@link thinkingDisplayFor} picks for
 * `model`. A display the client set is kept, and budget, disabled or other
 * thinking is returned unchanged.
 */
export function withThinkingDisplay<T>(thinking: T, model: string): T {
  if (!isRecord(thinking) || thinking.type !== "adaptive" || Object.hasOwn(thinking, "display")) {
    return thinking;
  }
  const display = thinkingDisplayFor(model);
  return display ? ({ ...thinking, display } as T) : thinking;
}

const logger = log.logger("model/reasoning");
const INVALID_ENCRYPTED_REASONING_PATTERN =
  /invalid encrypted reasoning|invalid_encrypted_content|encrypted content .+ could not be verified/i;
const REASONING_UNSUPPORTED_PATTERN = /does not support ['"]reasoning['"]/i;
const CHAT_TOOL_NONE_PATTERNS = [
  /(?:tool|function).{0,200}reasoning[_ ]effort.{0,80}(?:must be|needs? to be|is required to be|only accepts?).{0,30}['"]?none['"]?/is,
  /reasoning[_ ]effort.{0,80}(?:must be|needs? to be|is required to be|only accepts?).{0,30}['"]?none['"]?.{0,200}(?:tool|function)/is,
] as const;

/** Return the reasoning effort a request asks for as the client wrote it, in any protocol. */
export function requestedReasoningEffort(body: RequestBody): unknown {
  const { reasoning, output_config: outputConfig } = body;
  return (
    body.reasoning_effort ??
    (isRecord(reasoning) ? reasoning.effort : undefined) ??
    (isRecord(outputConfig) ? outputConfig.effort : undefined)
  );
}

/**
 * Replace every reasoning control in `body` with `effort`, written where
 * `protocol` reads it: `reasoning.effort` for Responses, `output_config.effort`
 * for Anthropic Messages, and `reasoning_effort` for Chat Completions. Strict
 * upstreams reject each other's fields.
 */
export function applyReasoningEffort(
  body: RequestBody,
  effort: ReasoningEffort | undefined,
  protocol: ClientProtocol,
): RequestBody {
  if (!effort) return body;
  const {
    reasoning,
    reasoning_effort: _effort,
    thinking,
    ...rest
  } = withoutOutputConfigEffort(body);
  if (protocol === "openai-responses") {
    return { ...rest, reasoning: { ...(isRecord(reasoning) ? reasoning : {}), effort } };
  }
  if (protocol !== "anthropic-messages") return { ...rest, reasoning_effort: effort };
  if (effort === "none") return rest;
  return {
    ...rest,
    ...(thinking === undefined ? {} : { thinking }),
    output_config: { ...(isRecord(rest.output_config) ? rest.output_config : {}), effort },
  };
}

/** Change the effort in `body` to one `model` accepts; the same body when it already is. */
export function adaptInferenceReasoning(
  model: string | ServingEndpointSummary,
  body: RequestBody,
): AdaptedRequestReasoning {
  const adapted = adaptRequestReasoningEffort(
    body,
    modelReasoningEffortsFor(model),
    modelDefaultReasoningEffortFor(model),
  );
  if (adapted.changed) {
    logger.debug("adapted reasoning effort before upstream", {
      model: typeof model === "string" ? model : (model.modelServiceName ?? model.name),
      effort: adapted.wireEffort,
    });
  }
  return adapted;
}

/**
 * On a reasoning-related 400, remove invalid replay state, remove unsupported
 * reasoning, or resolve the preferred ladder and produce a remapped retry body.
 * Returns `undefined` when no retry should occur.
 */
export async function learnAndAdaptReasoningRetry(input: {
  readonly model: string;
  readonly body: RequestBody;
  readonly response: Response;
  readonly previousWireEffort?: string;
  readonly allowChatToolNoneFallback?: boolean;
}): Promise<RequestBody | undefined> {
  if (input.response.ok || input.response.status !== 400) return undefined;

  const errorBody = parse(await input.response.clone().text());
  if (errorBody === undefined) return undefined;

  const serializedError = JSON.stringify(errorBody);
  if (INVALID_ENCRYPTED_REASONING_PATTERN.test(serializedError)) {
    const stripped = stripReasoningHistory(input.body);
    if (!stripped) return undefined;
    logger.info("retrying without invalid encrypted reasoning history", { model: input.model });
    return stripped;
  }

  if (REASONING_UNSUPPORTED_PATTERN.test(serializedError)) {
    const stripped = stripRequestReasoning(input.body);
    if (!stripped) return undefined;
    logger.info("retrying without unsupported reasoning", { model: input.model });
    return stripped;
  }

  if (
    input.allowChatToolNoneFallback === true &&
    Array.isArray(input.body.tools) &&
    input.body.tools.length > 0 &&
    CHAT_TOOL_NONE_PATTERNS.some((pattern) => pattern.test(serializedError))
  ) {
    logger.info("retrying direct tool chat with upstream-authorized none effort", {
      model: input.model,
    });
    return applyReasoningEffort(input.body, "none", "openai-chat");
  }

  const exactEfforts = parseReasoningEfforts(errorBody);
  if (exactEfforts.length > 0) {
    const adapted = adaptRequestReasoningEffort(
      input.body,
      exactEfforts,
      modelDefaultReasoningEffortFor(input.model),
    );
    if (!adapted.changed || adapted.wireEffort === input.previousWireEffort) return undefined;
    logger.info("retrying with exact upstream reasoning effort", {
      model: input.model,
      from: input.previousWireEffort,
      to: adapted.wireEffort,
    });
    return adapted.body;
  }

  if (parseReasoningLevels(errorBody).length === 0) return undefined;

  const levels = await learnReasoningLevelsFromError(input.model, errorBody);
  logger.info("resolved reasoning levels after upstream error", {
    model: input.model,
    levels,
  });

  const adapted = adaptRequestReasoning(input.body, levels);
  if (adapted.wireEffort === undefined || adapted.wireEffort === input.previousWireEffort) {
    return undefined;
  }

  logger.info("retrying with adapted reasoning effort", {
    model: input.model,
    from: input.previousWireEffort,
    to: adapted.wireEffort,
  });
  return adapted.body;
}

function stripReasoningHistory(body: RequestBody): RequestBody | undefined {
  if (!Array.isArray(body.input)) return undefined;
  const input = body.input.filter((item) => !isRecord(item) || item.type !== "reasoning");
  if (input.length === body.input.length) return undefined;
  return { ...body, input };
}

/** Return `body` without its reasoning settings, or undefined when it has none. */
function stripRequestReasoning(body: RequestBody): RequestBody | undefined {
  const { reasoning, reasoning_effort: effort, ...rest } = body;
  const stripped = withoutOutputConfigEffort(rest);
  return reasoning === undefined && effort === undefined && stripped === rest
    ? undefined
    : stripped;
}

/** Drop `output_config.effort`, and `output_config` itself when nothing else remains. */
function withoutOutputConfigEffort(body: RequestBody): RequestBody {
  const { output_config: outputConfig, ...rest } = body;
  if (!isRecord(outputConfig) || outputConfig.effort === undefined) return body;
  const { effort: _effort, ...config } = outputConfig;
  return Object.keys(config).length > 0 ? { ...rest, output_config: config } : rest;
}
