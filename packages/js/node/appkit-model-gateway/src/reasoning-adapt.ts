/**
 * Reasoning-effort adaptation for gateway round trips.
 *
 * Proactively remaps client efforts onto the known ladder, then on a single
 * unsupported-value 400 resolves the preferred published-or-learned ladder
 * and retries once.
 *
 * @module
 */

import {
  adaptRequestReasoningEffort,
  learnReasoningLevelsFromError,
  modelDefaultReasoningEffortFor,
  modelReasoningEffortsFor,
  adaptRequestReasoning,
  parseReasoningEfforts,
  parseReasoningLevels,
} from "@dbx-tools/model";
import { isRecord, log } from "@dbx-tools/shared-core";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";

const logger = log.logger("appkit/model-gateway/reasoning");
const INVALID_ENCRYPTED_REASONING_PATTERN =
  /invalid encrypted reasoning|invalid_encrypted_content|encrypted content .+ could not be verified/i;
const REASONING_UNSUPPORTED_PATTERN = /does not support ['"]reasoning['"]/i;
const CHAT_TOOL_NONE_PATTERNS = [
  /(?:tool|function).{0,200}reasoning[_ ]effort.{0,80}(?:must be|needs? to be|is required to be|only accepts?).{0,30}['"]?none['"]?/is,
  /reasoning[_ ]effort.{0,80}(?:must be|needs? to be|is required to be|only accepts?).{0,30}['"]?none['"]?.{0,200}(?:tool|function)/is,
] as const;

/** Result of the first proactive adaptation pass. */
export interface AdaptedInferenceBody {
  readonly body: Readonly<Record<string, unknown>>;
  readonly wireEffort?: string;
  readonly changed: boolean;
}

/** Adapt a request body onto the current known ladder for `model`. */
export function adaptInferenceReasoning(
  model: string | ServingEndpointSummary,
  body: Readonly<Record<string, unknown>>,
): AdaptedInferenceBody {
  const modelId = typeof model === "string" ? model : (model.modelServiceName ?? model.name);
  const adapted = adaptRequestReasoningEffort(
    body,
    modelReasoningEffortsFor(model),
    modelDefaultReasoningEffortFor(model),
  );
  if (adapted.changed) {
    logger.debug("adapted reasoning effort before upstream", {
      model: modelId,
      effort: adapted.wireEffort,
    });
  }
  return {
    body: adapted.body,
    wireEffort: adapted.wireEffort,
    changed: adapted.changed,
  };
}

/**
 * On a reasoning-related 400, remove invalid replay state, remove unsupported
 * reasoning, or resolve the preferred ladder and produce a remapped retry body.
 * Returns `undefined` when no retry should occur.
 */
export async function learnAndAdaptReasoningRetry(input: {
  readonly model: string;
  readonly body: Readonly<Record<string, unknown>>;
  readonly response: Response;
  readonly previousWireEffort?: string;
  readonly allowChatToolNoneFallback?: boolean;
}): Promise<Readonly<Record<string, unknown>> | undefined> {
  if (input.response.ok || input.response.status !== 400) return undefined;

  let errorBody: unknown;
  try {
    errorBody = JSON.parse(await input.response.clone().text());
  } catch {
    return undefined;
  }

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
    return withChatReasoningEffort(input.body, "none");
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

function withChatReasoningEffort(
  body: Readonly<Record<string, unknown>>,
  effort: string,
): Readonly<Record<string, unknown>> {
  const next: Record<string, unknown> = { ...body, reasoning_effort: effort };
  delete next.reasoning;
  delete next.output_config;
  return next;
}

function stripReasoningHistory(
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> | undefined {
  if (!Array.isArray(body.input)) return undefined;
  const input = body.input.filter((item) => !isRecord(item) || item.type !== "reasoning");
  if (input.length === body.input.length) return undefined;
  return { ...body, input };
}

function stripRequestReasoning(
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> | undefined {
  if (!Object.hasOwn(body, "reasoning") && !Object.hasOwn(body, "reasoning_effort")) {
    if (!Object.hasOwn(body, "output_config")) return undefined;
  }
  const stripped = { ...body };
  delete stripped.reasoning;
  delete stripped.reasoning_effort;
  if (isRecord(stripped.output_config)) {
    const outputConfig = { ...stripped.output_config };
    delete outputConfig.effort;
    if (Object.keys(outputConfig).length > 0) stripped.output_config = outputConfig;
    else delete stripped.output_config;
  }
  return stripped;
}
