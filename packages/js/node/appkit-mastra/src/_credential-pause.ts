/**
 * Pause a run when the user's credential cannot carry its next step.
 *
 * Mastra suspends only from a tool call. When a model step lacks a usable
 * credential, the wrapped model therefore answers with one call to an internal
 * tool, which suspends like every other user-scoped tool. The step after it runs
 * with the continuing request's credential. The model never sees that tool.
 *
 * @module
 */
import {
  CREDENTIAL_MARGIN_MS,
  type CallerRequestContext,
  type CallerToolContext,
  isCredentialRejection,
  ReauthRequiredError,
  type ResolvedCaller,
  stampedCaller,
  withCaller,
} from "@dbx-tools/appkit";
import type { DatabricksLanguageModel } from "@dbx-tools/model-transport";
import { ReauthResumeDataSchema, ReauthSuspendPayloadSchema } from "@dbx-tools/shared-core";
import type { InputProcessor, ProcessInputStepResult } from "@mastra/core/processors";
import { type CodeModeTransport, createTool } from "@mastra/core/tools";
import { WORKSPACE_TOOLS } from "@mastra/core/workspace";
import { type LanguageModelMiddleware, wrapLanguageModel } from "ai";
import { z } from "zod";

/** Internal tool that holds a run until the user continues it. */
export const CREDENTIAL_PAUSE_TOOL_ID = "refresh_databricks_sign_in";

const PauseInputSchema = z
  .object({ trigger: ReauthSuspendPayloadSchema.shape.trigger })
  .describe("Why the model step cannot use the current credential.");

/** Tool behind {@link pausableModel}. Continuing it only confirms a current user credential. */
export const credentialPauseTool = createTool({
  id: CREDENTIAL_PAUSE_TOOL_ID,
  description: "Wait for the signed-in user's current Databricks credential.",
  inputSchema: PauseInputSchema,
  resumeSchema: ReauthResumeDataSchema,
  execute: async ({ trigger }, context) => {
    const call = context as CallerToolContext | undefined;
    const continued = ReauthResumeDataSchema.safeParse(call?.agent?.resumeData).success;
    return withCaller(
      call,
      { tool: CREDENTIAL_PAUSE_TOOL_ID, policy: "obo-required", budgetMs: false },
      () => {
        if (continued) return { continued: true };
        throw new ReauthRequiredError(
          trigger,
          "The signed-in user's Databricks credential must be refreshed. Continue from a new request.",
        );
      },
    );
  },
});

type CallOptions = Parameters<DatabricksLanguageModel["doStream"]>[0];
type StreamPart =
  Awaited<ReturnType<DatabricksLanguageModel["doStream"]>>["stream"] extends ReadableStream<
    infer Part
  >
    ? Part
    : never;

const isPausePart = (part: { type: string }) =>
  "toolName" in part && part.toolName === CREDENTIAL_PAUSE_TOOL_ID;

/** Whether this call directly follows a pause, so pausing again could repeat forever. */
function followsPause({ prompt }: CallOptions): boolean {
  const last = prompt.at(-1);
  return last?.role === "tool" && last.content.some(isPausePart);
}

/** Remove the internal tool and its calls from what the model receives. */
function hidePause(params: CallOptions): CallOptions {
  const tools = params.tools?.filter((tool) => tool.name !== CREDENTIAL_PAUSE_TOOL_ID);
  const { tools: _tools, toolChoice, ...rest } = params;
  return {
    ...rest,
    ...(tools?.length ? { tools, ...(toolChoice ? { toolChoice } : {}) } : {}),
    prompt: params.prompt.flatMap((message): CallOptions["prompt"] => {
      if (message.role !== "assistant" && message.role !== "tool") return [message];
      const content = (message.content as Array<{ type: string }>).filter(
        (part) => !isPausePart(part),
      );
      return content.length ? [{ ...message, content } as typeof message] : [];
    }),
  };
}

const pauseUsage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};
const pauseFinish = { unified: "tool-calls" as const, raw: undefined };

function pauseCall(trigger: z.infer<typeof PauseInputSchema>["trigger"]) {
  return {
    type: "tool-call" as const,
    toolCallId: `credential-${crypto.randomUUID()}`,
    toolName: CREDENTIAL_PAUSE_TOOL_ID,
    input: JSON.stringify({ trigger }),
  };
}

/**
 * Make a run's model pause instead of failing when `caller`'s user credential is
 * about to expire or Databricks rejects it. Models that use the app's own
 * credential are returned unchanged. The host agent must offer
 * {@link credentialPauseTool} and {@link credentialPauseProcessor}.
 */
export function pausableModel(
  model: DatabricksLanguageModel,
  caller: ResolvedCaller | undefined,
): DatabricksLanguageModel {
  if (caller?.auth !== "obo") return model;
  const step = async <T>(
    params: CallOptions,
    run: () => PromiseLike<T>,
    pause: (call: ReturnType<typeof pauseCall>) => T,
  ): Promise<T> => {
    const canPause = params.tools?.some((tool) => tool.name === CREDENTIAL_PAUSE_TOOL_ID);
    if (!canPause || followsPause(params)) return run();
    // Databricks checks the credential when a request starts, not while it streams.
    if (caller.expiry?.covers(CREDENTIAL_MARGIN_MS) === false) return pause(pauseCall("expiring"));
    try {
      return await run();
    } catch (error) {
      if (!(await isCredentialRejection(caller, error))) throw error;
      return pause(pauseCall("rejected"));
    }
  };
  const middleware: LanguageModelMiddleware = {
    wrapStream: ({ params, model: inner }) =>
      step(
        params,
        () => inner.doStream(hidePause(params)),
        (call) => ({
          stream: new ReadableStream<StreamPart>({
            start(controller) {
              controller.enqueue({ type: "stream-start", warnings: [] });
              controller.enqueue(call);
              controller.enqueue({ type: "finish", finishReason: pauseFinish, usage: pauseUsage });
              controller.close();
            },
          }),
        }),
      ),
    wrapGenerate: ({ params, model: inner }) =>
      step(
        params,
        () => inner.doGenerate(hidePause(params)),
        (call) => ({
          content: [call],
          finishReason: pauseFinish,
          usage: pauseUsage,
          warnings: [],
        }),
      ),
  };
  return wrapLanguageModel({ model, middleware }) as DatabricksLanguageModel;
}

/** Workspace tools that change nothing, so a rejected call may run again. */
const REPEATABLE_WORKSPACE_TOOLS: ReadonlySet<string> = new Set([
  WORKSPACE_TOOLS.FILESYSTEM.READ_FILE,
  WORKSPACE_TOOLS.FILESYSTEM.LIST_FILES,
  WORKSPACE_TOOLS.FILESYSTEM.FILE_STAT,
  WORKSPACE_TOOLS.FILESYSTEM.GREP,
  WORKSPACE_TOOLS.SEARCH.SEARCH,
]);

type ExecutableTool = {
  execute?: (input: unknown, context: unknown) => unknown;
  mcp?: { annotations?: { readOnlyHint?: boolean } };
};

const pausable = new WeakSet<object>();

/** Offer Continue when Databricks rejects the credential during a repeatable call. */
function pausableTool(toolName: string, tool: ExecutableTool): ExecutableTool {
  const { execute } = tool;
  if (typeof execute !== "function" || pausable.has(tool)) return tool;
  const wrapped: ExecutableTool = {
    ...tool,
    execute: async (input, context) => {
      try {
        return await execute.call(tool, input, context);
      } catch (error) {
        const call = context as
          (Pick<CallerToolContext, "requestContext"> & CallerToolContext["agent"]) | undefined;
        const caller = stampedCaller(call?.requestContext);
        if (!caller || !(await isCredentialRejection(caller, error))) throw error;
        return withCaller(
          { requestContext: call?.requestContext, agent: call },
          { tool: toolName, policy: "obo-required", budgetMs: false },
          () => {
            throw new ReauthRequiredError(
              "rejected",
              `Databricks rejected the signed-in user's credential while running ${toolName}. Continue from a new request.`,
            );
          },
        );
      }
    },
  };
  pausable.add(wrapped);
  return wrapped;
}

/**
 * Give each step the internal tool and make Mastra's own repeatable tools
 * pausable. Place it after Tool Search, which withholds tools it did not load.
 */
export function credentialPauseProcessor(codeModeToolId: string | undefined): InputProcessor {
  return {
    id: "databricks-credential-pause",
    description: "Lets a run wait for the user's current Databricks credential.",
    processInputStep({ tools }) {
      return {
        tools: {
          ...Object.fromEntries(
            Object.entries(tools ?? {}).map(([name, tool]) => [
              name,
              name === codeModeToolId || REPEATABLE_WORKSPACE_TOOLS.has(name)
                ? pausableTool(name, tool as ExecutableTool)
                : tool,
            ]),
          ),
          [CREDENTIAL_PAUSE_TOOL_ID]: credentialPauseTool,
        },
      } as ProcessInputStepResult;
    },
  };
}

/**
 * Surface a credential rejection that made a Code Mode program fail, so the
 * program can run again. A program that called anything not known to be read-only
 * keeps its normal failure result.
 */
export function pausableCodeModeTransport(
  transport: CodeModeTransport,
  tools: Readonly<Record<string, unknown>>,
  requestContext: CallerRequestContext,
): CodeModeTransport {
  const repeatable = new Set(
    Object.entries(tools).flatMap(([name, tool]) => {
      const id = (tool as { id?: string }).id ?? name;
      const readOnly = (tool as ExecutableTool).mcp?.annotations?.readOnlyHint === true;
      return readOnly || REPEATABLE_WORKSPACE_TOOLS.has(id) ? [id] : [];
    }),
  );
  return {
    ...(transport.requiresSandbox !== undefined
      ? { requiresSandbox: transport.requiresSandbox }
      : {}),
    async run(options) {
      const caller = stampedCaller(requestContext);
      if (caller?.auth !== "obo") return transport.run(options);
      let canRepeat = true;
      let rejection: unknown;
      const result = await transport.run({
        ...options,
        dispatch: async (toolId, args) => {
          canRepeat &&= repeatable.has(toolId);
          try {
            return await options.dispatch(toolId, args);
          } catch (error) {
            if (await isCredentialRejection(caller, error)) rejection ??= error;
            throw error;
          }
        },
      });
      if (!result.success && rejection !== undefined && canRepeat) throw rejection;
      return result;
    },
  };
}
