/**
 * Flag -> config -> default resolution for a standalone tunnel.
 *
 * The point of this module is that it does almost NOTHING itself: every gate
 * setting is handed straight to this package's own `resolveAuthGateConfig`, which
 * is the same function the in-process plugin path calls. A command therefore
 * cannot drift from the plugin on a default, an env name, or a coercion rule - a
 * flag is just a value passed where the plugin's `config` object would go, and
 * `config.*` fills the rest in from the environment, a `.env` file, or
 * `databricks.yml`.
 *
 * @module
 */

import { configUtils } from "@dbx-tools/core";
import { databricksEnvironmentNames } from "@dbx-tools/shared-core";
import { z } from "zod";

import {
  AuthGateConfigSchema,
  resolveAuthGateConfig,
  ResolvedAuthGateConfigSchema,
} from "../auth.ts";
import {
  resolveTunnelTransport,
  TunnelInterceptorOptionsSchema,
  TunnelTransportSchema,
  type TunnelInterceptorOptions,
} from "../clients.ts";
import { FrpConfigSchema, resolveFrpConfig } from "../frp.ts";
import { PortrConfigSchema, PortrOptionsSchema, resolvePortrConfig } from "../portr.ts";
import { TunnelRouteSchema } from "./route-store.ts";

const gateFields = AuthGateConfigSchema.shape;
const transportFields = TunnelInterceptorOptionsSchema.shape;

export const TunnelOptionsSchema = z
  .object({
    transport: transportFields.transport.meta({ env: "TUNNEL_TRANSPORT" }),
    publicDomain: PortrOptionsSchema.shape.publicDomain,
    subdomain: transportFields.subdomain.meta({ env: "SUBDOMAIN" }),
    routeStore: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("SQLite database path or PostgreSQL connection URL for saved tunnel routes.")
      .meta({ env: "TUNNEL_ROUTE_STORE" }),
    portrToken: PortrOptionsSchema.shape.token.describe(
      "Portr token supplied by a secret manager or environment.",
    ),
    portrServer: PortrOptionsSchema.shape.server.describe(
      "Portr server supplied by a saved route store.",
    ),
    port: transportFields.port.meta({ env: databricksEnvironmentNames.appPort }),
    appPort: transportFields.port.describe("Private wrapped application port.").meta({
      env: ["TUNNEL_APP_PORT", "APP_PORT"],
    }),
    allow: gateFields.allow,
    subject: gateFields.subject,
    brandName: gateFields.brandName,
    passkeys: gateFields.passkeys,
    passkeyNamePrefix: gateFields.passkeyNamePrefix,
    message: gateFields.message,
    sessionTtlSeconds: gateFields.sessionTtlSeconds,
    codeTtlSeconds: gateFields.codeTtlSeconds,
    sessionCutoff: gateFields.sessionCutoff
      .unwrap()
      .options[0].trim()
      .min(1)
      .optional()
      .describe("Invalidate sessions issued before this value.")
      .meta({
        env: "TUNNEL_AUTH_SESSION_CUTOFF",
      }),
    storage: gateFields.storage.describe("Authentication database mode."),
    sqlitePath: gateFields.sqlitePath.describe("Local authentication SQLite file."),
    schemaName: gateFields.schemaName.describe(
      "PostgreSQL schema for authentication tables and migrations.",
    ),
    forwardHeaders: gateFields.forwardHeaders,
    gatePaths: gateFields.gatePaths,
    jwtSecretName: gateFields.jwtSecretName,
    bindHosts: gateFields.publicDomains.describe("Interface IPs the gate listens on."),
    insecure: gateFields.insecure,
    frpServer: transportFields.frpServer,
    frpPublicDomain: transportFields.frpPublicDomain.describe("FRP public HTTP domain."),
    frpServerPort: transportFields.frpServerPort,
    frpProtocol: transportFields.frpProtocol,
    frpToken: transportFields.frpToken,
    frpProxyName: transportFields.frpProxyName,
  })
  .strict()
  .describe("Public tunnel wrapper command-line options.");

export type TunnelOptions = z.output<typeof TunnelOptionsSchema>;

/** Options of the commands that only read or edit saved routes. */
export const TunnelRouteStoreOptionsSchema = TunnelOptionsSchema.pick({ routeStore: true });

/** Options accepted when saving one route. */
export const TunnelRegisterOptionsSchema = TunnelRouteStoreOptionsSchema.extend({
  publicDomain: TunnelOptionsSchema.shape.publicDomain.meta({ env: [] }),
  ...TunnelRouteSchema.pick({ rewriteUpstreamHost: true, restrictTo: true }).shape,
});

/** Options shared by every saved route the multi-route service keeps registered. */
export const TunnelServeOptionsSchema = TunnelOptionsSchema.omit({
  port: true,
  appPort: true,
  bindHosts: true,
  gatePaths: true,
  subdomain: true,
  publicDomain: true,
  frpServer: true,
  frpPublicDomain: true,
  frpServerPort: true,
  frpProtocol: true,
  frpToken: true,
  frpProxyName: true,
});

/** Options accepted by the commands that open one tunnel. */
export const TunnelCommandOptionsSchema = TunnelOptionsSchema.extend({
  ...TunnelRouteSchema.pick({ rewriteUpstreamHost: true }).shape,
  ...TunnelInterceptorOptionsSchema.pick({ frpPath: true, frpStripPrefix: true }).shape,
});

/** Parsed options of one tunnel command, plus a saved route's restriction. */
export type TunnelCommandOptions = z.output<typeof TunnelCommandOptionsSchema> &
  Pick<z.output<typeof TunnelRouteSchema>, "restrictTo">;

/** Tunnel options plus the FRP path controls accepted by wrapping commands. */
export type TunnelResolveOptions = TunnelOptions &
  Pick<z.output<typeof AuthGateConfigSchema>, "restrictTo"> &
  Pick<TunnelInterceptorOptions, "frpPath" | "frpStripPrefix">;

/** Listener ports resolved through the default dbx-tools configuration scope. */
const PortSourcesSchema = TunnelOptionsSchema.pick({ appPort: true }).extend({
  port: TunnelOptionsSchema.shape.port.default(8000),
});

/** Fully resolved listener, gate, and transport settings used to start a tunnel. */
export const ResolvedTunnelOptionsSchema = z
  .object({
    publicPort: TunnelOptionsSchema.shape.port.unwrap(),
    appPort: TunnelOptionsSchema.shape.appPort,
    bindHosts: TunnelOptionsSchema.shape.bindHosts.unwrap(),
    transport: TunnelTransportSchema,
    gateConfig: AuthGateConfigSchema.describe(
      "Explicit gate options before environment resolution.",
    ),
    gate: ResolvedAuthGateConfigSchema,
    portr: PortrConfigSchema.optional().describe("Resolved Portr transport, when configured."),
    frp: FrpConfigSchema.optional().describe("Resolved FRP transport, when configured."),
  })
  .strict()
  .describe("Resolved listener, gate, and transport settings for a standalone tunnel.");

export type ResolvedTunnelOptions = z.output<typeof ResolvedTunnelOptionsSchema>;

/** Resolve command flag values through the owning tunnel and auth-gate configuration rules. */
export function resolveTunnelOptions(options: TunnelResolveOptions): ResolvedTunnelOptions {
  // The Databricks Apps runtime contract: the platform routes to
  // DATABRICKS_APP_PORT, so the WRAPPER claims it and the wrapped app is moved
  // to a private one.
  const { port: publicPort, appPort } = configUtils.resolveOpts(PortSourcesSchema, options);
  const portr = resolvePortrConfig({
    publicDomain: options.publicDomain,
    subdomain: options.subdomain,
    server: options.portrServer,
    port: publicPort,
    token: options.portrToken,
  });
  const gateConfig: z.output<typeof AuthGateConfigSchema> = {
    allow: options.allow,
    restrictTo: options.restrictTo,
    subject: options.subject,
    brandName: options.brandName,
    passkeys: options.passkeys,
    passkeyNamePrefix: options.passkeyNamePrefix,
    message: options.message,
    sessionTtlSeconds: options.sessionTtlSeconds,
    codeTtlSeconds: options.codeTtlSeconds,
    sessionCutoff: options.sessionCutoff,
    storage: options.storage,
    sqlitePath: options.sqlitePath,
    schemaName: options.schemaName,
    forwardHeaders: options.forwardHeaders,
    gatePaths: options.gatePaths,
    jwtSecretName: options.jwtSecretName,
    insecure: options.insecure,
    // A saved subdomain names the gate's host; otherwise the gate resolves its own.
    publicDomain:
      options.subdomain && portr ? `${portr.subdomain}.${portr.server}` : options.publicDomain,
    publicDomains: options.frpPublicDomain ? [options.frpPublicDomain] : undefined,
  };
  return {
    publicPort,
    ...(appPort && appPort > 0 ? { appPort } : {}),
    bindHosts: options.bindHosts ?? [],
    transport: resolveTunnelTransport(options.transport),
    gateConfig,
    gate: resolveAuthGateConfig(gateConfig),
    portr,
    frp: resolveFrpConfig({
      publicDomain: options.frpPublicDomain,
      server: options.frpServer,
      serverPort: options.frpServerPort,
      protocol: options.frpProtocol,
      token: options.frpToken,
      proxyName: options.frpProxyName,
      path: options.frpPath,
      stripPrefix: options.frpStripPrefix,
      port: publicPort,
    }),
  };
}
