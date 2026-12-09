/** Caller-facing Mastra model routing and token-usage events. */

import { estimateModelTokenPrice } from "@dbx-tools/model";
import {
  MODEL_ROUTE_PART_TYPE,
  MODEL_USAGE_PART_TYPE,
  ModelRoutePartDataSchema,
  ModelUsagePartDataSchema,
  type ModelRoutePartData,
  type ModelUsagePartData,
} from "@dbx-tools/shared-mastra";
import type {
  InputProcessor,
  OutputProcessor,
  ProcessorMessageContext,
} from "@mastra/core/processors";
import type { RequestContext } from "@mastra/core/request-context";

import { FOLLOW_UP_RUN_ID_KEY } from "./follow-up-suggestions.ts";
import { MASTRA_MODEL_ROUTE_KEY, type MastraModelRoute } from "./serving.ts";

/** Minimal Mastra usage shape required to publish one cumulative snapshot. */
export type MastraTurnUsage = Partial<ModelUsagePartData["usage"]>;

/** Minimal custom writer supplied to Mastra's native `onFinish` callback. */
export interface MastraFinishWriter {
  custom(data: {
    type: `data-${string}`;
    data: unknown;
    transient?: boolean;
  }): void | Promise<void>;
}

/** Associate accepted input with its native run and retain available response diagnostics. */
export function buildModelUsageMessageProcessor(): InputProcessor & OutputProcessor {
  const persist = (
    { messageList, requestContext }: ProcessorMessageContext,
    usage: MastraTurnUsage,
  ) => {
    const runId = requestContext?.getRaw(FOLLOW_UP_RUN_ID_KEY);
    if (typeof runId !== "string" || !requestContext) return messageList;
    const data = modelUsagePartData(requestContext, usage, runId);
    const message = [...messageList.get.response.db()]
      .reverse()
      .find((entry) => entry.role === "assistant");
    if (data && message) {
      // Replace our snapshot through the native message API. Native merging
      // compares data contents as well as ids, so merge:true would append each
      // changed cumulative total instead of updating the prior snapshot.
      messageList.add(
        {
          ...message,
          content: {
            ...message.content,
            parts: [
              ...message.content.parts.filter((part) => part.type !== MODEL_USAGE_PART_TYPE),
              { type: MODEL_USAGE_PART_TYPE, id: runId, data },
            ],
          },
        },
        "response",
        { merge: false },
      );
    }
    return messageList;
  };
  return {
    id: "model-usage-history",
    processInput({ messageList, requestContext }) {
      const rawRunId = requestContext?.getRaw(FOLLOW_UP_RUN_ID_KEY);
      const runId = typeof rawRunId === "string" ? rawRunId : undefined;
      const data = runId && requestContext ? modelRoutePartData(requestContext, runId) : undefined;
      const message = [...messageList.get.input.db()]
        .reverse()
        .find((entry) => entry.role === "user");
      if (data && message) {
        // Durable Mastra saves accepted input before executing the run. Reuse
        // that write so an interrupted turn does not depend on a step flush.
        messageList.add(
          {
            ...message,
            content: {
              ...message.content,
              parts: [
                ...message.content.parts.filter((part) => part.type !== MODEL_ROUTE_PART_TYPE),
                { type: MODEL_ROUTE_PART_TYPE, id: runId, data },
              ],
            },
          },
          "input",
          { merge: false },
        );
      }
      return messageList;
    },
    processOutputStep(args) {
      const total: MastraTurnUsage = {};
      const keys = [
        "inputTokens",
        "outputTokens",
        "totalTokens",
        "reasoningTokens",
        "cachedInputTokens",
      ] as const satisfies readonly (keyof MastraTurnUsage)[];
      // Some native engines include the current step in steps; others supply
      // only prior steps. stepNumber is zero-based in both paths.
      for (const usage of [
        ...args.steps.slice(0, args.stepNumber).map((step) => step.usage),
        args.usage,
      ]) {
        for (const key of keys) {
          const value = usage[key];
          if (typeof value === "number") total[key] = (total[key] ?? 0) + value;
        }
      }
      return persist(args, total);
    },
  };
}

/** Build the validated caller-facing route event once model selection resolves. */
export function modelRoutePartData(
  requestContext: Pick<RequestContext, "get">,
  runId?: string,
): ModelRoutePartData | undefined {
  const route = requestContext.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute | undefined;
  if (!route) return undefined;
  const pricing = estimateModelTokenPrice(route.catalog ?? route.model, {})?.rate;
  return ModelRoutePartDataSchema.parse({
    ...(runId ? { runId } : {}),
    ...(route.requestedModel ? { requestedModel: route.requestedModel } : {}),
    model: route.model,
    selection: route.selection,
    ...(route.smartRouter ? { smartRouter: route.smartRouter } : {}),
    ...(route.aiDecide ? { aiDecide: route.aiDecide } : {}),
    ...(pricing ? { pricing } : {}),
  });
}

/** Build a validated caller-facing cumulative usage snapshot. */
export function modelUsagePartData(
  requestContext: Pick<RequestContext, "get">,
  usage: MastraTurnUsage,
  runId?: string,
): ModelUsagePartData | undefined {
  const route = requestContext.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute | undefined;
  if (!route) return undefined;
  const inputTokens = tokenCount(usage.inputTokens);
  const outputTokens = tokenCount(usage.outputTokens);
  const totalTokens = tokenCount(usage.totalTokens ?? inputTokens + outputTokens);
  const cachedInputTokens = tokenCount(usage.cachedInputTokens);
  const price = estimateModelTokenPrice(route.catalog ?? route.model, {
    inputTokens: Math.max(0, inputTokens - cachedInputTokens),
    outputTokens,
    cacheReadTokens: cachedInputTokens,
  });
  return ModelUsagePartDataSchema.parse({
    ...modelRoutePartData(requestContext, runId),
    usage: {
      inputTokens,
      outputTokens,
      totalTokens,
      ...(usage.reasoningTokens !== undefined
        ? { reasoningTokens: tokenCount(usage.reasoningTokens) }
        : {}),
      ...(usage.cachedInputTokens !== undefined ? { cachedInputTokens } : {}),
    },
    ...(price ? { estimatedCostDbu: price.price.dbu } : {}),
    ...(price?.price.usd !== undefined ? { estimatedCostUsd: price.price.usd } : {}),
  });
}

/** Emit the selected route through a Mastra custom writer. */
export async function emitModelRoutePart(
  requestContext: Pick<RequestContext, "get">,
  writer: MastraFinishWriter | undefined,
  runId?: string,
): Promise<void> {
  const data = modelRoutePartData(requestContext, runId);
  if (!data || !writer) return;
  await writer.custom({ type: MODEL_ROUTE_PART_TYPE, data });
}

/** Emit a persistent AI SDK data part through Mastra's native finish writer. */
export async function emitModelUsagePart(
  requestContext: Pick<RequestContext, "get">,
  usage: MastraTurnUsage,
  writer: MastraFinishWriter | undefined,
  runId?: string,
): Promise<void> {
  const data = modelUsagePartData(requestContext, usage, runId);
  if (!data || !writer) return;
  await writer.custom({ type: MODEL_USAGE_PART_TYPE, data });
}

function tokenCount(value: number | undefined): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value!)) : 0;
}
