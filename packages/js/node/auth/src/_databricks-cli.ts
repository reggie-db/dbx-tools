import { spawn } from "@dbx-tools/core";
import { toError, trimToUndefined } from "@dbx-tools/shared-core";

import { AuthError } from "./_errors.ts";
import { authLogger, failureMetadata, tokenMetadata } from "./_logging.ts";
import type { Token, TokenProvider } from "./_types.ts";

const resolutionCache = new Map<string, Promise<string | undefined>>();
const logger = authLogger("cli");
/**
 * Upper bound for one non-interactive `databricks auth token` call. Token
 * renewal runs while holding the credential lock, so an unbounded CLI call
 * would stall every request that shares the credential.
 */
const CLI_TOKEN_TIMEOUT_MS = 30_000;
/** Extra time past the CLI's own `--timeout` before an interactive login is killed. */
const CLI_LOGIN_GRACE_MS = 10_000;

/** Deferred Databricks CLI lookup used by U2M token acquisition. */
export type DatabricksCliResolver = () => Promise<string | undefined>;

/** Resolve an available Databricks CLI without installing executables. */
export function resolveDatabricksCli(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<string | undefined> {
  const candidate = trimToUndefined(environment.DATABRICKS_CLI_PATH) ?? "databricks";
  const cached = resolutionCache.get(candidate);
  if (cached) {
    logger.debug("reused Databricks CLI resolution", { candidate });
    return cached;
  }
  logger.debug("resolving Databricks CLI", { candidate });
  const resolved = compatibleDatabricksCli(candidate)
    .then((compatible) => (compatible ? candidate : undefined))
    .catch((error) => {
      resolutionCache.delete(candidate);
      throw error;
    });
  resolutionCache.set(candidate, resolved);
  return resolved;
}

/** Clear cached CLI resolution, primarily after installation or environment changes. */
export function resetDatabricksCliResolution(): void {
  resolutionCache.clear();
  logger.debug("cleared Databricks CLI resolution cache");
}

async function compatibleDatabricksCli(executable: string): Promise<boolean> {
  try {
    const result = await runProcess(executable, ["--version"], {}, 10_000);
    if (result.exitCode !== 0) {
      logger.debug("Databricks CLI version probe failed", {
        executable,
        exitCode: result.exitCode,
      });
      return false;
    }
    logger.debug("selected installed Databricks CLI", { executable });
    return true;
  } catch (cause) {
    logger.debug("Databricks CLI version probe unavailable", {
      executable,
      ...failureMetadata(toError(cause)),
    });
    return false;
  }
}

/** Run interactive Databricks CLI login for one profile. */
export async function databricksCliLogin(
  profile: string,
  timeoutMs: number,
  executable = process.env.DATABRICKS_CLI_PATH ?? "databricks",
  environment: Record<string, string> = {},
): Promise<void> {
  logger.debug("starting Databricks CLI login", { profile, executable, timeoutMs });
  const result = await runProcess(
    executable,
    ["auth", "login", "--profile", profile, "--timeout", `${Math.ceil(timeoutMs / 1000)}s`],
    environment,
    timeoutMs + CLI_LOGIN_GRACE_MS,
  );
  if (result.exitCode !== 0) {
    throw new AuthError("cli", result.stderr || `databricks auth login exited ${result.exitCode}`);
  }
  logger.debug("Databricks CLI login completed", { profile, executable });
}

/** Request one profile token from the Databricks CLI. */
export async function databricksCliToken(
  profile: string,
  forceRefresh = false,
  executable = process.env.DATABRICKS_CLI_PATH ?? "databricks",
  environment: Record<string, string> = {},
): Promise<Token> {
  logger.debug("requesting Databricks CLI token", { profile, executable, forceRefresh });
  const args = ["auth", "token", "--profile", profile, "--output", "json"];
  if (forceRefresh) args.push("--force-refresh");
  const result = await runProcess(executable, args, environment, CLI_TOKEN_TIMEOUT_MS);
  if (result.exitCode !== 0) {
    throw new AuthError("cli", result.stderr || `databricks auth token exited ${result.exitCode}`);
  }
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(result.stdout ?? "") as Record<string, unknown>;
  } catch (cause) {
    throw new AuthError("cli", "Databricks CLI token output was not JSON", { cause });
  }
  const accessToken = trimToUndefined(value.access_token ?? value.accessToken);
  if (!accessToken) throw new AuthError("cli", "Databricks CLI token output had no access token");
  const token = {
    accessToken,
    tokenType: trimToUndefined(value.token_type ?? value.tokenType) ?? "Bearer",
    ...(trimToUndefined(value.refresh_token ?? value.refreshToken)
      ? { refreshToken: trimToUndefined(value.refresh_token ?? value.refreshToken) }
      : {}),
    ...(trimToUndefined(value.expiry ?? value.expires_at)
      ? { expiry: trimToUndefined(value.expiry ?? value.expires_at) }
      : {}),
    scopes: Array.isArray(value.scopes)
      ? value.scopes.filter((scope): scope is string => typeof scope === "string")
      : [],
  };
  logger.debug("received Databricks CLI token", {
    profile,
    forceRefresh,
    token: tokenMetadata(token),
  });
  return token;
}

async function runProcess(
  command: string,
  args: string[],
  environment: Record<string, string>,
  timeoutMs?: number,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const controller = timeoutMs === undefined ? undefined : new AbortController();
  const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    return await spawn(command, args, {
      env: { ...process.env, ...environment },
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
      signal: controller?.signal,
    });
  } catch (error) {
    if (!controller?.signal.aborted) throw error;
    throw new AuthError(
      "cli",
      `${[command, ...args.slice(0, 2)].join(" ")} timed out after ${Math.ceil(timeoutMs! / 1000)}s`,
      { cause: error },
    );
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

/** Provider that lazily delegates U2M credentials to the Databricks CLI. */
export class DatabricksCliProvider implements TokenProvider {
  private resolution?: Promise<string>;

  constructor(
    private readonly profile: string,
    private readonly executableOrResolver: string | DatabricksCliResolver = () =>
      resolveDatabricksCli(),
    private readonly environment: Record<string, string> = {},
  ) {}

  async authenticate(_timeoutMs: number): Promise<Token> {
    return databricksCliToken(
      this.profile,
      false,
      await this.resolveExecutable(),
      this.environment,
    );
  }

  async login(timeoutMs: number): Promise<Token> {
    const executable = await this.resolveExecutable();
    await databricksCliLogin(this.profile, timeoutMs, executable, this.environment);
    return databricksCliToken(this.profile, false, executable, this.environment);
  }

  async refresh(_token: Token): Promise<Token> {
    return databricksCliToken(this.profile, true, await this.resolveExecutable(), this.environment);
  }

  canAuthenticateSilently(): boolean {
    return true;
  }

  private resolveExecutable(): Promise<string> {
    if (typeof this.executableOrResolver === "string") {
      logger.debug("using configured Databricks CLI executable", {
        profile: this.profile,
        executable: this.executableOrResolver,
      });
      return Promise.resolve(this.executableOrResolver);
    }
    if (this.resolution) {
      logger.debug("reused provider CLI resolution", { profile: this.profile });
      return this.resolution;
    }
    logger.debug("resolving provider CLI lazily", { profile: this.profile });
    this.resolution = this.executableOrResolver()
      .then((executable) => {
        if (!executable) {
          throw new AuthError("cli", "Databricks CLI is unavailable on this platform");
        }
        return executable;
      })
      .catch((error) => {
        this.resolution = undefined;
        throw error;
      });
    return this.resolution;
  }
}
