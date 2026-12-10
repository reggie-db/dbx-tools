/**
 * Flag -> config -> default resolution for `dbx tunnel`.
 *
 * The point of this module is that it does almost NOTHING itself: every gate
 * setting is handed straight to `@dbx-tools/tunnel`'s own
 * `plugin.resolveAuthGateConfig`, which is the same function the in-process
 * plugin path calls. The CLI therefore cannot drift from the plugin on a default,
 * an env name, or a coercion rule - a flag is just a value passed where the
 * plugin's `config` object would go, and `config.*` fills the rest in from the
 * environment, a `.env` file, or `databricks.yml`.
 *
 * @module
 */

import { configUtils } from "@dbx-tools/core";
import { databricksEnvironmentNames } from "@dbx-tools/shared-core";
import {
  AuthGateConfigSchema,
  ResolvedAuthGateConfigSchema,
  FrpConfigSchema,
  PortrConfigSchema,
  PortrOptionsSchema,
  TunnelInterceptorOptionsSchema,
  resolveFrpConfig,
  TunnelTransportSchema,
  resolveTunnelTransport,
  resolveAuthGateConfig,
  resolvePortrConfig,
} from "@dbx-tools/tunnel";
import { z } from "zod";

const gateFields = AuthGateConfigSchema.shape;
const transportFields = TunnelInterceptorOptionsSchema.shape;

export const TunnelOptionsSchema = z
  .object({
    transport: transportFields.transport.meta({ env: "TUNNEL_TRANSPORT" }),
    publicDomain: PortrOptionsSchema.shape.publicDomain.meta({ env: "TUNNEL_PUBLIC_DOMAIN" }),
    subdomain: transportFields.subdomain,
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
    portrServer: PortrConfigSchema.shape.server
      .optional()
      .describe("Portr server supplied by a saved route store."),
    port: transportFields.port.meta({
      env: databricksEnvironmentNames.appPort,
    }),
    appPort: transportFields.port.describe("Private wrapped application port.").meta({
      env: ["TUNNEL_APP_PORT", "APP_PORT"],
    }),
    allow: gateFields.allow.meta({ env: "TUNNEL_AUTH_ALLOW" }),
    subject: gateFields.subject.meta({ env: "TUNNEL_AUTH_SUBJECT" }),
    brandName: gateFields.brandName.meta({ env: "TUNNEL_AUTH_BRAND_NAME" }),
    passkeys: gateFields.passkeys.meta({ env: "TUNNEL_AUTH_PASSKEYS" }),
    passkeyNamePrefix: gateFields.passkeyNamePrefix.meta({
      env: "TUNNEL_AUTH_PASSKEY_NAME_PREFIX",
    }),
    message: gateFields.message.meta({ env: "TUNNEL_AUTH_MESSAGE" }),
    sessionTtlSeconds: gateFields.sessionTtlSeconds.meta({ env: "TUNNEL_AUTH_SESSION_TTL" }),
    codeTtlSeconds: gateFields.codeTtlSeconds.meta({ env: "TUNNEL_AUTH_CODE_TTL" }),
    sessionCutoff: gateFields.sessionCutoff
      .unwrap()
      .options[0].trim()
      .min(1)
      .optional()
      .describe("Invalidate sessions issued before this value.")
      .meta({
        env: "TUNNEL_AUTH_SESSION_CUTOFF",
      }),
    storage: gateFields.storage
      .describe("Authentication database mode.")
      .meta({ env: "TUNNEL_AUTH_STORAGE" }),
    sqlitePath: gateFields.sqlitePath.describe("Local authentication SQLite file.").meta({
      env: "TUNNEL_AUTH_SQLITE_PATH",
    }),
    schemaName: gateFields.schemaName
      .describe("PostgreSQL schema for authentication tables and migrations.")
      .meta({
        env: "TUNNEL_AUTH_SCHEMA",
      }),
    forwardHeaders: gateFields.forwardHeaders.meta({
      env: "TUNNEL_FORWARD_HEADERS",
    }),
    gatePaths: gateFields.gatePaths.meta({
      env: "TUNNEL_GATE_PATHS",
    }),
    jwtSecretName: gateFields.jwtSecretName,
    bindHosts: gateFields.publicDomains.describe("Interface IPs the gate listens on."),
    insecure: gateFields.insecure.meta({ env: "TUNNEL_INSECURE" }),
    frpServer: transportFields.frpServer.meta({ env: "FRP_SERVER" }),
    frpPublicDomain: transportFields.frpPublicDomain.describe("FRP public HTTP domain.").meta({
      env: "TUNNEL_FRP_PUBLIC_DOMAIN",
    }),
    frpServerPort: transportFields.frpServerPort.meta({ env: "FRP_SERVER_PORT" }),
    frpProtocol: transportFields.frpProtocol.meta({ env: "FRP_PROTOCOL" }),
    frpToken: transportFields.frpToken.meta({ env: ["FRP_TOKEN", "TUNNEL_TOKEN"] }),
    frpProxyName: transportFields.frpProxyName.meta({ env: "FRP_PROXY_NAME" }),
  })
  .strict()
  .describe("Public tunnel wrapper command-line options.");

export type TunnelOptions = z.output<typeof TunnelOptionsSchema>;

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

/** Resolve CLI flag values through the owning tunnel and auth-gate configuration rules. */
export function resolveTunnelOptions(options: TunnelOptions): ResolvedTunnelOptions {
  // The Databricks Apps runtime contract: the platform routes to
  // DATABRICKS_APP_PORT, so the WRAPPER claims it and the wrapped app is moved
  // to a private one.
  const publicPort = configUtils.port(options.port, "DATABRICKS_APP_PORT", 8000);
  const appPort = configUtils.port(options.appPort, "APP_PORT", 0, { prefix: "TUNNEL" });
  const gateConfig: z.output<typeof AuthGateConfigSchema> = {
    allow: options.allow,
    subject: options.subject,
    brandName: options.brandName,
    passkeys: options.passkeys,
    passkeyNamePrefix: options.passkeyNamePrefix,
    message: options.message,
    // Coerced, not resolved: the plugin owns the env name and the default for
    // these, so the flag is passed through as the `config` value it expects and
    // only needs a string -> number nudge on the way.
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
    publicDomain: options.publicDomain,
    publicDomains: options.frpPublicDomain ? [options.frpPublicDomain] : undefined,
  };
  const baseGate = resolveAuthGateConfig(gateConfig);
  const portr = resolvePortrConfig({
    publicDomain: baseGate.publicDomain,
    subdomain: options.subdomain,
    port: publicPort,
    token: options.portrToken,
    ...(options.portrServer && !baseGate.publicDomain
      ? { publicDomain: `${options.subdomain}.${options.portrServer}` }
      : {}),
  });
  if (options.subdomain && portr) {
    gateConfig.publicDomain = `${portr.subdomain}.${portr.server}`;
  }
  const gate = options.subdomain && portr ? resolveAuthGateConfig(gateConfig) : baseGate;
  const transport = resolveTunnelTransport(options.transport);
  return {
    publicPort,
    ...(appPort > 0 ? { appPort } : {}),
    bindHosts: options.bindHosts ?? [],
    transport,
    gateConfig,
    gate,
    portr,
    frp: resolveFrpConfig({
      publicDomain: options.frpPublicDomain,
      server: options.frpServer,
      serverPort: options.frpServerPort,
      protocol: options.frpProtocol,
      token: options.frpToken,
      proxyName: options.frpProxyName,
      port: publicPort,
    }),
  };
}
