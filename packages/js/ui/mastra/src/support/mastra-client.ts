import { usePluginClientConfig } from "@databricks/appkit-ui/react";
import { type ReauthResumeData, toError } from "@dbx-tools/shared-core";
import {
  type Chart,
  type DefaultModelResponse,
  type MastraClientConfig,
  type MastraFeedbackRequest,
  type MastraFeedbackResponse,
  type MastraMlflowExperimentResponse,
  type MastraSuggestionGenerationRequest,
  type MastraApprovalSummaryRequest,
  type StatementData,
  type FeedbackDestination,
  type DiagnosticOwner,
  MastraFeedbackResponseSchema,
  MastraMlflowExperimentResponseSchema,
  MODEL_OVERRIDE_HEADER,
  MASTRA_ROUTES,
  THREAD_ID_HEADER,
  MastraRunAbortResponseSchema,
  ServingEndpointsResponseSchema,
  WorkspaceIndicatorResponseSchema,
  DefaultModelResponseSchema,
  MastraSuggestionsResponseSchema,
  MastraSuggestionGenerationRequestSchema,
  MastraApprovalSummaryRequestSchema,
  MastraApprovalSummaryResponseSchema,
  ChartSchema,
  StatementDataSchema,
  type GenieVisualizationEmbed,
  agentChatRoutePath,
  followUpSuggestionMode,
  genieVisualizationImagePath,
} from "@dbx-tools/shared-mastra";
import type {
  AiDecideObjective,
  ModelSource,
  ReasoningEffort,
  ServingEndpointSummary,
} from "@dbx-tools/shared-model";
import { AI_DECIDE_OBJECTIVE_HEADER } from "@dbx-tools/shared-model-gateway";
import {
  MastraClient,
  type ListAgentSuspendedRunsResponse,
  type ListMemoryThreadMessagesResponse,
  type ListMemoryThreadsResponse,
  type RequestContext,
} from "@mastra/client-js";
import { DefaultChatTransport, type UIMessage, type UIMessageChunk } from "ai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type NativeAgentClient = ReturnType<MastraClient["getAgent"]>;

const clientOrigin = (): string =>
  typeof window !== "undefined" ? window.location.origin : "http://localhost";

/**
 * Backoff for the native Mastra client's read retries. Its defaults
 * (100 ms doubling to 1 s over three retries) finish within about 0.7 s,
 * shorter than the gateway 502s a Databricks App can return for a few
 * seconds after a long idle period. These values spread the same three
 * retries over about 5 s. Mastra still retries only read requests and
 * stops on 4xx responses.
 */
const READ_RETRY_BACKOFF = { backoffMs: 750, maxBackoffMs: 3_000 } as const;

/** Browser stream and response headers returned by a Mastra chat request. */
export interface MastraStreamResponse {
  headers: Headers;
  stream: ReadableStream<UIMessageChunk>;
  /**
   * Thread id the server assigned to this turn, read after the stream drains.
   * Set by backends whose threads are server-minted (a Genie conversation);
   * the chat adopts it in place of the client-minted id it streamed under.
   */
  threadId?: () => string | undefined;
}

/** Terminal HTTP failure returned before a chat stream was established. */
export class MastraChatRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "MastraChatRequestError";
  }
}

/** One memory thread returned by the native Mastra client. */
export type MastraMemoryThread = ListMemoryThreadsResponse["threads"][number];

/** Mastra rejects a thread delete this way when the thread was never saved or memory is off. */
function hasNothingStored(error: unknown): boolean {
  if (!(error instanceof Error) || !("status" in error)) return false;
  if (error.status === 404) return true;
  return error.status === 400 && error.message.includes("Memory is not initialized");
}

/**
 * `@mastra/client-js` `MastraClient` extended with the Mastra plugin's
 * custom routes. One client drives everything the chat UI needs:
 *
 *   - Conversation streaming through Mastra's official AI SDK `chatRoute`
 *     and the browser-native AI SDK `DefaultChatTransport`.
 *   - Native Mastra memory history and thread management, plus the model
 *     catalogue (`models`),
 *     Genie starter prompts (`suggestions`), MLflow feedback logging
 *     (`feedback`), and inline embed resolution (`chart`, `statement`,
 *     `visualization`)
 *     over the plugin's own routes - all derived from `basePath` +
 *     {@link routes.MASTRA_ROUTES}.
 *
 * Built from the plugin's published `clientConfig()` payload
 * ({@link MastraClientConfig}). `credentials: "include"` is set once at
 * construction so the session cookie (which pins the server-side
 * thread id) travels with every request, streaming included.
 */
export class MastraPluginClient extends MastraClient {
  /** Plugin mount prefix (`/api/<plugin-name>`); all custom routes derive from it. */
  readonly basePath: string;
  /** Agent the bare (un-suffixed) routes resolve to. */
  readonly defaultAgent: string;
  /** Registered agent ids, surfaced for pickers. */
  readonly agents: readonly string[];
  /** Feedback destinations published by the server for per-message routing. */
  readonly feedbackModes: readonly FeedbackDestination[];
  /**
   * Whether the agents run their Databricks calls as the app service principal
   * rather than on-behalf-of the signed-in user. When `true` the chat works for
   * any caller who can open the app, so a UI that hides chat when the OBO token
   * is absent should show it regardless. `false` (the default `"user"` identity
   * mode) keeps the OBO-gated behavior.
   */
  readonly chatAlwaysAvailable: boolean;
  /** Whether turns continue server-side after the initiating stream disconnects. */
  readonly backgroundTurns: boolean;
  /** Enabled post-turn follow-up sources. */
  readonly followUpSuggestions: "none" | "genie" | "generated" | "auto";
  /** Maximum follow-up questions rendered after one turn. */
  readonly followUpSuggestionLimit: number;
  /** Whether {@link renameThread} is supported by this client's thread store. */
  readonly threadRename: boolean = true;
  /** Whether a chat may attach files to a turn. */
  readonly attachments: boolean = true;
  /** System owning diagnostic navigation, regardless of tools used or feedback mode. */
  readonly diagnosticOwner: DiagnosticOwner = "mlflow";

  constructor(config: MastraClientConfig) {
    super({
      baseUrl: clientOrigin(),
      apiPrefix: config.basePath,
      credentials: "include",
      headers: {},
    });
    this.basePath = config.basePath;
    this.defaultAgent = config.defaultAgent;
    this.agents = config.agents;
    this.feedbackModes = config.feedbackModes ?? [];
    this.chatAlwaysAvailable = config.chatAlwaysAvailable ?? false;
    this.backgroundTurns = config.backgroundTurns ?? false;
    this.followUpSuggestions = followUpSuggestionMode(config.followUpSources);
    this.followUpSuggestionLimit = config.followUpSuggestionLimit ?? 3;
  }

  /**
   * Build the per-request routing headers for a call: the thread-selection
   * header (`THREAD_ID_HEADER`) so the server pins `RequestContext`'s thread
   * id, and the model-override header (`MODEL_OVERRIDE_HEADER`) so the server
   * swaps the resolved model for that request without an agent redeploy.
   *
   * Routing is per-CALL - never stored on the shared client - so concurrent
   * runs on different threads / models can't clobber each other's headers.
   * `threadId` is a conversation id (omit to fall back to the per-session
   * cookie thread); `model` is a concrete endpoint name (fuzzy-matched
   * server-side) or a catalog model-tier identifier.
   */
  #routingHeaders(routing: {
    threadId?: string;
    model?: string;
    aiDecideObjective?: AiDecideObjective;
  }): Record<string, string> {
    const headers: Record<string, string> = {};
    if (routing.threadId) headers[THREAD_ID_HEADER] = routing.threadId;
    if (routing.model) headers[MODEL_OVERRIDE_HEADER] = routing.model;
    if (routing.aiDecideObjective) {
      headers[AI_DECIDE_OBJECTIVE_HEADER] = routing.aiDecideObjective;
    }
    return headers;
  }

  protected async uiStream(options: {
    path: string;
    chatId: string;
    messages: UIMessage[];
    body?: object;
    routing: { threadId?: string; model?: string; aiDecideObjective?: AiDecideObjective };
    signal?: AbortSignal;
  }): Promise<MastraStreamResponse> {
    const request = this.#chatTransport(options.path, options.routing);
    const stream = await request.transport.sendMessages({
      trigger: "submit-message",
      chatId: options.chatId,
      messageId: undefined,
      messages: options.messages,
      abortSignal: options.signal,
      ...(options.body ? { body: options.body } : {}),
    });
    return { headers: request.headers(), stream };
  }

  async #uiReconnect(options: {
    path: string;
    chatId: string;
    routing: { threadId?: string; model?: string };
    signal?: AbortSignal;
  }): Promise<MastraStreamResponse> {
    const request = this.#chatTransport(options.path, options.routing, true);
    const stream = await request.transport.reconnectToStream({
      chatId: options.chatId,
      abortSignal: options.signal,
    });
    if (!stream) throw new Error(`Run ${options.chatId} is no longer available`);
    return { headers: request.headers(), stream };
  }

  #absoluteUrl(path: string): string {
    return new URL(path, clientOrigin()).toString();
  }

  #chatTransport(
    path: string,
    routing: { threadId?: string; model?: string; aiDecideObjective?: AiDecideObjective },
    reconnect = false,
  ): { transport: DefaultChatTransport<UIMessage>; headers: () => Headers } {
    let headers = new Headers();
    const transport = new DefaultChatTransport<UIMessage>({
      api: this.#absoluteUrl(path),
      credentials: "include",
      headers: this.#routingHeaders(routing),
      ...(reconnect
        ? { prepareReconnectToStreamRequest: ({ api }: { api: string }) => ({ api }) }
        : {}),
      fetch: new Proxy(globalThis.fetch, {
        apply: async (_target, _receiver, args: Parameters<typeof fetch>) => {
          const response = await fetch(...args);
          headers = new Headers(response.headers);
          await assertChatResponse(response);
          return response;
        },
      }),
    });
    return { transport, headers: () => headers };
  }

  #requestClient(
    routing: { threadId?: string; model?: string },
    signal?: AbortSignal,
  ): MastraClient {
    return new MastraClient({
      baseUrl: clientOrigin(),
      apiPrefix: this.basePath,
      credentials: "include",
      headers: this.#routingHeaders(routing),
      ...READ_RETRY_BACKOFF,
      ...(signal ? { abortSignal: signal } : {}),
    });
  }

  #requestAgent(
    agentId: string,
    routing: { threadId?: string; model?: string },
    signal?: AbortSignal,
  ): NativeAgentClient {
    return this.#requestClient(routing, signal).getAgent(agentId);
  }

  /**
   * Open a native AI SDK UI stream for one Mastra conversation turn. Routing
   * headers and cancellation remain isolated to this call.
   */
  async streamAgent(params: {
    agentId: string;
    messages: UIMessage[];
    runId: string;
    threadId?: string;
    model?: string;
    aiDecideObjective?: AiDecideObjective;
    reasoningEffort?: ReasoningEffort;
    generateFollowUpSuggestions?: boolean;
    requestContext?: RequestContext;
    signal?: AbortSignal;
  }): Promise<MastraStreamResponse> {
    return this.uiStream({
      path: `${this.basePath}${agentChatRoutePath(params.agentId)}`,
      chatId: params.threadId ?? params.runId,
      messages: params.messages,
      body: {
        runId: params.runId,
        ...(params.reasoningEffort
          ? { providerOptions: { openai: { reasoningEffort: params.reasoningEffort } } }
          : {}),
        ...(params.generateFollowUpSuggestions !== undefined
          ? { generateFollowUpSuggestions: params.generateFollowUpSuggestions }
          : {}),
        ...(params.requestContext ? { requestContext: params.requestContext } : {}),
      },
      routing: params,
      signal: params.signal,
    });
  }

  /** Reconnect to the cached event stream for one background agent run. */
  async observeAgentStream(params: {
    agentId: string;
    runId: string;
    threadId?: string;
    model?: string;
    /** Read a bounded snapshot of native durable replay, including completed runs. */
    snapshot?: boolean;
    signal?: AbortSignal;
  }): Promise<MastraStreamResponse> {
    return this.#uiReconnect({
      path: `${this.basePath}${agentChatRoutePath(
        params.agentId,
        MASTRA_ROUTES.runs,
        params.runId,
      )}${params.snapshot ? "?snapshot=1" : ""}`,
      chatId: params.runId,
      routing: params,
      signal: params.signal,
    });
  }

  /** Check native replay without opening an observer or transferring its events. */
  async agentReplayAvailable(
    params: Pick<
      Parameters<MastraPluginClient["observeAgentStream"]>[0],
      "agentId" | "runId" | "threadId" | "signal"
    >,
  ): Promise<boolean> {
    const timeout = AbortSignal.timeout(2000);
    const response = await fetch(
      this.#absoluteUrl(
        `${this.basePath}${agentChatRoutePath(
          params.agentId,
          MASTRA_ROUTES.runs,
          params.runId,
        )}?snapshot=1`,
      ),
      {
        method: "HEAD",
        credentials: "include",
        cache: "no-store",
        headers: this.#routingHeaders({ threadId: params.threadId }),
        signal: params.signal ? AbortSignal.any([params.signal, timeout]) : timeout,
      },
    );
    if (response.status === 404 || response.status === 409) return false;
    if (!response.ok) {
      throw new MastraChatRequestError("Replay availability check failed", response.status);
    }
    return true;
  }

  /** Explicitly stop one background agent run on the server. */
  async abortAgentRun(params: {
    agentId: string;
    runId: string;
    threadId?: string;
    signal?: AbortSignal;
  }): Promise<boolean> {
    const response = await this.#mutateJson(
      this.#absoluteUrl(
        `${this.basePath}${agentChatRoutePath(
          params.agentId,
          MASTRA_ROUTES.runs,
          params.runId,
          MASTRA_ROUTES.abort,
        )}`,
      ),
      "POST",
      MastraRunAbortResponseSchema,
      {
        headers: this.#routingHeaders({ threadId: params.threadId }),
        signal: params.signal,
      },
    );
    return response.aborted;
  }

  /**
   * Resume a suspended `requireApproval` tool through the same official chat
   * route using Mastra's native `resumeData` contract.
   */
  async approveToolCallStream(
    agentId: string,
    params: {
      runId: string;
      toolCallId: string;
      threadId?: string;
      requestContext?: RequestContext;
      signal?: AbortSignal;
    },
  ): Promise<MastraStreamResponse> {
    return this.#toolApprovalStream(agentId, { approved: true }, params);
  }

  /**
   * Continue a tool that paused for a fresh user credential. This request
   * carries the credential; the body only confirms the user's action.
   */
  async continueToolCallStream(
    agentId: string,
    params: Parameters<MastraPluginClient["approveToolCallStream"]>[1],
  ): Promise<MastraStreamResponse> {
    const resumeData: ReauthResumeData = { reauthorized: true };
    return this.#toolApprovalStream(agentId, resumeData, params);
  }

  /**
   * Deny a suspended tool through the same native resume contract.
   */
  async declineToolCallStream(
    agentId: string,
    params: {
      runId: string;
      toolCallId: string;
      threadId?: string;
      reason?: string;
      requestContext?: RequestContext;
      signal?: AbortSignal;
    },
  ): Promise<MastraStreamResponse> {
    const resumeData = { approved: false, ...(params.reason ? { reason: params.reason } : {}) };
    return this.#toolApprovalStream(agentId, resumeData, params);
  }

  async #toolApprovalStream(
    agentId: string,
    resumeData: Record<string, unknown>,
    params: {
      runId: string;
      toolCallId: string;
      threadId?: string;
      requestContext?: RequestContext;
      signal?: AbortSignal;
    },
  ): Promise<MastraStreamResponse> {
    return this.uiStream({
      path: `${this.basePath}${agentChatRoutePath(agentId)}`,
      chatId: params.threadId ?? params.runId,
      messages: [],
      body: {
        resumeData,
        runId: params.runId,
        toolCallId: params.toolCallId,
        ...(params.requestContext ? { requestContext: params.requestContext } : {}),
      },
      routing: { threadId: params.threadId },
      signal: params.signal,
    });
  }

  /**
   * Fetch the cached Model Serving endpoint catalogue from
   * `GET ${basePath}/models`. Returns every endpoint the plugin
   * publishes (server-cached for ~5 minutes); callers filter to
   * chat-capable models for a picker.
   */
  async models(
    signal?: AbortSignal,
    modelSource: ModelSource | "all" = "foundation",
  ): Promise<ServingEndpointSummary[]> {
    const query = new URLSearchParams({ modelSource });
    const payload = await this.getJson(
      `${this.basePath}${MASTRA_ROUTES.models}?${query.toString()}`,
      ServingEndpointsResponseSchema,
      signal,
    );
    return payload.endpoints;
  }

  /** Resolve the best-effort development workspace or profile label. */
  async workspaceIndicator(signal?: AbortSignal): Promise<string | null> {
    const payload = await this.getJson(
      `${this.basePath}${MASTRA_ROUTES.workspaceIndicator}`,
      WorkspaceIndicatorResponseSchema,
      signal,
    );
    return payload.label;
  }

  /** Resolve the highest-ranked live endpoint matching a model family or search term. */
  async resolveModel(
    search: string,
    signal?: AbortSignal,
    modelSource: ModelSource | "all" = "foundation",
  ): Promise<ServingEndpointSummary | undefined> {
    const query = new URLSearchParams({ search, limit: "1", modelSource });
    const payload = await this.getJson(
      `${this.basePath}${MASTRA_ROUTES.models}?${query.toString()}`,
      ServingEndpointsResponseSchema,
      signal,
    );
    return payload.endpoints[0];
  }

  /**
   * Fetch the humanized name of the static default model `agentId` falls back
   * to when no model is pinned, from `GET ${basePath}/default-model`. Returns
   * the server-humanized `displayName` (never a raw endpoint id), or `null`
   * when the agent resolves its model dynamically at call time (or the agent
   * id is unknown) - there's nothing static to advertise. The picker uses this
   * to label its default option on load, before the `/models` catalogue
   * arrives. Defaults to the server's default agent when `agentId` is omitted.
   */
  async defaultModel(agentId?: string, signal?: AbortSignal): Promise<string | null> {
    const payload = await this.defaultModelDetails(agentId, signal);
    return payload.displayName ?? payload.model;
  }

  /** Fetch the complete resolved default-model descriptor for an agent. */
  async defaultModelDetails(agentId?: string, signal?: AbortSignal): Promise<DefaultModelResponse> {
    const payload = await this.getJson(
      this.#agentScoped(MASTRA_ROUTES.defaultModel, agentId),
      DefaultModelResponseSchema,
      signal,
    );
    return payload;
  }

  /**
   * Fetch the curated starter questions for `agentId`'s Genie space
   * from `GET ${basePath}/suggestions`. Empty when the agent has no
   * Genie space (or it defines none).
   */
  async suggestions(agentId?: string, signal?: AbortSignal): Promise<string[]> {
    const payload = await this.getJson(
      this.#agentScoped(MASTRA_ROUTES.suggestions, agentId),
      MastraSuggestionsResponseSchema,
      signal,
    );
    return payload.questions;
  }

  /** Generate context-aware next questions through the plugin's shared suggestion service. */
  async generateSuggestions(
    request: MastraSuggestionGenerationRequest,
    signal?: AbortSignal,
  ): Promise<string[]> {
    const body = MastraSuggestionGenerationRequestSchema.parse(request);
    const payload = await this.#mutateJson(
      `${this.basePath}${MASTRA_ROUTES.suggestionGeneration}`,
      "POST",
      MastraSuggestionsResponseSchema,
      { body, ...(signal ? { signal } : {}) },
    );
    return payload.questions;
  }

  /** Explain a raw approval request through the plugin's shared fast model. */
  async summarizeApproval(
    request: MastraApprovalSummaryRequest,
    signal?: AbortSignal,
  ): Promise<string> {
    const body = MastraApprovalSummaryRequestSchema.parse(request);
    const payload = await this.#mutateJson(
      `${this.basePath}${MASTRA_ROUTES.approvalSummary}`,
      "POST",
      MastraApprovalSummaryResponseSchema,
      { body, ...(signal ? { signal } : {}) },
    );
    return payload.summary;
  }

  /** Fetch one page from Mastra's native resource-scoped memory route. */
  async history(options: {
    agentId?: string;
    threadId: string;
    page?: number;
    perPage?: number;
    signal?: AbortSignal;
  }): Promise<ListMemoryThreadMessagesResponse> {
    return this.#requestClient({ threadId: options.threadId }, options.signal)
      .getMemoryThread({
        threadId: options.threadId,
        agentId: options.agentId ?? this.defaultAgent,
      })
      .listMessages({
        page: options.page ?? 0,
        perPage: options.perPage ?? 20,
        orderBy: { field: "createdAt", direction: "DESC" },
      });
  }

  /** Delete one native memory thread so the same id can start cleanly. */
  async clearHistory(options: {
    agentId?: string;
    threadId: string;
    signal?: AbortSignal;
  }): Promise<void> {
    try {
      await this.#requestClient({ threadId: options.threadId }, options.signal)
        .getMemoryThread({
          threadId: options.threadId,
          agentId: options.agentId ?? this.defaultAgent,
        })
        .delete();
    } catch (error) {
      if (!hasNothingStored(error)) throw error;
    }
  }

  /** List the caller's conversations through Mastra's native memory API. */
  async threads(
    options: {
      agentId?: string;
      page?: number;
      perPage?: number;
      signal?: AbortSignal;
    } = {},
  ): Promise<ListMemoryThreadsResponse> {
    return this.#requestClient({}, options.signal).listMemoryThreads({
      agentId: options.agentId ?? this.defaultAgent,
      page: options.page ?? 0,
      perPage: options.perPage ?? 30,
      orderBy: { field: "updatedAt", direction: "DESC" },
    });
  }

  /** Delete one native memory thread owned by the active resource. */
  async removeThread(
    threadId: string,
    options: { agentId?: string; signal?: AbortSignal } = {},
  ): Promise<void> {
    await this.#requestClient({ threadId }, options.signal)
      .getMemoryThread({ threadId, agentId: options.agentId ?? this.defaultAgent })
      .delete();
  }

  /** Rename one native memory thread owned by the active resource. */
  async renameThread(
    threadId: string,
    title: string,
    options: { agentId?: string; signal?: AbortSignal } = {},
  ): Promise<void> {
    await this.#requestClient({ threadId }, options.signal)
      .getMemoryThread({ threadId, agentId: options.agentId ?? this.defaultAgent })
      .update({ title });
  }

  /** Delete selected persisted messages before regenerating a turn. */
  async deleteMessages(
    threadId: string,
    messageIds: string[],
    options: { agentId?: string; signal?: AbortSignal } = {},
  ): Promise<void> {
    await this.#requestClient({ threadId }, options.signal)
      .getMemoryThread({ threadId, agentId: options.agentId ?? this.defaultAgent })
      .deleteMessages(messageIds);
  }

  /** Discover runs persisted while waiting for an approval or a fresh credential. */
  async suspendedRuns(
    agentId: string,
    threadId: string,
    signal?: AbortSignal,
  ): Promise<ListAgentSuspendedRunsResponse> {
    return this.#requestAgent(agentId, { threadId }, signal).listSuspendedRuns({
      threadId,
    });
  }

  /**
   * Log user feedback for a turn to `POST ${basePath}/route/feedback`.
   * `traceId` is the `tr-<hex>` value the server sent on the stream
   * response (via `MLFLOW_TRACE_ID_HEADER`) for that assistant message;
   * `value` carries a thumbs (boolean) / rating, and/or `comment`
   * carries freeform text. The server logs it as a HUMAN assessment on
   * the trace, attributed to the signed-in user.
   *
   * Resolves with `{ ok: false }` (not a throw) when the assessment
   * couldn't be recorded yet - most often because the trace is still
   * exporting to MLflow - so callers can prompt a retry. Throws only on
   * a transport / HTTP-level failure.
   */
  async feedback(input: MastraFeedbackRequest): Promise<MastraFeedbackResponse> {
    return this.#mutateJson(
      `${this.basePath}${MASTRA_ROUTES.feedback}`,
      "POST",
      MastraFeedbackResponseSchema,
      { body: input },
    );
  }

  /**
   * Resolve the configured MLflow experiment for the active viewer.
   * The server returns a URL only when that viewer has effective
   * `CAN_READ`; inability to determine access resolves to `null`.
   */
  async mlflowExperiment(signal?: AbortSignal): Promise<MastraMlflowExperimentResponse> {
    return this.getJson(
      `${this.basePath}${MASTRA_ROUTES.mlflowExperiment}`,
      MastraMlflowExperimentResponseSchema,
      signal,
    );
  }

  /**
   * Resolve a `[chart:<id>]` marker from
   * `GET ${basePath}/embed/chart/:id`. The chart planner runs in the
   * background, so the server long-polls the cache and returns the
   * settled entry in one response. A 404 (unknown / expired id)
   * resolves to `undefined` so the slot renders nothing.
   */
  chart(id: string, signal?: AbortSignal): Promise<Chart | undefined> {
    return this.#embed("chart", id, ChartSchema.parse, signal);
  }

  /**
   * Resolve a `[data:<id>]` marker from
   * `GET ${basePath}/embed/data/:id`. Returns the same coerced rows the
   * `get_statement` tool produced for the model. A 404 resolves to
   * `undefined`.
   */
  statement(id: string, signal?: AbortSignal): Promise<StatementData | undefined> {
    return this.#embed("data", id, StatementDataSchema.parse, signal);
  }

  /** Resolve AppKit UI visualization data for a direct Genie statement. */
  visualization(id: string, signal?: AbortSignal): Promise<StatementData | undefined> {
    return this.#embed("visualization", id, StatementDataSchema.parse, signal);
  }

  /** Same-origin image URL; the app's OBO route owns workspace authentication. */
  genieVisualizationImageUrl(reference: GenieVisualizationEmbed): string {
    return `${this.basePath}${genieVisualizationImagePath(reference)}`;
  }

  /**
   * Compose an agent-scoped URL: `${basePath}${segment}` for the
   * default agent (the mount that does not require an `:agentId`), or
   * `${basePath}${segment}/<encoded id>` for any other agent.
   */
  #agentScoped(segment: string, agentId: string | undefined): string {
    const path = `${this.basePath}${segment}`;
    const id = agentId ?? this.defaultAgent;
    return !id || id === this.defaultAgent ? path : `${path}/${encodeURIComponent(id)}`;
  }

  /**
   * Snapshot of the client's base headers for the custom-route fetches
   * that don't go through `@mastra/client-js`'s own request pipeline.
   * Returns a fresh object each call so a caller can safely add one-off
   * headers without mutating the shared `options.headers`. Routing
   * (thread selection, model override) is passed per call - via a
   * `?threadId=` query or the thread-selection header on the individual
   * request - not stored here, so concurrent calls never share routing.
   */
  #defaultHeaders(): Record<string, string> {
    return { ...((this.options.headers as Record<string, string>) ?? {}) };
  }

  /** GET + JSON-parse + schema-validate against a route that always 200s. */
  protected async getJson<T>(
    url: string,
    schema: { parse: (raw: unknown) => T },
    signal?: AbortSignal,
  ): Promise<T> {
    const init: RequestInit = {
      credentials: "include",
      headers: this.#defaultHeaders(),
    };
    if (signal) init.signal = signal;
    const res = await fetch(url, init);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return schema.parse(await res.json());
  }

  /**
   * `POST` / `DELETE` / `PATCH` + JSON-parse + schema-validate for the
   * plugin's custom mutating routes. A JSON body, when present, sets
   * `Content-Type`; `options.headers` add per-call headers over the client's
   * base headers.
   */
  async #mutateJson<T>(
    url: string,
    method: "POST" | "DELETE" | "PATCH",
    schema: { parse: (raw: unknown) => T },
    options: {
      body?: unknown;
      headers?: Record<string, string>;
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    const headers = { ...this.#defaultHeaders(), ...options.headers };
    const init: RequestInit = { method, credentials: "include", headers };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }
    if (options.signal) init.signal = options.signal;
    const res = await fetch(url, init);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return schema.parse(await res.json());
  }

  /**
   * Single-shot fetch of an embed marker of kind `type`. A 404
   * (unknown embed type, or unknown / expired id) resolves to
   * `undefined` so the host treats it as a missing slot. Caching /
   * long-poll retry policy is the caller's concern.
   */
  async #embed<T>(
    type: string,
    id: string,
    parse: (raw: unknown) => T,
    signal?: AbortSignal,
  ): Promise<T | undefined> {
    const url = `${this.basePath}${MASTRA_ROUTES.embed}/${encodeURIComponent(
      type,
    )}/${encodeURIComponent(id)}`;
    const init: RequestInit = { credentials: "include" };
    if (signal) init.signal = signal;
    const res = await fetch(url, init);
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parse(await res.json());
  }
}

async function assertChatResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const body = await response
    .clone()
    .json()
    .catch(() => undefined);
  const message =
    responseErrorMessage(body) ??
    (await response
      .clone()
      .text()
      .catch(() => ""));
  throw new MastraChatRequestError(
    message.trim() || `Chat request failed (${response.status})`,
    response.status,
  );
}

function responseErrorMessage(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  for (const field of ["error", "message"] as const) {
    const value = record[field];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object") {
      const nested = (value as Record<string, unknown>).message;
      if (typeof nested === "string" && nested.trim()) return nested.trim();
    }
  }
  return undefined;
}

/**
 * Read the Mastra plugin's `clientConfig()` payload (`basePath`,
 * default agent, registered agent list). One call per render; values
 * are cached at boot by `usePluginClientConfig`.
 */
export const useMastraConfig = (): MastraClientConfig =>
  usePluginClientConfig<MastraClientConfig>("mastra");

/**
 * The single {@link MastraPluginClient} for the plugin, built once from
 * the published `basePath`. Use it for everything: stream a turn with
 * `client.streamAgent({ agentId, messages, runId, threadId, model, signal })`,
 * page history with `client.history()`, resolve embeds with
 * `client.chart(id)`, etc. Rebuilt only when `basePath` / `defaultAgent`
 * change (e.g. a custom mount), so it's safe as a `useMemo` / `useCallback`
 * / `useEffect` dependency; per-turn thread + model routing is passed per
 * call rather than stored on the client, so concurrent runs stay isolated.
 */
export const useMastraClient = (): MastraPluginClient => {
  const config = useMastraConfig();
  return useMemo(
    () => new MastraPluginClient(config),
    // `config` identity can churn across renders; the route layout is
    // fully determined by these two scalars.
    [config.basePath, config.defaultAgent],
  );
};

/**
 * Resolve the configured MLflow experiment link once at chat boot.
 * Missing permissions, unsupported Apps identity APIs, and lookup failures
 * all degrade to no link.
 */
export const useMastraMlflowExperiment = (
  client: MastraPluginClient,
  enabled = true,
): { url: string | null; tracePrefix: string | null; loading: boolean } => {
  const [resolved, setResolved] = useState<{
    client: MastraPluginClient;
    result: Awaited<ReturnType<MastraPluginClient["mlflowExperiment"]>>;
  }>();

  useEffect(() => {
    if (!enabled) {
      setResolved(undefined);
      return;
    }
    const controller = new AbortController();
    client
      .mlflowExperiment(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setResolved({ client, result });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResolved({ client, result: { url: null, tracePrefix: null } });
        }
      });
    return () => controller.abort();
  }, [client, enabled]);

  const result = enabled && resolved?.client === client ? resolved.result : undefined;
  return {
    url: result?.url ?? null,
    tracePrefix: result?.tracePrefix ?? null,
    loading: enabled && !result,
  };
};

/**
 * Fetch the cached Model Serving endpoint catalogue exposed by the
 * Mastra plugin (`client.models()`). Filters out non-LLM endpoints
 * (anything without a `llm/v1/*` task) so the dropdown doesn't surface
 * embedding / vision / agent-bricks endpoints. The response itself is
 * server-cached for 5 minutes so polling cost is negligible.
 *
 * Pass `enabled: false` to skip the fetch entirely (e.g. when the
 * model picker is hidden), in which case `models` stays empty.
 */
export const useMastraModels = (
  enabled = true,
): {
  models: ServingEndpointSummary[];
  loading: boolean;
  error: Error | null;
} => {
  const client = useMastraClient();
  const [models, setModels] = useState<ServingEndpointSummary[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    client
      .models(controller.signal)
      .then((endpoints) => {
        if (controller.signal.aborted) return;
        // Filter to chat-capable endpoints, dropping embeddings (which
        // carry the `llm/v1/embeddings` task) so the chat picker never
        // lists a vectoriser. If the server didn't tag tasks at all,
        // pass everything through so we don't show an empty list.
        const llms = endpoints.filter(
          (e) => e.task !== "llm/v1/embeddings" && (!e.task || e.task.startsWith("llm/v1/")),
        );
        setModels(llms.length > 0 ? llms : endpoints);
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setError(toError(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [client, enabled]);

  return { models, loading, error };
};

/**
 * Resolve the development workspace label independently of model discovery.
 * Errors intentionally degrade to no indicator because account metadata is
 * optional and may be inaccessible to the active user.
 */
export const useMastraWorkspaceIndicator = (enabled = true): string | null => {
  const client = useMastraClient();
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLabel(null);
      return;
    }
    const controller = new AbortController();
    client
      .workspaceIndicator(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLabel(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLabel(null);
      });
    return () => controller.abort();
  }, [client, enabled]);

  return label;
};

/**
 * Fetch the humanized name of the static default model the given agent (or
 * the server's default agent) falls back to when no model is pinned, via
 * `client.defaultModel(agentId)`. `defaultModel` is `null` while loading,
 * when the agent's model is dynamic, or on error - the picker then shows a
 * plain "Default". Pass `enabled: false` to skip the fetch (e.g. picker
 * hidden), which also clears any prior value. Returns an object to match the
 * shape of the sibling data hooks ({@link useMastraModels},
 * {@link useMastraSuggestions}).
 */
export const useMastraDefaultModel = (
  agentId?: string,
  enabled = true,
): { defaultModel: string | null; defaultModelId: string | null; loading: boolean } => {
  const client = useMastraClient();
  const [model, setModel] = useState<string | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setModel(null);
      setModelId(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    client
      .defaultModelDetails(agentId, controller.signal)
      .then((details) => {
        if (controller.signal.aborted) return;
        setModel(details.displayName ?? details.model);
        setModelId(details.model);
      })
      .catch(() => {
        // Non-critical: a missing default just yields a plain "Default".
        if (!controller.signal.aborted) {
          setModel(null);
          setModelId(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [client, agentId, enabled]);

  return { defaultModel: model, defaultModelId: modelId, loading };
};

/**
 * Fetch the curated starter questions for an agent's Genie space via
 * `client.suggestions(agentId)`. These are the `sample_questions` an
 * author configured on the space, surfaced as one-tap prompts on the
 * chat empty state. The server returns an empty list when the agent
 * has no Genie space, so `questions` stays empty in that case and the
 * UI shows a bare empty state rather than built-in example prompts.
 *
 * Pass `enabled: false` to skip the fetch (e.g. when the caller
 * supplies its own explicit suggestion list), in which case
 * `questions` stays empty. Any fetch error degrades silently to no
 * suggestions - they're a non-critical enhancement. `clientOverride`
 * replaces the plugin's default client (e.g. a direct Genie client).
 */
export const useMastraSuggestions = (
  agentId?: string,
  enabled = true,
  clientOverride?: MastraPluginClient,
): { questions: string[]; loading: boolean } => {
  const defaultClient = useMastraClient();
  const client = clientOverride ?? defaultClient;
  const [questions, setQuestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setQuestions([]);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    client
      .suggestions(agentId, controller.signal)
      .then((qs) => {
        if (controller.signal.aborted) return;
        setQuestions(Array.isArray(qs) ? qs : []);
      })
      .catch(() => {
        // Non-critical: a failed lookup just means no starter prompts.
        if (!controller.signal.aborted) setQuestions([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [client, agentId, enabled]);

  return { questions, loading };
};

/**
 * Fetch (and re-fetch) the caller's conversation threads for an agent
 * via `client.threads(agentId)`. Drives the conversation list / sidebar
 * so the user can switch between the threads they own. Newest first
 * (`updatedAt` DESC), scoped server-side to the caller's resource.
 *
 * Returns a `refresh()` the chat driver calls after a turn completes
 * (a new thread appears, or its auto-generated title lands) and after a
 * clear / delete, so the list stays in sync without polling. Pass
 * `enabled: false` to skip the fetch entirely (e.g. when the sidebar is
 * hidden), in which case `threads` stays empty. A failed fetch sets
 * `error` and keeps the last loaded list, so a transient gateway failure
 * does not blank conversations that were already shown. Before any
 * successful load the list stays empty; callers must treat `error` as
 * "unknown", not as "the caller has no threads".
 * `clientOverride` replaces the plugin's default client.
 */
export const useMastraThreads = (
  agentId?: string,
  enabled = true,
  clientOverride?: MastraPluginClient,
): {
  threads: MastraMemoryThread[];
  loading: boolean;
  error: Error | null;
  refresh: () => void;
  sync: () => Promise<MastraMemoryThread[]>;
} => {
  const defaultClient = useMastraClient();
  const client = clientOverride ?? defaultClient;
  const [threads, setThreads] = useState<MastraMemoryThread[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<Error | null>(null);
  // Bumped by `refresh()` to force a re-fetch without changing any of
  // the natural deps (client / agentId / enabled).
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  const hasLoadedRef = useRef(false);

  const load = useCallback(
    async (signal?: AbortSignal): Promise<MastraMemoryThread[]> => {
      if (!enabled) return [];
      try {
        const res = await client.threads({ agentId, ...(signal ? { signal } : {}) });
        if (signal?.aborted) return [];
        hasLoadedRef.current = true;
        setThreads(res.threads);
        setError(null);
        return res.threads;
      } catch (caught) {
        if (signal?.aborted || (caught as { name?: string }).name === "AbortError") return [];
        setError(toError(caught));
        return [];
      }
    },
    [agentId, client, enabled],
  );
  const sync = useCallback(() => load(), [load]);

  useEffect(() => {
    if (!enabled) {
      hasLoadedRef.current = false;
      setLoading(false);
      setThreads([]);
      return;
    }
    const controller = new AbortController();
    if (!hasLoadedRef.current) setLoading(true);
    void load(controller.signal).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [enabled, load, nonce]);

  return { threads, loading, error, refresh, sync };
};

/**
 * Hook state for {@link useByIdFetch}. Generic over the
 * resource's payload shape; consumers read `data` / `loading` /
 * `error` exactly as the embed slots do. A 404 on
 * the server resolves as `data === undefined` with `error ===
 * null` so the slot renders nothing (matches "expired /
 * unknown id" semantics across all by-id resources).
 */
export interface ByIdFetchState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
}

/**
 * Module-level by-key cache for `/<resource>/:id` fetches.
 *
 * Statements are immutable by construction (a `statement_id`
 * always materializes the same rows), and a settled chart entry
 * (`result` or `error` set) never changes either, so caching for
 * the tab's lifetime is safe. The cache solves two problems the
 * chat UI hits constantly:
 *
 *   1. Re-mount churn: streaming assistant text re-renders the
 *      markdown on every chunk, React StrictMode double-mounts
 *      effects in dev, and any parent re-render can shift slot
 *      identity. Without a cache, each remount cancels the
 *      in-flight fetch and starts another. With it, remounts hit
 *      the cache synchronously - zero network, zero spinner flash.
 *   2. Concurrent consumers: two slots pointing at the same id
 *      (e.g. user toggles a thread that already rendered the
 *      same chart in history) dedupe to a single in-flight
 *      promise instead of racing parallel fetches.
 *
 * Two-state entry shape: `pending` while a fetch is in flight,
 * `ready` once it settles (including 404 -> `data: undefined`).
 * Errors are NOT cached - the entry is deleted on rejection so
 * the next consumer retries. Per-consumer cancellation only
 * detaches that consumer from the promise; the fetch keeps
 * running for any other live consumer. Page reload clears
 * everything. Keyed by `<type>:<id>` (e.g. `chart:abc123`).
 */
type FetchCacheEntry<T> =
  { kind: "pending"; promise: Promise<T | undefined> } | { kind: "ready"; data: T | undefined };

const fetchCache = new Map<string, FetchCacheEntry<unknown>>();

/**
 * Resolve `key` through the by-id cache. See {@link fetchCache}
 * for the lifecycle. `fetcher` performs the underlying single-shot
 * request ({@link MastraPluginClient.chart} /
 * {@link MastraPluginClient.statement}), resolving to `undefined` on a
 * 404. `isTerminal` lets callers opt out of caching responses that
 * aren't actually settled yet (e.g. a chart whose planner is still
 * working): only `true` answers land as `kind: "ready"`, everything
 * else is dropped so the next mount refetches.
 *
 * 404s always cache (as `data: undefined`) - unknown ids stay
 * unknown for the tab's lifetime, mirroring the slot semantics
 * ("expired / never minted -> render nothing").
 */
async function fetchByIdCached<T>(
  key: string,
  fetcher: () => Promise<T | undefined>,
  isTerminal: (data: T) => boolean,
): Promise<T | undefined> {
  const existing = fetchCache.get(key) as FetchCacheEntry<T> | undefined;
  if (existing?.kind === "ready") return existing.data;
  if (existing?.kind === "pending") return existing.promise;

  const promise = (async (): Promise<T | undefined> => {
    const data = await fetcher();
    if (data === undefined) {
      fetchCache.set(key, { kind: "ready", data: undefined });
      return undefined;
    }
    if (isTerminal(data)) {
      fetchCache.set(key, { kind: "ready", data });
    } else {
      fetchCache.delete(key);
    }
    return data;
  })().catch((err: unknown) => {
    fetchCache.delete(key);
    throw err;
  });

  fetchCache.set(key, { kind: "pending", promise } as FetchCacheEntry<unknown>);
  return promise;
}

/** Synchronous cache peek used to seed initial state on mount. */
function readFetchCache<T>(key: string | undefined): T | undefined {
  if (!key) return undefined;
  const e = fetchCache.get(key) as FetchCacheEntry<T> | undefined;
  return e?.kind === "ready" ? e.data : undefined;
}

/**
 * React hook for any resource the Mastra plugin exposes as
 * `/<resource>/:id`. Powers the chart, statement, and visualization slots
 * in the chat UI; the slot-specific hooks below are thin
 * adapters that pick the right cache `key`, `fetcher`, and
 * terminal check.
 *
 * Cached through {@link fetchByIdCached} - re-mounts (StrictMode,
 * markdown re-parses during streaming, parent re-renders) hit
 * the cache synchronously instead of re-firing the network call.
 * Per-consumer unmount only detaches that consumer from the
 * shared promise; the underlying fetch keeps running for any
 * other live consumer.
 *
 * `key`, `fetcher`, and `isTerminal` must be referentially stable
 * (memoized by the caller) so the effect doesn't refire every render.
 */
function useByIdFetch<T>(
  key: string | undefined,
  fetcher: () => Promise<T | undefined>,
  isTerminal: (data: T) => boolean,
): ByIdFetchState<T> {
  const [data, setData] = useState<T | undefined>(() => readFetchCache<T>(key));
  const [loading, setLoading] = useState(
    () => key !== undefined && readFetchCache<T>(key) === undefined,
  );
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!key) {
      setData(undefined);
      setLoading(false);
      setError(null);
      return;
    }
    const cached = readFetchCache<T>(key);
    if (cached !== undefined) {
      setData(cached);
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setData(undefined);
    setError(null);
    setLoading(true);

    fetchByIdCached<T>(key, fetcher, isTerminal)
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(toError(e));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [key, fetcher, isTerminal]);

  return { data, loading, error };
}

/**
 * `isTerminal` for {@link useChartFetch}. A chart entry is
 * "ready to cache forever" only once the planner has either
 * landed an Echarts spec (`result`) or surfaced a failure
 * (`error`). Entries with neither field are pathologically slow
 * planners that exceeded the server's long-poll budget; leaving
 * them uncached means a re-mount can retry instead of being
 * stuck on a stale "in-flight" snapshot for the tab's lifetime.
 *
 * Module-level so the {@link useByIdFetch} effect's dep array
 * stays stable - inlining a fresh closure would refire the
 * effect on every render.
 */
const chartIsTerminal = (c: Chart): boolean => c.result !== undefined || c.error !== undefined;

/**
 * `isTerminal` for {@link useStatementFetch}. A statement
 * response is always terminal - the Statement Execution API
 * returns the rows in one shot, so any 200 is cacheable.
 */
const statementIsTerminal = (_: StatementData): boolean => true;

/**
 * Fetch a chart by id from the Mastra plugin's generic
 * `/embed/chart/:id` endpoint via {@link MastraPluginClient.chart}.
 * Used by the chat UI to resolve `[chart:<chartId>]` markers the agent
 * embeds in prose.
 *
 * The chart planner runs in the background after `prepare_chart`
 * mints the id, so the server long-polls the cache until the
 * entry settles (`result` or `error` set) and returns the final
 * payload in a single response. The hook performs ONE cached
 * fetch and surfaces:
 *
 *   - `data.result` set → render the Echarts spec.
 *   - `data.error` set → surface via `data.error`.
 *   - `data` with neither field (planner exceeded the server's
 *     long-poll budget) → render nothing; this answer is NOT
 *     cached, so a re-mount will retry.
 *   - `data === undefined` (404) → unknown / expired id; render
 *     nothing.
 */
export const useChartFetch = (chartId: string | undefined): ByIdFetchState<Chart> => {
  const client = useMastraClient();
  const key = chartId ? `chart:${chartId}` : undefined;
  const fetcher = useCallback(() => client.chart(chartId as string), [client, chartId]);
  return useByIdFetch<Chart>(key, fetcher, chartIsTerminal);
};

/**
 * Fetch the rows of a Databricks statement by id from the Mastra
 * plugin's generic `/embed/data/:id` endpoint via
 * {@link MastraPluginClient.statement}. Used by the chat UI to resolve
 * `[data:<statement_id>]` markers the agent embeds in prose.
 * Server-side, the route reuses the `get_statement` tool's fetch +
 * coercion pipeline so the shape matches what the LLM saw for the same
 * statement; `data.truncated` signals the server clipped to its row
 * cap. Cached for the tab's lifetime because a `statement_id`
 * materializes the same rows forever.
 */
export const useStatementFetch = (
  statementId: string | undefined,
): ByIdFetchState<StatementData> => {
  const client = useMastraClient();
  const key = statementId ? `data:${statementId}` : undefined;
  const fetcher = useCallback(() => client.statement(statementId as string), [client, statementId]);
  return useByIdFetch<StatementData>(key, fetcher, statementIsTerminal);
};

/** Fetch a direct Genie statement through the OBO-only visualization resolver. */
export const useVisualizationFetch = (
  statementId: string | undefined,
): ByIdFetchState<StatementData> => {
  const client = useMastraClient();
  const key = statementId ? `visualization:${statementId}` : undefined;
  const fetcher = useCallback(
    () => client.visualization(statementId as string),
    [client, statementId],
  );
  return useByIdFetch<StatementData>(key, fetcher, statementIsTerminal);
};
