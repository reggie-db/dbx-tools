/** Authenticated, non-replaying Genie One response streaming and retrieval. */

import { ApiError, type WorkspaceClient } from "@databricks/appkit";
import { fetchWorkspace } from "@dbx-tools/auth-fetch";
import {
  GENIE_ONE_API_PATH,
  genieOneResponsePath,
  GenieOneConversationsSchema,
  GenieOneEventSchema,
  GenieOneGetResponseRequestSchema,
  GenieOneRequestSchema,
  GenieOneResponseSchema,
  type GenieOneEvent,
  type GenieOneGetResponseRequest,
  type GenieOneRequest,
  type GenieOneResponse,
} from "@dbx-tools/shared-genie";

import { parseSse } from "./_sse.ts";

/** Stream one question without retrying POST or claiming that disconnect cancels execution. */
export async function* genieOneChat(
  client: WorkspaceClient,
  request: GenieOneRequest,
  signal?: AbortSignal,
): AsyncGenerator<GenieOneEvent> {
  const body = GenieOneRequestSchema.parse(request);
  const controller = new AbortController();
  const activeSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  let accepted: GenieOneResponse | undefined;
  let terminal = false;
  try {
    const response = await requestGenieOne(client, `${GENIE_ONE_API_PATH}/responses`, {
      method: "POST",
      headers: { accept: "text/event-stream", "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: activeSignal,
    });
    if (!response.headers.get("content-type")?.includes("text/event-stream") || !response.body) {
      await response.body?.cancel();
      throw new TypeError("Genie One did not return an SSE stream");
    }
    try {
      for await (const data of parseSse(response.body)) {
        activeSignal.throwIfAborted();
        const event = GenieOneEventSchema.parse(data);
        if ("response" in event && event.response) {
          accepted = GenieOneResponseSchema.parse(event.response);
          terminal = accepted.status !== "in_progress";
        }
        yield event;
        if (terminal) return;
      }
    } catch (error) {
      activeSignal.throwIfAborted();
      if (!accepted) throw error;
    }
    if (!accepted) {
      throw new Error(
        "Genie One stream ended before response.created; do not blindly repeat the question",
      );
    }
    const stored = await getGenieOneResponse(
      client,
      {
        conversation_id: accepted.conversation_id,
        response_id: accepted.id,
      },
      activeSignal,
    );
    yield GenieOneEventSchema.parse({
      type: stored.status === "in_progress" ? "response.created" : `response.${stored.status}`,
      response: stored,
    });
  } finally {
    controller.abort();
  }
}

/** Read an accepted response once. An in_progress result can be retrieved again without another POST. */
export async function getGenieOneResponse(
  client: WorkspaceClient,
  request: GenieOneGetResponseRequest,
  signal?: AbortSignal,
): Promise<GenieOneResponse> {
  const identifiers = GenieOneGetResponseRequestSchema.parse(request);
  const response = await requestGenieOne(client, genieOneResponsePath(identifiers), { signal });
  return GenieOneResponseSchema.parse(await response.json());
}

/** Probe API access with a read-only metadata request; never submit a question. */
export async function genieOneAvailable(
  client: WorkspaceClient,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    const response = await requestGenieOne(
      client,
      `${GENIE_ONE_API_PATH}/conversations?page_size=1`,
      { signal },
    );
    GenieOneConversationsSchema.parse(await response.json());
    return true;
  } catch (error) {
    if (error instanceof ApiError && (error.statusCode === 403 || error.statusCode === 404)) {
      return false;
    }
    throw error;
  }
}

async function requestGenieOne(
  client: WorkspaceClient,
  path: string,
  init: RequestInit,
): Promise<Response> {
  init.signal?.throwIfAborted();
  const host = new URL(await client.getHost());
  if (
    host.protocol !== "https:" ||
    host.username ||
    host.password ||
    host.pathname !== "/" ||
    host.search ||
    host.hash
  ) {
    throw new TypeError("Genie One requires an HTTPS workspace origin");
  }
  const response = await fetchWorkspace(client, new URL(path, host), {
    ...init,
    redirect: "error",
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new ApiError(
      `Genie One request failed (${response.status})`,
      "GENIE_ONE_HTTP_ERROR",
      response.status,
    );
  }
  return response;
}
