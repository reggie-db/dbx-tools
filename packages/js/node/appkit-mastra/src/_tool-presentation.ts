/** Native built-in result semantics; tool execution and model-visible results remain Mastra-owned. */
import { isRecord, type Logger, toLabel } from "@dbx-tools/shared-core";
import {
  type ActivityPresentationData,
  type ToolStatusProgressEvent,
} from "@dbx-tools/shared-mastra";
import type {
  OutputProcessor,
  ProcessorMessageContext,
  ProcessToolResultArgs,
} from "@mastra/core/processors";
import { z } from "zod";
import { MASTRA_DELEGATION_CALL_KEY } from "./request-context.ts";
import { safeWriteProgress } from "./writer.ts";

// Mastra 1.86 exposes hook args, but not the private built-in tools' result schemas.
// This boundary reads only semantic evidence; all other native fields remain untouched.
const EvidenceSchema = z
  .object({
    success: z
      .boolean()
      .optional()
      .catch(undefined)
      .describe("Native structured success flag, where supplied."),
    loadedCount: z
      .number()
      .optional()
      .catch(undefined)
      .describe("Native batch load count; validated as a positive safe integer before labeling."),
    loaded: z
      .array(z.string())
      .optional()
      .catch(undefined)
      .describe("Native auto-load or batch-load results."),
    notFound: z
      .array(z.string())
      .optional()
      .catch(undefined)
      .describe("Unresolved batch targets which prevent success-only labeling."),
    results: z
      .array(z.object({ name: z.string().describe("Native result name.") }).passthrough())
      .optional()
      .catch(undefined)
      .describe("Structured search results, excluding prose-derived counts."),
    skillName: z
      .string()
      .optional()
      .catch(undefined)
      .describe("Native skill identity for contextual labels."),
  })
  .passthrough()
  .describe("Minimal observed fields of private Mastra built-in results.");

const counted = (verb: string, count: number, noun: string): string =>
  `${verb} ${count} ${noun}${count === 1 ? "" : "s"}`;

/** Resolve before/after labels only for the native built-ins with verified result shapes. */
export function builtinToolPresentation(
  toolName: ProcessToolResultArgs["toolName"],
  result?: ProcessToolResultArgs["result"],
): ActivityPresentationData | undefined {
  const kind =
    toolName === "load_tool"
      ? "tool"
      : toolName === "search_tools"
        ? "search"
        : ["load_skill", "search_skills", "skill", "skill_search", "skill_read"].includes(toolName)
          ? "skill"
          : undefined;
  if (!kind) return undefined;
  const fallback =
    toolName === "load_tool"
      ? "Load Tool"
      : toolName === "search_tools"
        ? "Search Tools"
        : toolName === "load_skill"
          ? "Loading skill"
          : toolName === "search_skills" || toolName === "skill_search"
            ? "Search Skills"
            : toolName === "skill_read"
              ? "Read skill file"
              : "Read skill";
  const base: ActivityPresentationData = { kind, label: fallback };
  if (result === undefined || ["skill", "skill_search", "skill_read"].includes(toolName)) {
    return base;
  }
  const parsed = EvidenceSchema.safeParse(result);
  if (!parsed.success) return base;
  const data = parsed.data;
  if (data.success === false) return { ...base, status: "error" };
  if (data.notFound?.length) return { ...base, status: "warning" };
  if (
    toolName === "load_tool" &&
    data.success === true &&
    Number.isSafeInteger(data.loadedCount) &&
    data.loadedCount! > 0
  ) {
    return { ...base, label: counted("Loaded", data.loadedCount!, "tool") };
  }
  if (toolName === "search_tools" && data.results) {
    return {
      ...base,
      label:
        data.loaded !== undefined
          ? data.loaded.length
            ? counted("Loaded", data.loaded.length, "tool")
            : "No tools loaded"
          : data.results.length
            ? counted("Found", data.results.length, "tool")
            : "No tools found",
    };
  }
  if (toolName === "search_skills" && data.results) {
    return {
      ...base,
      label: data.results.length
        ? counted("Found", data.results.length, "skill")
        : "No skills found",
    };
  }
  if (toolName === "load_skill" && data.success === true) {
    return {
      ...base,
      label: "Skill ready",
      ...(data.skillName ? { detail: data.skillName } : {}),
      details: "none",
    };
  }
  return base;
}

/** Longest step detail; it sits beside the step name on one line. */
const STEP_DETAIL_MAX_LENGTH = 160;

/** Name the tools a Code Mode program calls, so its steps can be told apart. */
function stepDetail(args: unknown): string | undefined {
  if (!isRecord(args) || typeof args.code !== "string") return undefined;
  const names = new Set([...args.code.matchAll(/\bexternal_(\w+)\s*\(/g)].map(([, name]) => name!));
  const detail = [...names].map((name) => toLabel(name)).join(", ");
  return detail ? detail.slice(0, STEP_DETAIL_MAX_LENGTH) : undefined;
}

/** The delegating tool call, when this agent runs for another one. */
const delegatedBy = (args: Pick<ProcessorMessageContext, "requestContext">): string | undefined => {
  const id = args.requestContext?.get(MASTRA_DELEGATION_CALL_KEY);
  return typeof id === "string" && id ? id : undefined;
};

/** Publish correlated lifecycle snapshots; the native durable writer owns persistence. */
export function buildToolPresentationProcessor(log: Logger): OutputProcessor {
  const emit = async (
    args: ProcessorMessageContext,
    toolCallId: string,
    presentation: ActivityPresentationData,
  ) => {
    const event: ToolStatusProgressEvent = {
      type: "tool_status",
      status: "presentation",
      message: presentation.label ?? "",
      presentation,
    };
    const id = `tool-presentation-${toolCallId}`;
    await safeWriteProgress(log, args.writer, toolCallId, event, {}, id);
  };
  // One small row per delegated tool call; the delegating agent's view receives no payloads.
  const step = async (
    args: Pick<ProcessorMessageContext, "writer">,
    parentCallId: string,
    call: { toolCallId: string; toolName: string; args: unknown },
    status: NonNullable<ToolStatusProgressEvent["step"]>["status"],
    failure?: string,
  ) => {
    const detail = failure ?? stepDetail(call.args);
    const event: ToolStatusProgressEvent = {
      type: "tool_status",
      status: "step",
      message: builtinToolPresentation(call.toolName)?.label ?? toLabel(call.toolName),
      ...(detail ? { detail: detail.slice(0, STEP_DETAIL_MAX_LENGTH) } : {}),
      step: { id: call.toolCallId, status },
    };
    const id = `delegated-step-${call.toolCallId}`;
    await safeWriteProgress(log, args.writer, parentCallId, event, {}, id);
  };
  return {
    id: "builtin-tool-presentation",
    async processOutputStep(args) {
      const parentCallId = delegatedBy(args);
      // A tool that threw has no result, so its step is still open at the next model step.
      const open = (args.state.openSteps ?? {}) as Record<string, string>;
      if (parentCallId) {
        for (const [toolCallId, toolName] of Object.entries(open)) {
          await step(args, parentCallId, { toolCallId, toolName, args: undefined }, "warning");
          delete open[toolCallId];
        }
        args.state.openSteps = open;
      }
      for (const call of args.toolCalls ?? []) {
        if (parentCallId) {
          open[call.toolCallId] = call.toolName;
          await step(args, parentCallId, call, "running");
          continue;
        }
        const presentation = builtinToolPresentation(call.toolName);
        if (presentation) await emit(args, call.toolCallId, { ...presentation, phase: "before" });
      }
      return args.messageList;
    },
    async processToolResult(args) {
      const parentCallId = delegatedBy(args);
      if (parentCallId) {
        // Code Mode reports a failed program as a result rather than a tool error.
        const result = isRecord(args.result) ? args.result : undefined;
        const failed = result?.success === false || result?.isError === true;
        const error = isRecord(result?.error) ? result.error.message : undefined;
        delete (args.state.openSteps as Record<string, string> | undefined)?.[args.toolCallId];
        await step(
          args,
          parentCallId,
          args,
          failed ? "warning" : "complete",
          typeof error === "string" ? error : undefined,
        );
        return args.messageList;
      }
      const presentation = builtinToolPresentation(args.toolName, args.result);
      if (presentation) await emit(args, args.toolCallId, { ...presentation, phase: "after" });
      return args.messageList;
    },
  };
}
