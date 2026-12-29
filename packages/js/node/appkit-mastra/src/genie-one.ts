/** Request-scoped Genie One tools with public API progress and source citations. */
import {
  type CallerToolContext,
  type CallerUser,
  MASTRA_USER_KEY,
  stampedCaller,
  STREAMING_TOOL_META_KEY,
  withCaller,
  type WithCallerOptions,
} from "@dbx-tools/appkit";

import { createCache, getOrSet } from "@dbx-tools/cache";
import { genieOneAvailable, genieOneChat, getGenieOneResponse } from "@dbx-tools/genie";
import { log, ReauthResumeDataSchema, toError } from "@dbx-tools/shared-core";
import {
  GenieOneGetResponseRequestSchema,
  GenieOneRequestSchema,
  GenieOneResponseSchema,
  type GenieOneResponse,
} from "@dbx-tools/shared-genie";
import type { RequestContext } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";

import { progressToolCallId } from "./request-context.ts";
import { recordActiveTraceAuth, stampGenieToolSpan } from "./_telemetry.ts";
import type { MastraAgentTools, MastraTools } from "./agents.ts";
import {
  DATABRICKS_OAUTH_SCOPES_KEY,
  GenieOneModeSchema,
  type MastraPluginConfig,
} from "./config.ts";
import { safeWriteProgress } from "./writer.ts";

const logger = log.logger("mastra:genie-one");
/** Availability is a capability probe, not durable state; re-check identity scope changes. */
const AVAILABILITY_CACHE_TTL_MS = 5 * 60_000;
/** Longest a Genie One question is expected to stream. */
const ASK_BUDGET_MS = 2 * 60_000;

/**
 * Build Genie One tools using Mastra's native request resolver. Automatic
 * mode caches only availability, never clients, tokens, conversations, or data.
 */
export function buildGenieOneTools(option: MastraPluginConfig["genieOne"]): MastraAgentTools {
  const mode = GenieOneModeSchema.parse(option);
  if (mode === false) return {};
  const availability = createCache({
    maxEntries: 256,
    ttl: AVAILABILITY_CACHE_TTL_MS,
  });
  return async ({ requestContext }) => {
    try {
      const scope = await genieOneScope(requestContext);
      if (!scope) {
        if (mode === true) {
          throw new Error("Genie One requires the caller's OBO identity and genie OAuth scope");
        }
        return {};
      }
      if (
        mode === "auto" &&
        !(await getOrSet(
          availability,
          scope.key,
          () => genieOneAvailable(scope.client, AbortSignal.timeout(15_000)),
          { throwErrors: true },
        ))
      ) {
        return {};
      }
      return requestTools(scope.key);
    } catch (error) {
      if (mode === true) throw error;
      logger.warn("Genie One tools unavailable for this request", { error: toError(error) });
      return {};
    }
  };
}

async function genieOneScope(requestContext?: RequestContext) {
  const user = requestContext?.get(MASTRA_USER_KEY) as CallerUser | undefined;
  const caller = stampedCaller(requestContext);
  if (!user?.id || caller?.auth !== "obo" || caller.userId !== user.id) {
    return undefined;
  }
  const scopes = requestContext?.get(DATABRICKS_OAUTH_SCOPES_KEY);
  if (
    !Array.isArray(scopes) ||
    !scopes.every((scope): scope is string => typeof scope === "string") ||
    !scopes.some((scope) => scope === "genie" || scope === "all-apis")
  ) {
    return undefined;
  }
  const { client } = caller;
  const host = await client.getHost();
  return { client, key: JSON.stringify([host, user.id, [...new Set(scopes)].sort()]) };
}

function requestTools(scopeKey: string): MastraTools {
  const currentScope = async (requestContext?: RequestContext) => {
    const scope = await genieOneScope(requestContext);
    if (!scope || scope.key !== scopeKey) {
      throw new Error("Genie One requires tools resolved for the current OBO identity");
    }
    recordActiveTraceAuth("obo");
    stampGenieToolSpan();
    return scope;
  };
  type ScopedContext = CallerToolContext & { requestContext?: RequestContext };
  const withScope = <T>(
    context: ScopedContext | undefined,
    options: Omit<WithCallerOptions, "policy">,
    fn: (client: NonNullable<Awaited<ReturnType<typeof genieOneScope>>>["client"]) => Promise<T>,
  ): Promise<T | undefined> =>
    withCaller(context, { ...options, policy: "obo-required" }, async () =>
      fn((await currentScope(context?.requestContext)).client),
    );
  return {
    ask_genie_one: createTool({
      id: "ask_genie_one",
      mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
      description:
        "Ask Genie One across data the signed-in user can access. Streams public progress commentary and returns Markdown answers, source citations, conversation_id, and response id. Omit conversation_id for a new conversation. Continue only with IDs returned in this session. If status is in_progress, recover with get_genie_one_response; never repeat the question to recover. Preserve citation numbers and sources. This API does not expose internal SQL, statement IDs, or visualization bytes.",
      inputSchema: GenieOneRequestSchema,
      outputSchema: GenieOneResponseSchema,
      resumeSchema: ReauthResumeDataSchema,
      execute: async (input, context) => {
        let response: GenieOneResponse | undefined;
        return withScope(
          context,
          { tool: "ask_genie_one", budgetMs: ASK_BUDGET_MS, replaySafe: () => !response },
          async (client) => {
            try {
              for await (const event of genieOneChat(client, input, context?.abortSignal)) {
                if ("response" in event && event.response) {
                  response = GenieOneResponseSchema.parse(event.response);
                  await safeWriteProgress(
                    logger,
                    context?.writer,
                    progressToolCallId(context?.requestContext, context?.agent?.toolCallId),
                    {
                      type: "tool_status",
                      status: response.status,
                      message:
                        response.status === "in_progress"
                          ? "Genie One is working"
                          : `Genie One: ${response.status}`,
                      detail: `conversation_id=${response.conversation_id} response_id=${response.id}`,
                      groupId: response.id,
                    },
                  );
                } else if (
                  (event.type === "response.output_item.added" ||
                    event.type === "response.output_item.updated" ||
                    event.type === "response.output_item.done") &&
                  event.item.phase === "commentary"
                ) {
                  await safeWriteProgress(
                    logger,
                    context?.writer,
                    progressToolCallId(context?.requestContext, context?.agent?.toolCallId),
                    {
                      type: "tool_status",
                      status: "working",
                      message: event.item.content.map((part) => part.text).join("\n\n"),
                      groupId: `${response?.id}:${event.output_index}`,
                    },
                  );
                }
              }
            } catch (error) {
              context?.abortSignal?.throwIfAborted();
              if (!response) throw error;
              logger.warn("Genie One stream interrupted; retrieve the accepted response", {
                responseId: response.id,
                error: toError(error),
              });
            }
            if (!response) {
              throw new Error(
                "Genie One did not accept the question; do not blindly repeat a timed-out request",
              );
            }
            return response;
          },
        );
      },
    }),
    get_genie_one_response: createTool({
      id: "get_genie_one_response",
      description:
        "Read an accepted Genie One response without asking the question again. Use conversation_id and response_id from ask_genie_one. If still in_progress, retrieve again later. Completed, failed, and incomplete are terminal. Stored answers are historical content, not a fresh check of underlying data permissions.",
      inputSchema: GenieOneGetResponseRequestSchema,
      outputSchema: GenieOneResponseSchema,
      resumeSchema: ReauthResumeDataSchema,
      execute: async (input, context) => {
        return withScope(context, { tool: "get_genie_one_response", replaySafe: true }, (client) =>
          getGenieOneResponse(client, input, context?.abortSignal),
        );
      },
    }),
  };
}
