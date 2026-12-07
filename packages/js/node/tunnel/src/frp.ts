/**
 * Install and run an frp client (`frpc`) for a public HTTP tunnel.
 *
 * By default, one TLS-terminating host is both the WSS control endpoint and the
 * HTTP custom domain. Callers may point `server` somewhere else when frps is exposed on a
 * separate control host.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { delimiter, join } from "node:path";

import { exec, ensure, parseVersion, string, port, boolean } from "@dbx-tools/core";
import type { ChildProcessResult, ChildProcessTerminationOptions } from "@dbx-tools/core";
import { log, tcpPortOrZeroSchema } from "@dbx-tools/shared-core";
import { z } from "zod";
import { TUNNEL_CONFIG } from "./config.ts";
import { startPathProxy } from "./path-proxy.ts";
import { superviseProcessForever, type ProcessSupervisor } from "./supervisor.ts";

const logger = log.logger("tunnel:frp");
const FRP_VERSION = "0.68.1";
const FRP_RELEASE_URL = `https://github.com/fatedier/frp/releases/download/v${FRP_VERSION}`;

/** Options for installing the frpc executable. */
export interface FrpInstallOptions {
  /** Home directory containing `.frpc`; defaults to the OS home directory. */
  homeDir?: string;
}

export const FrpOptionsSchema = z
  .object({
    publicDomain: z.string().trim().min(1).optional().describe("FRP public HTTP host."),
    server: z.string().trim().min(1).optional().describe("FRP control host."),
    serverPort: tcpPortOrZeroSchema.optional().describe("FRP control port."),
    protocol: z.string().trim().min(1).optional().describe("FRP transport protocol."),
    token: z.string().trim().min(1).optional().describe("FRP authentication token."),
    proxyName: z.string().trim().min(1).optional().describe("FRP proxy registration name."),
    path: z.string().trim().min(1).optional().describe("FRP public path."),
    stripPrefix: z.boolean().optional().describe("Strip the FRP path before forwarding."),
    port: tcpPortOrZeroSchema.describe("Public listener port."),
    targetPort: tcpPortOrZeroSchema.optional().describe("Private target port."),
  })
  .strict()
  .describe("FRP tunnel resolution options.");

export type FrpOptions = z.input<typeof FrpOptionsSchema>;

/** Resolved frpc wiring with every routing field populated; authentication remains optional. */
export const FrpConfigSchema = FrpOptionsSchema.required()
  .extend({ token: FrpOptionsSchema.shape.token })
  .describe("Resolved FRP tunnel configuration.");

/** Resolved frpc wiring, or `undefined` when no FRP tunnel is configured. */
export type FrpConfig = z.output<typeof FrpConfigSchema>;

function bareHost(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = value
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    ?.trim();
  return normalized || undefined;
}

function normalizePath(value: string | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "/") return "/";
  return `/${trimmed.replace(/^\/+|\/+$/g, "")}`;
}

/** Resolve frpc config from the public domain and FRP-specific environment. */
export function resolveFrpConfig(opts: FrpOptions): FrpConfig | undefined {
  const options = FrpOptionsSchema.parse(opts);
  const publicDomain = bareHost(
    string(
      options.publicDomain,
      ["TUNNEL_FRP_PUBLIC_DOMAIN", "TUNNEL_PUBLIC_DOMAIN"],
      TUNNEL_CONFIG,
    ),
  );
  if (!publicDomain) return undefined;
  const server = bareHost(string(options.server, "FRP_SERVER")) ?? publicDomain;
  const serverPort = port(options.serverPort, "FRP_SERVER_PORT", 443);
  const protocol = string(options.protocol, "FRP_PROTOCOL") ?? "wss";
  const token = string(options.token, ["FRP_TOKEN", "TUNNEL_TOKEN"]);
  const proxyName =
    string(options.proxyName, "FRP_PROXY_NAME") ?? publicDomain.split(".")[0] ?? "app";
  const appName = string(undefined, "DATABRICKS_APP_NAME") ?? proxyName;
  const path = normalizePath(string(options.path, "FRP_PATH") ?? appName);
  const stripPrefix = boolean(options.stripPrefix, "FRP_STRIP_PREFIX") ?? path !== "/";
  return {
    publicDomain,
    server,
    serverPort,
    protocol,
    ...(token ? { token } : {}),
    proxyName,
    path,
    stripPrefix,
    port: options.port,
    targetPort: options.targetPort ?? options.port,
  };
}

/** GitHub release asset name for the current or supplied OS/architecture. */
export function frpAssetName(
  version: string,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string {
  const osName = platform === "darwin" ? "darwin" : platform === "linux" ? "linux" : undefined;
  const archName = arch === "arm64" ? "arm64" : arch === "x64" ? "amd64" : undefined;
  if (!osName || !archName) {
    throw new Error(`frp has no supported release asset for ${platform}/${arch}`);
  }
  return `frp_${version}_${osName}_${archName}.tar.gz`;
}

function frpDownloadUrl(): string {
  const assetName = frpAssetName(FRP_VERSION);
  logger.info("installing frpc", { version: FRP_VERSION, asset: assetName });
  return `${FRP_RELEASE_URL}/${assetName}`;
}

async function selectFrpc(source: string): Promise<string> {
  const path = join(source, frpArchiveDirectory(), "frpc");
  if (process.platform === "darwin") {
    await exec.spawn("codesign", ["--force", "--sign", "-", path], {
      check: true,
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    });
  }
  return path;
}

/** Install frpc when absent and return the environment used by its process. */
export async function installFrp(options: FrpInstallOptions = {}): Promise<NodeJS.ProcessEnv> {
  const homeDir = options.homeDir ?? os.homedir();
  const context = await ensure("frpc", frpDownloadUrl, {
    autoUnpackage: true,
    homeDir,
    minVersion: FRP_VERSION,
    selector: ({ source }) => selectFrpc(source),
    versionParser: ({ stdout, stderr }) => {
      const version = parseVersion({ stdout, stderr });
      return version === FRP_VERSION ? version : undefined;
    },
  });
  return {
    ...process.env,
    HOME: homeDir,
    PATH: [context.binDir, process.env.PATH ?? ""].join(delimiter),
  };
}

function frpArchiveDirectory(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string {
  return frpAssetName(FRP_VERSION, platform, arch).replace(/\.tar\.gz$/, "");
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

/** Render a private per-client FRP configuration; the owning client removes it on shutdown. */
export async function writeFrpConfig(
  resolved: FrpConfig,
  childEnv: NodeJS.ProcessEnv,
): Promise<string> {
  const directory = join(childEnv.HOME ?? os.homedir(), ".frpc", "tunnels");
  const path = join(directory, `${process.pid}-${randomUUID()}.toml`);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  const lines = [
    `serverAddr = ${tomlString(resolved.server)}`,
    `serverPort = ${resolved.serverPort}`,
    `transport.protocol = ${tomlString(resolved.protocol)}`,
    "loginFailExit = false",
  ];
  if (resolved.token) lines.push(`auth.token = ${tomlString(resolved.token)}`);
  lines.push(
    "",
    "[[proxies]]",
    `name = ${tomlString(resolved.proxyName)}`,
    'type = "http"',
    `localPort = ${resolved.targetPort}`,
    `customDomains = [${tomlString(resolved.publicDomain)}]`,
    ...(resolved.path === "/" ? [] : [`locations = [${tomlString(resolved.path)}]`]),
    "",
  );
  try {
    await writeFile(path, lines.join("\n"), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
      await rm(path, { force: true });
    }
    throw error;
  }
  return path;
}

/** Launch frpc as a child process (caller supervises and terminates it). */
export function startFrp(
  resolved: FrpConfig,
  childEnv: NodeJS.ProcessEnv,
  configPath: string,
  options: ChildProcessTerminationOptions = {},
): ChildProcessResult {
  logger.info(
    `frpc tunneling https://${resolved.publicDomain}${resolved.path === "/" ? "" : resolved.path} -> :${resolved.port}`,
  );
  return exec.spawn("frpc", ["-c", configPath], {
    ...options,
    env: childEnv,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
}

/** Supervise the FRP client for a resolved tunnel configuration. */
export function superviseFrp(
  resolved: FrpConfig,
  childEnv: NodeJS.ProcessEnv,
  configPath: string,
): ProcessSupervisor {
  return superviseProcessForever({
    name: "frpc",
    logger,
    start: () => startFrp(resolved, childEnv, configPath),
  });
}

const FRP_RUNTIME = { installFrp, startPathProxy, superviseFrp, writeFrpConfig };

/** Start one FRP client with its optional path proxy and private configuration lifecycle. */
export async function startFrpTunnel(
  config: FrpConfig,
  runtime: typeof FRP_RUNTIME = FRP_RUNTIME,
): Promise<ProcessSupervisor> {
  let pathProxy: Awaited<ReturnType<typeof startPathProxy>> | undefined;
  let configPath: string | undefined;
  let supervisor: ProcessSupervisor | undefined;
  let stopping: Promise<void> | undefined;
  const stop = (): Promise<void> => {
    stopping ??= (async () => {
      try {
        await supervisor?.stop();
      } finally {
        try {
          await pathProxy?.close();
        } finally {
          if (configPath) await rm(configPath, { force: true });
        }
      }
    })();
    return stopping;
  };
  try {
    if (config.stripPrefix && config.path !== "/") {
      pathProxy = await runtime.startPathProxy(config.targetPort, config.path);
    }
    const resolved = pathProxy ? { ...config, targetPort: pathProxy.port } : config;
    const environment = await runtime.installFrp();
    configPath = await runtime.writeFrpConfig(resolved, environment);
    supervisor = runtime.superviseFrp(resolved, environment, configPath);
    return { stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
