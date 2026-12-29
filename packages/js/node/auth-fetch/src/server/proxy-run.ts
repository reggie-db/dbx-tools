/**
 * Foreground auth proxy: layer a JSON config file under caller-supplied values,
 * then serve until the process is asked to stop.
 *
 * @module
 */

import { readFile } from "node:fs/promises";
import { waitForParentTerminationSignal } from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";

import { decideTarget } from "../decide.ts";
import {
  type AuthProxyCliOptions,
  type DatabricksFetchOptions,
  DatabricksFetchOptionsSchema,
  type ResolvedDatabricksFetchOptions,
} from "../options.ts";
import { createDatabricksFetchRuntime } from "../runtime.ts";
import { resolveBearerToken } from "../token.ts";
import { type VerificationResult, verifyUpstreams } from "../verify.ts";
import { startAuthProxyServer } from "./proxy-server.ts";

/** Options a foreground auth proxy starts from. */
export type AuthProxyRunOptions = DatabricksFetchOptions &
  Pick<AuthProxyCliOptions, "bearerTokenFile">;

/** Replaceable boundaries for option resolution. */
export interface AuthProxyOptionsDependencies {
  /** Read the config file named by `options.config`. */
  readonly readConfig?: (path: string) => Promise<string>;
}

/**
 * Merge the `options.config` file with the values the caller supplied, then
 * validate. `explicit` overrides the file, so it must hold no defaults. Without
 * a file, `options` (including its defaults) is used as is.
 */
export async function resolveAuthProxyOptions(
  options: AuthProxyCliOptions,
  explicit: Partial<AuthProxyCliOptions>,
  dependencies: AuthProxyOptionsDependencies = {},
): Promise<AuthProxyRunOptions> {
  const base = options.config
    ? await readConfigFile(options.config, dependencies)
    : (options as Record<string, unknown>);
  const merged: Record<string, unknown> = Object.fromEntries(
    Object.entries({ ...base, ...explicit }).filter(([key]) =>
      Object.hasOwn(DatabricksFetchOptionsSchema.shape, key),
    ),
  );
  const bearerToken = await resolveBearerToken(options);
  if (bearerToken) merged.bearerToken = bearerToken;
  const validated = DatabricksFetchOptionsSchema.safeParse(merged);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    throw new Error(
      `Invalid auth-proxy options at ${issue?.path.join(".") || "(root)"}: ${issue?.message}`,
    );
  }
  return {
    ...(merged as DatabricksFetchOptions),
    ...(options.bearerTokenFile ? { bearerTokenFile: options.bearerTokenFile } : {}),
  };
}

async function readConfigFile(
  path: string,
  dependencies: AuthProxyOptionsDependencies,
): Promise<Record<string, unknown>> {
  const read = dependencies.readConfig ?? ((file: string) => readFile(file, "utf8"));
  const text = await read(path);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`Auth-proxy config ${path} is not valid JSON: ${(error as Error).message}`);
  }
  if (!isRecord(value)) {
    throw new Error(`Auth-proxy config ${path} must be a JSON object`);
  }
  return value;
}

/** Start the proxy, print its routes, and stay up until SIGINT or SIGTERM. */
export async function runAuthProxy(options: AuthProxyRunOptions): Promise<void> {
  const { bearerTokenFile: _file, ...runtimeOptions } = options;
  const runtime = createDatabricksFetchRuntime(runtimeOptions);
  const verified = runtime.options.verify ? await verifyUpstreams(runtime) : [];
  const server = await startAuthProxyServer(runtime);
  const lines = [`auth-proxy listening on ${server.url}`];
  for (const upstream of staticUpstreams(runtime.options)) {
    const decision = decideTarget(new URL(upstream), runtime.decide);
    const result = verified.find((entry) => entry.upstream === new URL(upstream).origin);
    lines.push(`  ${upstream} -> ${describeRoute(decision, result)}`);
  }
  if (runtime.options.pathHost) {
    lines.push(`  ${server.url}/<databricks-host>/<path> -> https://<databricks-host>/<path>`);
  }
  if (runtime.options.subdomain) {
    lines.push(`  http://<databricks-host>.localhost:${new URL(server.url).port}/<path>`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
  await waitForParentTerminationSignal();
  await server.close();
}

function staticUpstreams(options: ResolvedDatabricksFetchOptions): string[] {
  const upstreams = options.upstream ? [options.upstream] : [];
  for (const route of options.routes) if (route.upstream) upstreams.push(route.upstream);
  return [...new Set(upstreams)];
}

function describeRoute(
  decision: ReturnType<typeof decideTarget>,
  result: VerificationResult | undefined,
): string {
  if (decision.action === "reject") return `unresolved: ${decision.reason}`;
  if (!decision.credentialed) return "no credentials";
  const parts = [`profile ${decision.profile}`];
  if (result?.identity) parts.push(`as ${result.identity}`);
  if (result?.appLink) parts.push(`app permissions ${result.appLink}`);
  return parts.join(", ");
}
