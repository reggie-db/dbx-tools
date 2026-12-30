/**
 * Express adapters for the shared model-gateway service.
 *
 * @module
 */

import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { openEventStream, requestHeaders, writeEvent } from "@dbx-tools/appkit";
import { AiDecideError, classifyModelFailure } from "@dbx-tools/model";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import {
  MODEL_EVENT_VERSION,
  type ClientProtocol,
  type ModelRequestTerminal,
} from "@dbx-tools/shared-model";
import {
  AiDecideUpgradeInputSchema,
  aiDecidePublicSession,
  aiDecideReportedHeaders,
  MODEL_GATEWAY_ROUTES,
} from "@dbx-tools/shared-model-gateway";
import type express from "express";

import { ModelGateway, ModelGatewayError } from "./gateway.ts";
import { isCodexRequest, UnsupportedGatewayFeatureError } from "./router.ts";
import { SmartRouterError } from "./smart-router.ts";

const logger = log.logger("appkit/model-gateway/http");

/**
 * How the caller of an AI Decide record route authenticated. Anonymous callers
 * receive records without prompt-derived fields; a credential that does not
 * verify is rejected rather than downgraded.
 */
export type ModelGatewayCaller = "anonymous" | "authenticated" | "rejected";

/** Classify a request's caller for the host that serves the routes. */
export type ModelGatewayCallerResolver = (request: express.Request) => ModelGatewayCaller;

/** One HTTP route served by both the AppKit plugin and the standalone gateway. */
export interface ModelGatewayHttpRoute {
  readonly name: keyof typeof MODEL_GATEWAY_ROUTES;
  readonly method: "get" | "post";
  /** Mount-relative path. */
  readonly path: string;
  /** Serve callers that present no credential; the handler applies its own access policy. */
  readonly anonymous?: boolean;
  readonly handler: (request: express.Request, response: express.Response) => Promise<void>;
}

const INFERENCE_PROTOCOLS = {
  chatCompletions: "openai-chat",
  responses: "openai-responses",
  messages: "anthropic-messages",
  embeddings: "openai-embeddings",
} as const satisfies Partial<Record<keyof typeof MODEL_GATEWAY_ROUTES, ClientProtocol>>;

/**
 * Routes `gateway` serves. The event feed is absent unless the gateway enables it.
 * `caller` decides whether AI Decide record routes return prompt-derived fields.
 */
export function modelGatewayHttpRoutes(
  gateway: ModelGateway,
  caller: ModelGatewayCallerResolver,
): readonly ModelGatewayHttpRoute[] {
  const route = (
    name: ModelGatewayHttpRoute["name"],
    method: ModelGatewayHttpRoute["method"],
    handler: ModelGatewayHttpRoute["handler"],
    anonymous = false,
  ): ModelGatewayHttpRoute => ({
    name,
    method,
    path: MODEL_GATEWAY_ROUTES[name],
    ...(anonymous ? { anonymous } : {}),
    handler,
  });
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
    route(
      "aiDecideDecision",
      "get",
      (request, response) => sendAiDecideDecision(gateway, caller, request, response),
      true,
    ),
    route("aiDecideSession", "get", (request, response) =>
      sendAiDecideSession(gateway, caller, request, response),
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

/** Reject a credential that does not verify. */
export function sendInvalidCredentials(response: express.Response): void {
  response
    .status(401)
    .setHeader("www-authenticate", "Bearer")
    .json({
      error: {
        message: "Invalid or missing model-gateway bearer token.",
        type: "authentication_error",
        code: "invalid_bearer_token",
      },
    });
}

/**
 * Send one retained AI Decide decision, or 404 when it is unknown or expired. An
 * authenticated caller gets its own full record; an anonymous caller gets any
 * principal's record by its random id, without prompt-derived fields.
 */
export async function sendAiDecideDecision(
  gateway: ModelGateway,
  caller: ModelGatewayCallerResolver,
  request: express.Request,
  response: express.Response,
): Promise<void> {
  try {
    const access = caller(request);
    if (access === "rejected") return sendInvalidCredentials(response);
    const decisionId = String(request.params.decisionId);
    const decision =
      access === "authenticated"
        ? await gateway.aiDecideDecision(decisionId)
        : await gateway.aiDecidePublicDecision(decisionId);
    if (!decision) return sendNotFound(response, "AI Decide decision was not found");
    for (const [name, value] of Object.entries(aiDecideReportedHeaders(decision))) {
      response.setHeader(name, value);
    }
    response.json(decision);
  } catch (error) {
    sendError("openai-responses", response, error);
  }
}

/**
 * Send the AI Decide routing state of one session, or 404 when nothing is
 * retained. The host's access policy still admits the caller; within it, only an
 * authenticated caller receives prompt-derived decision fields.
 */
export async function sendAiDecideSession(
  gateway: ModelGateway,
  caller: ModelGatewayCallerResolver,
  request: express.Request,
  response: express.Response,
): Promise<void> {
  try {
    const access = caller(request);
    if (access === "rejected") return sendInvalidCredentials(response);
    const session = await gateway.aiDecideSession(String(request.params.sessionId));
    if (!session) return sendNotFound(response, "AI Decide session was not found");
    response.json(access === "authenticated" ? session : aiDecidePublicSession(session));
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
    );
    response.json(upgrade);
  } catch (error) {
    sendError("openai-responses", response, error);
  }
}

function sendNotFound(response: express.Response, message: string): void {
  response.status(404).json({ error: { message, type: "invalid_request_error", code: 404 } });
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
    error instanceof SmartRouterError ||
    error instanceof UnsupportedGatewayFeatureError
      ? error.status
      : 500;
  const message = error instanceof Error ? error.message : "Model gateway request failed";
  if (error instanceof ModelGatewayError) {
    for (const [name, value] of Object.entries(error.headers)) response.setHeader(name, value);
  }
  if (protocol === "anthropic-messages") {
    response.status(status).json({
      type: "error",
      error: { type: status < 500 ? "invalid_request_error" : "api_error", message },
    });
    return;
  }
  response.status(status).json({
    error: {
      message,
      type: status < 500 ? "invalid_request_error" : "api_error",
      code: error instanceof ModelGatewayError ? error.code : status,
    },
  });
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
