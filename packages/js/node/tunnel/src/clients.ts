/** Framework-neutral Portr and FRP client configuration and orchestration. */
import { log, toNumber } from "@dbx-tools/shared-core";
import { z } from "zod";
import { FrpOptionsSchema, resolveFrpConfig, startFrpTunnel } from "./frp.ts";
import {
  PortrOptionsSchema,
  type PortrConfig,
  installPortr,
  resolvePortrConfig,
  supervisePortr,
  writePortrConfig,
} from "./portr.ts";
import type { ProcessSupervisor } from "./supervisor.ts";

const logger = log.logger("tunnel:clients");

export const TunnelTransportSchema = z
  .enum(["portr", "frp", "both"])
  .describe("Public tunnel clients supported by the interceptor and CLI.");

export const TunnelInterceptorOptionsSchema = z
  .object({
    transport: TunnelTransportSchema.optional().describe("Public tunnel transport."),
    publicDomain: PortrOptionsSchema.shape.publicDomain.describe("Public tunnel host."),
    subdomain: PortrOptionsSchema.shape.subdomain,
    portrSshUrl: PortrOptionsSchema.shape.sshUrl,
    port: PortrOptionsSchema.shape.port.optional(),
    frpServer: FrpOptionsSchema.shape.server,
    frpPublicDomain: FrpOptionsSchema.shape.publicDomain,
    frpServerPort: FrpOptionsSchema.shape.serverPort,
    frpProtocol: FrpOptionsSchema.shape.protocol,
    frpToken: FrpOptionsSchema.shape.token,
    frpProxyName: FrpOptionsSchema.shape.proxyName,
    frpPath: FrpOptionsSchema.shape.path.describe("FRP path location."),
    frpStripPrefix: FrpOptionsSchema.shape.stripPrefix,
  })
  .strict()
  .describe("Tunnel interceptor options.");

export type TunnelTransport = z.infer<typeof TunnelTransportSchema>;

export type TunnelInterceptorOptions = z.input<typeof TunnelInterceptorOptionsSchema>;

const TUNNEL_RUNTIME = {
  async startPortr(config: PortrConfig): Promise<ProcessSupervisor> {
    const portrEnv = await installPortr();
    await writePortrConfig(config, portrEnv);
    return supervisePortr(config, portrEnv);
  },
  startFrp: startFrpTunnel,
};

/** Resolve and validate the tunnel transport selector. */
export function resolveTunnelTransport(transport?: string): TunnelTransport {
  const resolved = transport ?? process.env.TUNNEL_TRANSPORT ?? "portr";
  return TunnelTransportSchema.parse(resolved);
}

/** Resolve the public port portr should target: explicit, else the Apps contract. */
export function resolvePublicPort(port?: number): number {
  return port ?? toNumber(process.env.DATABRICKS_APP_PORT) ?? 8000;
}

/**
 * Start every configured tunnel client for `transport` against `port`. Returns one
 * pending start per configured client, empty when none is configured.
 */
export function startTunnelClients(
  options: TunnelInterceptorOptions,
  transport: TunnelTransport,
  port: number,
  runtime: typeof TUNNEL_RUNTIME = TUNNEL_RUNTIME,
): Array<Promise<ProcessSupervisor>> {
  const starts: Array<Promise<ProcessSupervisor>> = [];
  if (transport === "portr" || transport === "both") {
    const portrConfig = resolvePortrConfig({
      publicDomain: options.publicDomain,
      subdomain: options.subdomain,
      sshUrl: options.portrSshUrl,
      port,
    });
    if (portrConfig) {
      starts.push(runtime.startPortr(portrConfig));
    } else {
      logger.info("portr not configured (requires PORTR_TOKEN and TUNNEL_PUBLIC_DOMAIN)");
    }
  }
  if (transport === "frp" || transport === "both") {
    const frpConfig = resolveFrpConfig({
      publicDomain: options.frpPublicDomain,
      server: options.frpServer,
      serverPort: options.frpServerPort,
      protocol: options.frpProtocol,
      token: options.frpToken,
      proxyName: options.frpProxyName,
      path: options.frpPath,
      stripPrefix: options.frpStripPrefix,
      port,
    });
    if (frpConfig) {
      starts.push(runtime.startFrp(frpConfig));
    } else {
      logger.info("frp not configured (requires TUNNEL_PUBLIC_DOMAIN)");
    }
  }
  return starts;
}
