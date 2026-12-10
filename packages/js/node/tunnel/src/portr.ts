/**
 * portr install, config, and launch support for the tunnel runtime.
 *
 * The binary and private per-process configs use the `$HOME/.portr` tree. The
 * install is idempotent (the installer skips an existing executable). The
 * config is rendered from `TUNNEL_PUBLIC_DOMAIN`
 * (`<subdomain>.<server>`) + `PORTR_TOKEN` and points portr at the PUBLIC port
 * (the proxy listens there).
 *
 * @module
 */
import { createHash } from "node:crypto";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import { delimiter, join } from "node:path";
import { configUtils, ensure, parseVersion, spawn } from "@dbx-tools/core";
import type { ChildProcessResult, ChildProcessTerminationOptions } from "@dbx-tools/core";
import { log, optionalTrimmedText, tcpPortOrZeroSchema } from "@dbx-tools/shared-core";
import { z } from "zod";
import { TUNNEL_CONFIG } from "./config.ts";
import { superviseProcessForever, type ProcessSupervisor } from "./supervisor.ts";

const logger = log.logger("tunnel:portr");
const PORTR_VERSION = "1.0.15-sse.2";
const PORTR_RELEASE_URL = `https://github.com/reggie-db/portr/releases/download/v${PORTR_VERSION}`;
const PORTR_MIN_VERSION = "v1.0.15";

const EMOJI = /\p{Extended_Pictographic}\uFE0F?/gu;

/** Remove pictographs from third-party process output before forwarding it. */
export function normalizePortrOutput(value: string): string {
  return value.replace(EMOJI, "").replace(/^[ \t]+/gm, "");
}

/** Options for installing the portr executable. */
export interface PortrInstallOptions {
  /** Home directory containing `.portr`; defaults to the OS home directory. */
  homeDir?: string;
}

// PORTR_* is upstream portr's own namespace, so it keeps its name.
export const PortrOptionsSchema = z
  .object({
    publicDomain: optionalTrimmedText("Public tunnel domain.").meta({
      env: "TUNNEL_PUBLIC_DOMAIN",
    }),
    subdomain: optionalTrimmedText("Portr subdomain.").meta({ env: [] }),
    server: optionalTrimmedText("Portr control host used when no public domain is set.").meta({
      env: "PORTR_SERVER",
    }),
    sshUrl: optionalTrimmedText("Portr SSH control endpoint.").meta({ env: "PORTR_SSH_URL" }),
    token: optionalTrimmedText("Portr authentication token.").meta({ env: "PORTR_TOKEN" }),
    port: tcpPortOrZeroSchema.describe("Public listener port."),
  })
  .strict()
  .describe("Portr tunnel resolution options.");

export type PortrOptions = z.input<typeof PortrOptionsSchema>;

/** Resolved control endpoint and credentials derived from Portr options. */
export const PortrConfigSchema = PortrOptionsSchema.omit({ publicDomain: true, server: true })
  .required()
  .extend({
    server: PortrOptionsSchema.shape.publicDomain.unwrap().describe("Portr control host."),
  })
  .describe("Resolved Portr tunnel configuration.");

/** Resolved portr wiring, or `undefined` when no tunnel is configured. */
export type PortrConfig = z.output<typeof PortrConfigSchema>;

/**
 * Resolve portr config from `TUNNEL_PUBLIC_DOMAIN` + `PORTR_TOKEN`, or an
 * explicit `subdomain`. The domain is `<subdomain>.<server>` (e.g.
 * `demo.apps.dbx.tools`). Returns `undefined` (no tunnel) when the token or a
 * usable domain is absent.
 */
export function resolvePortrConfig(opts: PortrOptions): PortrConfig | undefined {
  const options = configUtils.resolveOpts(
    PortrOptionsSchema,
    PortrOptionsSchema.parse(opts),
    TUNNEL_CONFIG,
  );
  const { token, publicDomain: domain } = options;
  if (!token) return undefined;
  let subdomain = options.subdomain;
  let server = options.server;
  if (domain) {
    subdomain ??= domain.split(".")[0];
    server = domain.slice(domain.indexOf(".") + 1);
  }
  if (!subdomain || !server || server === domain) return undefined;
  const sshUrl = options.sshUrl ?? `${server}:4444`;
  return { subdomain, server, sshUrl, token, port: options.port };
}

/** GitHub release asset name for the current or supplied OS/architecture. */
export function portrAssetName(
  version: string,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string {
  const osName = platform === "darwin" ? "Darwin" : platform === "linux" ? "Linux" : undefined;
  const archName = arch === "arm64" ? "arm64" : arch === "x64" ? "x86_64" : undefined;
  if (!osName || !archName) {
    throw new Error(`portr has no supported release asset for ${platform}/${arch}`);
  }
  return `portr_${version}_${osName}_${archName}.zip`;
}

function portrDownloadUrl(): string {
  const assetName = portrAssetName(PORTR_VERSION);
  logger.info("installing portr", { version: PORTR_VERSION, asset: assetName });
  return `${PORTR_RELEASE_URL}/${assetName}`;
}

/** Install portr when absent and return the environment used by its process. */
export async function installPortr(options: PortrInstallOptions = {}): Promise<NodeJS.ProcessEnv> {
  const homeDir = options.homeDir ?? os.homedir();
  const context = await ensure("portr", portrDownloadUrl, {
    autoUnpackage: true,
    homeDir,
    minVersion: PORTR_MIN_VERSION,
    selector: ({ source }) => join(source, "portr"),
    versionParser: (output) => {
      const version = parseVersion(output);
      return version === PORTR_VERSION ? version : undefined;
    },
  });
  return {
    ...process.env,
    HOME: homeDir,
    PORTR_AUTO_ADD_PATH: "no",
    PATH: [context.binDir, process.env.PATH ?? ""].join(delimiter),
  };
}

function portrConfigs(config: PortrConfig | readonly PortrConfig[]): readonly PortrConfig[] {
  const configs = (Array.isArray(config) ? config : [config]).map((entry) =>
    PortrConfigSchema.parse(entry),
  );
  if (!configs.length) throw new Error("Portr needs at least one route");
  const [first] = configs;
  if (
    !first ||
    configs.some(
      (entry) =>
        entry.server !== first.server ||
        entry.sshUrl !== first.sshUrl ||
        entry.token !== first.token,
    )
  ) {
    throw new Error("Portr routes in one client must share a server, SSH endpoint, and token");
  }
  if (new Set(configs.map((entry) => entry.subdomain)).size !== configs.length) {
    throw new Error("Portr routes must have unique subdomains");
  }
  return configs;
}

function portrConfigPath(
  config: PortrConfig | readonly PortrConfig[],
  childEnv: NodeJS.ProcessEnv,
): string {
  const key = createHash("sha256")
    .update(
      JSON.stringify([
        process.pid,
        portrConfigs(config).map(({ server, subdomain, port }) => [server, subdomain, port]),
      ]),
    )
    .digest("hex");
  return join(childEnv.HOME ?? os.homedir(), ".portr", "tunnels", `${key}.yaml`);
}

/** Render a private config for this process and tunnel; return its path. */
export async function writePortrConfig(
  config: PortrConfig | readonly PortrConfig[],
  childEnv: NodeJS.ProcessEnv,
): Promise<string> {
  const configs = portrConfigs(config);
  const [first] = configs;
  if (!first) throw new Error("Portr needs at least one route");
  const directory = join(childEnv.HOME ?? os.homedir(), ".portr", "tunnels");
  const path = portrConfigPath(config, childEnv);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const contents = [
    `server_url: ${JSON.stringify(first.server)}`,
    `ssh_url: ${JSON.stringify(first.sshUrl)}`,
    `secret_key: ${JSON.stringify(first.token)}`,
    "disable_dashboard: true",
    "disable_tui: true",
    "tunnels:",
    ...configs.flatMap((entry) => [
      `  - name: ${JSON.stringify(entry.subdomain)}`,
      `    subdomain: ${JSON.stringify(entry.subdomain)}`,
      `    port: ${entry.port}`,
    ]),
    "",
  ].join("\n");
  await writeFile(path, contents, { mode: 0o600 });
  await chmod(path, 0o600);
  return path;
}

/** Launch `portr start` as a child process (caller supervises + kills it). */
export function startPortr(
  config: PortrConfig | readonly PortrConfig[],
  childEnv: NodeJS.ProcessEnv,
  options: ChildProcessTerminationOptions = {},
): ChildProcessResult {
  for (const route of portrConfigs(config)) {
    logger.info(`portr tunneling https://${route.subdomain}.${route.server} -> :${route.port}`);
  }
  return spawn("portr", ["--config", portrConfigPath(config, childEnv), "start"], {
    ...options,
    env: childEnv,
    // The TUI is disabled; inheriting stdin would compete with an interactive
    // supervisor such as `dev:watch` for keystrokes.
    stdin: "ignore",
    stdout: {
      onLine: (line) => process.stdout.write(`${normalizePortrOutput(line)}\n`),
      capture: false,
    },
    stderr: {
      onLine: (line) => process.stderr.write(`${normalizePortrOutput(line)}\n`),
      capture: false,
    },
  });
}

/**
 * Portr error reason the local client returns when its target port refuses
 * connections. The edge reached this client, so the registration is intact.
 */
export const PORTR_LOCAL_SERVER_OFFLINE_REASON = "local-server-not-online";

/**
 * Probe the public portr URL. A registered tunnel is healthy even when the app
 * returns an auth challenge (401/302) or is not listening while it restarts
 * (`local-server-not-online`) - those prove the edge still routes to this
 * client. Any other `x-portr-error`, such as `unregistered-subdomain` or
 * `connection-lost`, means the client must be restarted.
 */
export async function probePortrPublicUrl(publicUrl: string): Promise<boolean> {
  const response = await fetch(publicUrl, {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(5_000),
  });
  if (response.headers.get("x-portr-error") !== "true") return true;
  return response.headers.get("x-portr-error-reason") === PORTR_LOCAL_SERVER_OFFLINE_REASON;
}

/** Supervise the Portr client for a resolved tunnel configuration. */
export function supervisePortr(
  config: PortrConfig | readonly PortrConfig[],
  childEnv: NodeJS.ProcessEnv,
): ProcessSupervisor {
  const publicUrls = portrConfigs(config).map(
    (entry) => `https://${entry.subdomain}.${entry.server}`,
  );
  return superviseProcessForever({
    name: "portr",
    logger,
    start: () => startPortr(config, childEnv),
    // Kill + restart when the edge drops the registration while the local
    // process is still alive. Without this, lensiq.apps.dbx.tools (and any
    // other in-process tunnel) stays unregistered until a full app bounce.
    isHealthy: async () => (await Promise.all(publicUrls.map(probePortrPublicUrl))).every(Boolean),
  });
}
