/** Native built-in result semantics; tool execution and model-visible results remain Mastra-owned. */
import type { Logger } from "@dbx-tools/shared-core";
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
  return {
    id: "builtin-tool-presentation",
    async processOutputStep(args) {
      for (const call of args.toolCalls ?? []) {
        const presentation = builtinToolPresentation(call.toolName);
        if (presentation) await emit(args, call.toolCallId, { ...presentation, phase: "before" });
      }
      return args.messageList;
    },
    async processToolResult(args) {
      const presentation = builtinToolPresentation(args.toolName, args.result);
      if (presentation) await emit(args, args.toolCallId, { ...presentation, phase: "after" });
      return args.messageList;
    },
  };
}
