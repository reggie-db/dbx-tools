/** Native built-in result semantics; tool execution and model-visible results remain Mastra-owned. */
import { boundedPayload, isRecord, type Logger, toLabel } from "@dbx-tools/shared-core";
import {
  type ActivityPresentationData,
  type NestedToolCallEvent,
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

/** Tools a Code Mode program calls, so one program can be told from the next. */
function codeModePresentation(
  args: unknown,
  result: unknown,
): ActivityPresentationData | undefined {
  const code = isRecord(args) && typeof args.code === "string" ? args.code : "";
  const names = new Set([...code.matchAll(/\bexternal_(\w+)\s*\(/g)].map(([, name]) => name!));
  const detail = [...names]
    .map((name) => toLabel(name))
    .join(", ")
    .slice(0, 160);
  // A failed program is returned as a result, not thrown as a tool error.
  const failed = isRecord(result) && result.success === false;
  if (!detail && !failed) return undefined;
  return {
    kind: "tool",
    ...(detail ? { detail } : {}),
    ...(failed ? { status: "warning" as const } : {}),
  };
}

/** The message a failed call left for the model; a thrown tool reaches no result hook. */
function toolErrorText(
  args: Pick<ProcessorMessageContext, "messageList">,
  toolCallId: string,
): string | undefined {
  for (const message of args.messageList.get.all.db()) {
    for (const part of message.content.parts) {
      if (part.type !== "tool-invocation" || part.toolInvocation.toolCallId !== toolCallId) {
        continue;
      }
      const { errorText } = part.toolInvocation as { errorText?: unknown };
      if (typeof errorText === "string") return errorText;
    }
  }
  return undefined;
}

const toolPresentation = (toolName: string, args: unknown, result?: unknown) =>
  toolName === "execute_typescript"
    ? codeModePresentation(args, result)
    : builtinToolPresentation(toolName, result);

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
  /** Announce a delegated agent's call under the call that delegated to it. */
  const nest = async (
    args: Pick<ProcessorMessageContext, "requestContext" | "writer">,
    call: Omit<NestedToolCallEvent, "type">,
  ) => {
    const parentCallId = delegatedBy(args);
    if (!parentCallId) return;
    const event: NestedToolCallEvent = {
      ...call,
      // Whole programs, since the client cannot format one that is cut off.
      type: "tool_call",
      input: boundedPayload(call.input, { stringLength: 16_000 }).value,
      ...("output" in call ? { output: boundedPayload(call.output).value } : {}),
    };
    await safeWriteProgress(log, args.writer, parentCallId, event, {}, `nested-call-${call.id}`);
  };
  type OpenCalls = Record<string, { toolName: string; input: unknown }>;
  return {
    id: "builtin-tool-presentation",
    async processOutputStep(args) {
      const open = (args.state.openCalls ??= {}) as OpenCalls;
      // A tool that threw has no result, so its call is still open at the next model step.
      for (const [id, call] of Object.entries(open)) {
        const error = toolErrorText(args, id) ?? "The tool failed without a message.";
        await nest(args, { id, ...call, status: "error", output: { error } });
        delete open[id];
      }
      for (const { toolCallId, toolName, args: input } of args.toolCalls ?? []) {
        open[toolCallId] = { toolName, input };
        await nest(args, { id: toolCallId, toolName, input, status: "running" });
        const presentation = toolPresentation(toolName, input);
        if (presentation) await emit(args, toolCallId, { ...presentation, phase: "before" });
      }
      return args.messageList;
    },
    async processToolResult(args) {
      const { toolCallId, toolName, args: input, result: output } = args;
      delete (args.state.openCalls as OpenCalls | undefined)?.[toolCallId];
      const status = isRecord(output) && output.isError === true ? "error" : "done";
      await nest(args, { id: toolCallId, toolName, input, output, status });
      const presentation = toolPresentation(toolName, input, output);
      if (presentation) await emit(args, toolCallId, { ...presentation, phase: "after" });
      return args.messageList;
    },
  };
}
