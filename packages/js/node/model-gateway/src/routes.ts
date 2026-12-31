/**
 * Optional Express adapters for the shared model-gateway service.
 *
 * The in-process gateway does not import or start this adapter.
 *
 * @module
 */

import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { openEventStream, requestHeaders, writeEvent } from "@dbx-tools/appkit";
import { AiDecideError, classifyModelFailure } from "@dbx-tools/model";
import { isRecord, log, toError, toSerializable } from "@dbx-tools/shared-core";
import {
  MODEL_EVENT_VERSION,
  type ClientProtocol,
  type ModelRequestTerminal,
} from "@dbx-tools/shared-model";
import {
  AI_DECIDE_MESSAGES_QUERY,
  AI_DECIDE_RECORD_VIEW_QUERY,
  AiDecideMessagesQuerySchema,
  aiDecideDecisionSummary,
  aiDecideSessionWithoutMessages,
  aiDecideWithoutMessages,
  AiDecideRecordViewSchema,
  aiDecideSessionSummary,
  AiDecideUpgradeInputSchema,
  aiDecideReportedHeaders,
  gatewayErrorResponse,
  MODEL_GATEWAY_ROUTES,
  type AiDecideRecordView,
  aIDecide,
} from "@dbx-tools/shared-model-gateway";
import type express from "express";

import {
  ModelGateway,
  ModelGatewayError,
  UnsupportedGatewayFeatureError,
} from "@dbx-tools/model-runtime";

const logger = log.logger("appkit/model-gateway/http");

/** One optional HTTP route served by the standalone gateway. */
export interface ModelGatewayHttpRoute {
  readonly name: keyof typeof MODEL_GATEWAY_ROUTES;
  readonly method: "get" | "post";
  /** Mount-relative path. */
  readonly path: string;
  readonly handler: (request: express.Request, response: express.Response) => Promise<void>;
}

const INFERENCE_PROTOCOLS = {
  chatCompletions: "openai-chat",
  responses: "openai-responses",
  messages: "anthropic-messages",
  embeddings: "openai-embeddings",
} as const satisfies Partial<Record<keyof typeof MODEL_GATEWAY_ROUTES, ClientProtocol>>;

/** Return whether a request selects Codex compatibility behavior. */
export function isCodexRequest(request: express.Request): boolean {
  if (request.header("originator")?.toLowerCase().includes("codex") === true) return true;
  const clientVersion = request.query.client_version;
  return typeof clientVersion === "string" && clientVersion.trim().length > 0;
}

/** Routes `gateway` serves. The event feed is absent unless the gateway enables it. */
export function modelGatewayHttpRoutes(gateway: ModelGateway): readonly ModelGatewayHttpRoute[] {
  const route = (
    name: ModelGatewayHttpRoute["name"],
    method: ModelGatewayHttpRoute["method"],
    handler: ModelGatewayHttpRoute["handler"],
  ): ModelGatewayHttpRoute => ({ name, method, path: MODEL_GATEWAY_ROUTES[name], handler });
  return [
    route("health", "get", async (_request, response) => sendHealth(response)),
    ...(gateway.eventsEnabled
      ? [route("events", "get", async (_request, response) => sendEvents(gateway, response))]
      : []),
    route("models", "get", (request, response) => sendModels(gateway, request, response)),
    ...(Object.keys(INFERENCE_PROTOCOLS) as (keyof typeof INFERENCE_PROTOCOLS)[]).map((name) =>
      route(name, "post", (request, response) =>
        sendInference(gateway, INFERENCE_PROTOCOLS[name], request, response),
      ),
    ),
    route("aiDecideDecision", "get", (request, response) =>
      sendAiDecideDecision(gateway, request, response),
    ),
    route("aiDecideSession", "get", (request, response) =>
      sendAiDecideSession(gateway, request, response),
    ),
    route("aiDecideUpgrade", "post", (request, response) =>
      sendAiDecideUpgrade(gateway, request, response),
    ),
  ];
}

/** Send the lightweight compatibility health response. */
export function sendHealth(response: express.Response): void {
  response.json({ ready: true });
}

/** Stream privacy-bounded, process-local gateway events until the client disconnects. */
export function sendEvents(gateway: ModelGateway, response: express.Response): void {
  if (!gateway.eventsEnabled) {
    response.status(404).end();
    return;
  }
  const signal = openEventStream(response);
  let unsubscribe: () => void = () => undefined;
  unsubscribe = gateway.subscribe((event) => {
    if (signal.aborted || response.writableEnded) return;
    try {
      writeEvent(response, { event: event.type, data: event });
      if (response.writableNeedDrain) {
        unsubscribe();
        writeEvent(response, {
          event: "gap",
          data: {
            type: "gap",
            version: MODEL_EVENT_VERSION,
            instanceId: event.instanceId,
            sequence: event.sequence,
            timestamp: new Date().toISOString(),
            dropped: 1,
          },
        });
        response.end();
      }
    } catch {
      unsubscribe();
      response.end();
    }
  });
  signal.addEventListener("abort", unsubscribe, { once: true });
}

/** Read `?view=`; an unknown value is a 400 rather than a silent full record. */
function recordView(request: express.Request): AiDecideRecordView {
  const parsed = AiDecideRecordViewSchema.safeParse(request.query[AI_DECIDE_RECORD_VIEW_QUERY]);
  if (!parsed.success) {
    throw new ModelGatewayError(400, `${AI_DECIDE_RECORD_VIEW_QUERY} must be full or summary`);
  }
  return parsed.data;
}

/** Expand JSON objects and arrays held in record strings, such as router criteria. */
function expandJsonText<T>(record: T): unknown {
  return toSerializable(record, { parseNested: ["object", "array"] }) ?? record;
}

/** Read `?messages=`; chat content is omitted unless the caller asks for it. */
function includeMessages(request: express.Request): boolean {
  const parsed = AiDecideMessagesQuerySchema.safeParse(request.query[AI_DECIDE_MESSAGES_QUERY]);
  if (!parsed.success) {
    throw new ModelGatewayError(400, `${AI_DECIDE_MESSAGES_QUERY} must be true or false`);
  }
  return parsed.data;
}

/** Read `?agent=`, which addresses one subagent's records. */
function subagent(request: express.Request): string | undefined {
  const value = request.query[aIDecide.AI_DECIDE_AGENT_QUERY];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.trim()) {
    throw new ModelGatewayError(400, `${aIDecide.AI_DECIDE_AGENT_QUERY} must be one non-empty id`);
  }
  return value.trim();
}

/**
 * Send one retained AI Decide decision record, or 404 when it is unknown or expired.
 * `?view=summary` returns only the display-safe summary fields; the full view
 * omits chat content unless `?messages=true`.
 */
export async function sendAiDecideDecision(
  gateway: ModelGateway,
  request: express.Request,
  response: express.Response,
): Promise<void> {
  try {
    const view = recordView(request);
    const messages = includeMessages(request);
    const decision = await gateway.aiDecideDecision(String(request.params.decisionId));
    if (!decision) return sendNotFound(response, "AI Decide decision was not found");
    for (const [name, value] of Object.entries(aiDecideReportedHeaders(decision))) {
      response.setHeader(name, value);
    }
    response.json(
      expandJsonText(
        view === "summary"
          ? aiDecideDecisionSummary(decision)
          : messages
            ? decision
            : aiDecideWithoutMessages(decision),
      ),
    );
  } catch (error) {
    sendError("openai-responses", response, error);
  }
}

/**
 * Send the AI Decide routing state of one session, or 404 when nothing is retained.
 * `?view=summary` reduces every decision, including affinities, to its summary;
 * the full view omits chat content unless `?messages=true`.
 */
export async function sendAiDecideSession(
  gateway: ModelGateway,
  request: express.Request,
  response: express.Response,
): Promise<void> {
  try {
    const view = recordView(request);
    const messages = includeMessages(request);
    const session = await gateway.aiDecideSession(
      String(request.params.sessionId),
      subagent(request),
    );
    if (!session) return sendNotFound(response, "AI Decide session was not found");
    response.json(
      expandJsonText(
        view === "summary"
          ? aiDecideSessionSummary(session)
          : messages
            ? session
            : aiDecideSessionWithoutMessages(session),
      ),
    );
  } catch (error) {
    sendError("openai-responses", response, error);
  }
}

/** Request an upward-only model upgrade: 400 for invalid input, 409 when rejected. */
export async function sendAiDecideUpgrade(
  gateway: ModelGateway,
  request: express.Request,
  response: express.Response,
): Promise<void> {
  try {
    const parsed = AiDecideUpgradeInputSchema.safeParse(record(request.body));
    if (!parsed.success) {
      throw new ModelGatewayError(
        400,
        parsed.error.issues[0]?.message ?? "Invalid upgrade request",
      );
    }
    const upgrade = await gateway.requestAiDecideUpgrade(
      String(request.params.sessionId),
      parsed.data,
      subagent(request),
    );
    response.json(upgrade);
  } catch (error) {
    sendError("openai-responses", response, error);
  }
}

function sendNotFound(response: express.Response, message: string): void {
  response.status(404).json(gatewayErrorResponse("openai-responses", { status: 404, message }));
}

/** Send the active principal's dynamic model catalogue. */
export async function sendModels(
  gateway: ModelGateway,
  request: express.Request,
  response: express.Response,
): Promise<void> {
  const startedAt = Date.now();
  logger.debug("models request", requestContext(request));
  try {
    const payload = await gateway.models(
      isCodexRequest(request),
      optionalSearch(request.query.search),
      optionalModelSource(request.query.model_source ?? request.query.modelSource),
      optionalBoolean(request.query.catalog, "catalog"),
    );
    response.json(payload);
    logger.debug("models response", {
      ...requestContext(request),
      elapsedMs: Date.now() - startedAt,
      status: response.statusCode,
    });
  } catch (error) {
    logger.error("models request failed", {
      ...requestContext(request),
      elapsedMs: Date.now() - startedAt,
      error: toError(error),
    });
    sendError("openai-responses", response, error);
  }
}

/** Execute and stream one model request through Express with cancellation. */
export async function sendInference(
  gateway: ModelGateway,
  protocol: ClientProtocol,
  request: express.Request,
  response: express.Response,
  now: typeof performance.now = () => performance.now(),
): Promise<void> {
  const startedAt = now();
  const controller = new AbortController();
  let publishTerminal: ((terminal: ModelRequestTerminal) => void) | undefined;
  let terminal = false;
  let transportFailed = false;
  let failure: Pick<ModelRequestTerminal, "errorCategory" | "failureStage"> = {};
  const finish = (outcome: ModelRequestTerminal["outcome"]) => {
    if (terminal) return;
    terminal = true;
    publishTerminal?.({
      durationMs: Math.max(0, now() - startedAt),
      outcome,
      status: outcome === "aborted" && !response.headersSent ? 499 : response.statusCode,
      ...(outcome === "aborted"
        ? {
            errorCategory: "cancelled" as const,
            failureStage: response.headersSent
              ? ("downstream-delivery" as const)
              : ("upstream-headers" as const),
          }
        : outcome === "error"
          ? {
              errorCategory: classifyModelFailure(response.statusCode) ?? "transport",
              failureStage: "upstream-headers" as const,
              ...failure,
            }
          : {}),
    });
    request.off("aborted", abort);
    response.off("close", close);
    response.off("finish", completed);
    response.off("error", failed);
  };
  const completed = () =>
    finish(
      transportFailed || response.statusCode < 200 || response.statusCode >= 300
        ? "error"
        : "completed",
    );
  const failed = (error: unknown) => {
    transportFailed = true;
    if (!failure.failureStage) {
      failure = {
        errorCategory: classifyModelFailure(undefined, error) ?? "transport",
        failureStage: "downstream-delivery",
      };
    }
  };
  const abort = () => {
    if (response.writableFinished) return;
    logger.debug("client disconnected", {
      ...requestContext(request),
      elapsedMs: now() - startedAt,
      protocol,
    });
    controller.abort(new Error("Model gateway client disconnected"));
  };
  const close = () => {
    if (response.writableFinished) {
      completed();
      return;
    }
    finish(transportFailed ? "error" : "aborted");
    abort();
  };
  request.once("aborted", abort);
  response.once("close", close);
  response.once("finish", completed);
  response.once("error", failed);
  try {
    const body = record(request.body);
    logger.debug("inference request", {
      ...requestContext(request),
      model: typeof body.model === "string" ? body.model : undefined,
      protocol,
      stream: body.stream === true,
    });
    const upstream = await gateway.inference(
      protocol,
      body,
      requestHeaders(request),
      controller.signal,
      (publish) => {
        publishTerminal = publish;
      },
    );
    response.status(upstream.status);
    upstream.headers.forEach((value, name) => response.setHeader(name, value));
    if (!upstream.body) {
      response.end();
      logger.debug("inference response", {
        ...requestContext(request),
        elapsedMs: now() - startedAt,
        protocol,
        status: upstream.status,
        upstreamProtocol: upstream.headers.get("x-dbx-tools-upstream"),
      });
      return;
    }
    const source = Readable.fromWeb(upstream.body as never);
    source.once("error", (error) => {
      if (!failure.failureStage) {
        failure = {
          errorCategory: classifyModelFailure(undefined, error) ?? "transport",
          failureStage: "upstream-body",
        };
      }
    });
    await pipeline(source, response);
    logger.debug("inference stream completed", {
      ...requestContext(request),
      elapsedMs: now() - startedAt,
      protocol,
      status: upstream.status,
      upstreamProtocol: upstream.headers.get("x-dbx-tools-upstream"),
    });
  } catch (error) {
    if (controller.signal.aborted) {
      response.destroy();
      return;
    }
    transportFailed = true;
    if (!failure.failureStage) {
      const status =
        error instanceof ModelGatewayError || error instanceof UnsupportedGatewayFeatureError
          ? error.status
          : undefined;
      failure = {
        errorCategory: classifyModelFailure(status, error) ?? "internal",
        failureStage:
          error instanceof ModelGatewayError && (status === 400 || status === 404 || status === 422)
            ? "validation"
            : response.headersSent
              ? "downstream-delivery"
              : "upstream-headers",
      };
    }
    logger.error("inference request failed", {
      ...requestContext(request),
      elapsedMs: now() - startedAt,
      error: toError(error),
      protocol,
    });
    if (response.headersSent || response.destroyed) {
      response.destroy(error instanceof Error ? error : undefined);
      return;
    }
    sendError(protocol, response, error);
  }
}

function sendError(protocol: ClientProtocol, response: express.Response, error: unknown): void {
  const status =
    error instanceof ModelGatewayError ||
    error instanceof AiDecideError ||
    error instanceof UnsupportedGatewayFeatureError
      ? error.status
      : 500;
  const message = error instanceof Error ? error.message : "Model gateway request failed";
  if (error instanceof ModelGatewayError) {
    for (const [name, value] of Object.entries(error.headers)) response.setHeader(name, value);
  }
  const code = error instanceof ModelGatewayError ? error.code : undefined;
  response.status(status).json(gatewayErrorResponse(protocol, { status, message, code }));
}

function record(value: unknown): Record<string, unknown> {
  if (isRecord(value)) return value;
  throw new ModelGatewayError(400, "Request body must be a JSON object");
}

function optionalSearch(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new ModelGatewayError(400, "search must be a string");
  }
  return value;
}

function optionalModelSource(value: unknown): "foundation" | "custom" | "all" {
  if (value === undefined) return "foundation";
  if (value === "foundation" || value === "custom" || value === "all") return value;
  throw new ModelGatewayError(400, "model_source must be foundation, custom, or all");
}

function optionalBoolean(value: unknown, name: string): boolean {
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new ModelGatewayError(400, `${name} must be true or false`);
}

function requestContext(request: express.Request): Record<string, unknown> {
  return {
    method: request.method,
    path: request.path,
    requestId: request.header("x-request-id") ?? request.header("request-id"),
  };
}
