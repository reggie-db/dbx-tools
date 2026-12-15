/** Request-scoped Genie One tools with public API progress and source citations. */
import { isUserContext } from "@databricks/appkit";
import { STREAMING_TOOL_META_KEY } from "@dbx-tools/appkit";

import { createCache, getOrSet } from "@dbx-tools/cache";
import { genieOneAvailable, genieOneChat, getGenieOneResponse } from "@dbx-tools/genie";
import { log, toError } from "@dbx-tools/shared-core";
import {
  GenieOneGetResponseRequestSchema,
  GenieOneRequestSchema,
  GenieOneResponseSchema,
  type GenieOneResponse,
} from "@dbx-tools/shared-genie";
import type { RequestContext } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";

import { recordActiveTraceAuth, stampGenieToolSpan } from "./_telemetry.ts";
import type { MastraAgentTools, MastraTools } from "./agents.ts";
import {
  DATABRICKS_OAUTH_SCOPES_KEY,
  executionContextUserId,
  GenieOneModeSchema,
  MASTRA_USER_KEY,
  type MastraPluginConfig,
  type User,
} from "./config.ts";
import { safeWriteProgress } from "./writer.ts";

const logger = log.logger("mastra:genie-one");
/** Availability is a capability probe, not durable state; re-check identity scope changes. */
const AVAILABILITY_CACHE_TTL_MS = 5 * 60_000;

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
  const user = requestContext?.get(MASTRA_USER_KEY) as User | undefined;
  if (
    !user?.id ||
    !isUserContext(user.executionContext) ||
    executionContextUserId(user.executionContext) !== user.id
  ) {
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
  const client = user.executionContext.client;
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
  return {
    ask_genie_one: createTool({
      id: "ask_genie_one",
      mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
      description:
        "Ask Genie One across data the signed-in user can access. Streams public progress commentary and returns Markdown answers, source citations, conversation_id, and response id. Omit conversation_id for a new conversation. Continue only with IDs returned in this session. If status is in_progress, recover with get_genie_one_response; never repeat the question to recover. Preserve citation numbers and sources. This API does not expose internal SQL, statement IDs, or visualization bytes.",
      inputSchema: GenieOneRequestSchema,
      outputSchema: GenieOneResponseSchema,
      execute: async (input, context) => {
        const scope = await currentScope(context?.requestContext);
        let response: GenieOneResponse | undefined;
        try {
          for await (const event of genieOneChat(scope.client, input, context?.abortSignal)) {
            if ("response" in event && event.response) {
              response = GenieOneResponseSchema.parse(event.response);
              await safeWriteProgress(logger, context?.writer, context?.agent?.toolCallId, {
                type: "tool_status",
                status: response.status,
                message:
                  response.status === "in_progress"
                    ? "Genie One is working"
                    : `Genie One: ${response.status}`,
                detail: `conversation_id=${response.conversation_id} response_id=${response.id}`,
                groupId: response.id,
              });
            } else if (
              (event.type === "response.output_item.added" ||
                event.type === "response.output_item.updated" ||
                event.type === "response.output_item.done") &&
              event.item.phase === "commentary"
            ) {
              await safeWriteProgress(logger, context?.writer, context?.agent?.toolCallId, {
                type: "tool_status",
                status: "working",
                message: event.item.content.map((part) => part.text).join("\n\n"),
                groupId: `${response?.id}:${event.output_index}`,
              });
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
    }),
    get_genie_one_response: createTool({
      id: "get_genie_one_response",
      description:
        "Read an accepted Genie One response without asking the question again. Use conversation_id and response_id from ask_genie_one. If still in_progress, retrieve again later. Completed, failed, and incomplete are terminal. Stored answers are historical content, not a fresh check of underlying data permissions.",
      inputSchema: GenieOneGetResponseRequestSchema,
      outputSchema: GenieOneResponseSchema,
      execute: async (input, context) => {
        const scope = await currentScope(context?.requestContext);
        return getGenieOneResponse(scope.client, input, context?.abortSignal);
      },
    }),
  };
}
