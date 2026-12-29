/**
 * Foreground model-gateway server for hosts that run no other AppKit plugins.
 *
 * @module
 */

import { server } from "@databricks/appkit";
import { createApp, createWorkspaceClient } from "@dbx-tools/appkit";
import { listenerAccess } from "@dbx-tools/auth-fetch";
import {
  MODEL_GATEWAY_STANDALONE_HEALTH_PATH,
  resolveModelGatewayOptions,
  type ModelGatewayOptions,
  type ResolvedModelGatewayOptions,
} from "@dbx-tools/shared-model-gateway";
import type express from "express";

import { ModelGateway } from "../gateway.ts";
import type { ModelGatewayProfile } from "../profile-fallback.ts";
import { DatabricksModelRegistry } from "../registry.ts";
import { modelGatewayHttpRoutes } from "../routes.ts";
import {
  SMART_ROUTER_DEFAULT_SETTINGS,
  smartRouterCandidates,
  SmartRouterService,
} from "../smart-router.ts";

type AppKitServerOptions = NonNullable<Parameters<typeof server>[0]>;

/** Resolve AppKit server settings for the standalone model gateway. */
export function modelGatewayServerOptions(options: ModelGatewayOptions = {}): AppKitServerOptions {
  return appKitServerOptions(resolveModelGatewayOptions(options));
}

function appKitServerOptions(options: ResolvedModelGatewayOptions): AppKitServerOptions {
  return {
    bodyLimit: options.bodyLimit,
    host: options.listen.host,
    port: options.listen.port,
  };
}

/** Access policy for standalone model-gateway HTTP routes. */
export interface GatewayAccessOptions {
  /** Allow a direct loopback socket peer without a bearer token. */
  readonly allowLoopback: boolean;
  /** Optional bearer token required for every other socket peer. */
  readonly bearerToken?: string;
}

/** Allow direct loopback access or require one configured bearer token. */
export function gatewayBearerMiddleware(options: GatewayAccessOptions): express.RequestHandler {
  const admitted = listenerAccess(options);
  return (request, response, next) => {
    if (
      admitted({
        remoteAddress: request.socket.remoteAddress,
        authorization: request.header("authorization"),
      })
    ) {
      next();
      return;
    }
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
  };
}

/** Guard `application` with the access policy, then serve every gateway route from its origin. */
export function registerModelGatewayRoutes(
  application: Pick<express.Application, "use" | "get" | "post">,
  gateway: ModelGateway,
  access: GatewayAccessOptions,
): void {
  application.use(gatewayBearerMiddleware(access));
  for (const { name, method, path, handler } of modelGatewayHttpRoutes(gateway)) {
    application[method](
      name === "health" ? MODEL_GATEWAY_STANDALONE_HEALTH_PATH : path,
      (request, response) => void handler(request, response),
    );
  }
}

/** Start the foreground model gateway and keep its AppKit server active. */
export async function startModelGateway(options: ModelGatewayOptions = {}): Promise<void> {
  const resolved = resolveModelGatewayOptions(options);
  if (!resolved.allowLoopback && !resolved.bearerToken) {
    throw new Error("A model-gateway bearer token is required unless loopback access is allowed.");
  }
  const profiles = await createModelGatewayProfiles(resolved.profile);
  const gateway = new ModelGateway({ ...resolved, profiles, persistCatalogue: true });
  await createApp({
    client: profiles[0]!.client,
    plugins: [server(appKitServerOptions(resolved))],
    interceptor: (context) => {
      context.onLifecycle("shutdown", () => gateway.close());
    },
    onPluginsReady(appkit) {
      appkit.server.extend((application) => {
        registerModelGatewayRoutes(application, gateway, resolved);
      });
    },
  }).catch(async (error: unknown) => {
    await gateway.close();
    throw error;
  });
}

/** Select one concrete model from arbitrary file/stdin content and exit. */
export async function selectSmartRouterModel(
  options: ModelGatewayOptions,
  input: unknown,
): Promise<Readonly<Record<string, unknown>>> {
  const resolved = resolveModelGatewayOptions(options);
  const client = await createWorkspaceClient({
    ...(resolved.profile?.[0] ? { profile: resolved.profile[0] } : {}),
  });
  const registry = new DatabricksModelRegistry({
    client,
    preferSystemModels: resolved.preferSystemModels,
  });
  const service = new SmartRouterService({
    ...SMART_ROUTER_DEFAULT_SETTINGS,
    contextTokenBudget: resolved.smartRouterContextTokenBudget,
    probeRefreshIntervalMs: resolved.smartRouterProbeRefreshIntervalMs,
    probeTtlMs: resolved.smartRouterProbeTtlMs,
    routeTtlSeconds: resolved.smartRouterRouteTtlSeconds,
    timeoutMs: resolved.smartRouterTimeoutMs,
  });
  try {
    const targets = (await registry.list()).filter(
      (target) => target.capabilities.chat && target.capabilities.aiGatewayCodex,
    );
    const candidates = smartRouterCandidates(targets, "codex");
    const selected = await service.select(input, candidates, { client });
    return {
      model: selected.value.id,
      modelServiceName: selected.value.modelServiceName,
      routeModel: selected.routeModel,
      harness: selected.harness,
      routerName: selected.routerName,
      latencyMs: selected.latencyMs,
      ...(selected.rationale ? { rationale: selected.rationale } : {}),
      ...(selected.params ? { params: selected.params } : {}),
    };
  } finally {
    service.dispose();
    await registry.close();
  }
}

/**
 * Interactive login stays available for an expired profile credential, with the
 * auth package's default login timeout. Requests queued behind that login give
 * up after this bound so profile fallback can move them to another profile.
 */
const PROFILE_CREDENTIAL_LOCK_TIMEOUT_MS = 30_000;

async function createModelGatewayProfiles(
  profiles: readonly string[] | undefined,
): Promise<readonly ModelGatewayProfile[]> {
  const names = profiles && profiles.length > 0 ? profiles : [undefined];
  return Promise.all(
    names.map(async (profile) => {
      const client = await createWorkspaceClient({
        ...(profile ? { profile } : {}),
        auth: { lockTimeoutMs: PROFILE_CREDENTIAL_LOCK_TIMEOUT_MS },
      });
      return {
        ...(profile ? { profile } : {}),
        workspace: await client.getHost(),
        client,
      };
    }),
  );
}
