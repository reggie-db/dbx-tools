/**
 * Node Graphiti runtime and process supervision.
 *
 * @module
 */

import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { spawn } from "@dbx-tools/core";
import type { ChildProcessResult } from "@dbx-tools/core";
import { poll, isDatabricksAppEnv, memoize, formatListenAddress } from "@dbx-tools/shared-core";
import {
  GraphitiOptionsSchema,
  type GraphitiOptions,
  type ResolvedGraphitiOptions,
  graphitiOptionsEnvironment,
  resolveGraphitiOptions,
} from "@dbx-tools/shared-graphiti";
import { coerce, rcompare, type SemVer } from "semver";

/** Context passed to one Graphiti sidecar readiness probe. */
export interface GraphitiHealthCheckContext {
  readonly process: ChildProcessResult;
  readonly signal: AbortSignal;
  readonly attempt: number;
}

/** HTTP probe used to decide that the Graphiti sidecar has started listening. */
export type GraphitiHealthCheck = (
  context: GraphitiHealthCheckContext,
) => boolean | PromiseLike<boolean>;

/** Async creation result that preserves the awaitable child handle. */
export interface GraphitiChildProcess {
  child: ChildProcessResult;
}

/** Shared Graphiti options plus the Node-only sidecar readiness probe. */
export type GraphitiRuntimeOptions = GraphitiOptions & {
  /** Readiness probe for {@link createGraphitiChildProcess}. Defaults to `/healthcheck`. */
  healthCheck?: GraphitiHealthCheck;
  /** Cancels sidecar startup without changing the serialized Graphiti configuration. */
  signal?: AbortSignal;
};

const HEALTH_CHECK_INTERVAL_MS = 200;

function graphitiDistribution(dev: boolean): string {
  return dev ? "dbx-tools-graphiti[dev]" : "dbx-tools-graphiti";
}

/** Resolve the service home, embedded database extra and child environment. */
export function graphitiServiceRuntime(options: GraphitiOptions = {}) {
  const root = join(homedir(), ".dbx-tools");
  const resolved = GraphitiOptionsSchema.parse({
    ...options,
    graphitiHome: options.graphitiHome ?? join(root, "graphiti"),
  });
  return {
    profile: resolved.profile,
    dataDirectory: join(root, "services", "graphiti"),
    pythonPackage: { name: graphitiDistribution(!resolved.databaseUrl) },
    command: { environment: graphitiOptionsEnvironment(resolved) },
  };
}

const PYTHON_CANDIDATES = ["python", "python3"] as const;
const GRAPHITI_IMPORT_PROBE = "import dbx_tools.graphiti";

interface PythonCandidate {
  command: string;
  version: SemVer;
}

const graphitiPython = memoize(async (): Promise<string | undefined> => {
  const available = (
    await Promise.all(PYTHON_CANDIDATES.map((command) => _probePython(command)))
  ).filter((candidate): candidate is PythonCandidate => candidate !== undefined);
  available.sort((left, right) => rcompare(left.version, right.version));
  return available[0]?.command;
});

function graphitiRuntimeOptions(options: GraphitiRuntimeOptions): GraphitiOptions {
  const { healthCheck: _healthCheck, signal: _signal, ...graphiti } = options;
  return graphiti;
}

/** Milliseconds left in a startup budget after `startedAt`. */
export function remainingTimeoutMs(startedAt: number, timeoutMs: number, now = Date.now()): number {
  return Math.max(0, timeoutMs - (now - startedAt));
}

function _runtimeEnvironment(options: ResolvedGraphitiOptions): NodeJS.ProcessEnv {
  if (options.listen.scheme !== "tcp") throw new Error("Graphiti requires a TCP listener");
  const nodeBin = process.env.DBX_TOOLS_NODE_BIN?.trim();
  const path = nodeBin
    ? [dirname(nodeBin), process.env.PATH].filter(Boolean).join(delimiter)
    : process.env.PATH;
  return {
    ...process.env,
    ...(path ? { PATH: path } : {}),
    ...graphitiOptionsEnvironment(options),
  };
}

/** Return whether the Graphiti `/healthcheck` endpoint responds successfully. */
export async function graphitiHealthCheck(
  options: Pick<ResolvedGraphitiOptions, "listen" | "bearer">,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    return (
      await fetch(graphitiHttpUrl(options, "/healthcheck"), {
        signal,
        headers: graphitiRequestHeaders(options),
      })
    ).ok;
  } catch (error) {
    if (signal.aborted) throw error;
    return false;
  }
}

/** Poll `/healthcheck` until it succeeds or `timeoutMs` elapses. */
export async function waitForGraphitiHealth(
  options: Pick<ResolvedGraphitiOptions, "listen" | "bearer">,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<void> {
  const budget = Math.max(1, timeoutMs);
  for await (const healthy of poll(
    ({ signal: pollSignal }) => graphitiHealthCheck(options, pollSignal),
    {
      intervalMs: HEALTH_CHECK_INTERVAL_MS,
      timeoutMs: budget,
      signal,
      predicate: (ready) => !ready,
    },
  )) {
    if (healthy) return;
  }
  throw new Error("Graphiti sidecar healthcheck did not succeed");
}

/** Build authorization headers for one optionally secured Graphiti runtime. */
export function graphitiRequestHeaders(
  options: Pick<ResolvedGraphitiOptions, "bearer">,
): Readonly<Record<string, string>> {
  return options.bearer ? { authorization: `Bearer ${options.bearer}` } : {};
}

/** Executable and arguments used to launch Graphiti. */
export interface GraphitiPythonCommand {
  command: string;
  args: string[];
}

/** Resolve configured or app-installed Python, otherwise a uv-provisioned runtime. */
export async function resolveGraphitiPythonCommand(
  options: { dev?: boolean } = {},
  ...args: string[]
): Promise<GraphitiPythonCommand> {
  const python = process.env.PYTHON?.trim();
  if (python) return { command: python, args };
  if (isDatabricksAppEnv()) {
    const installed = await graphitiPython();
    if (installed) return { command: installed, args };
  }
  const packageArgs = [
    "--with",
    `${graphitiDistribution(!!options.dev)}==${(await import("../../index.ts")).PACKAGE_VERSION}`,
  ];
  return {
    command: "uv",
    args: ["run", "--no-project", ...packageArgs, "--python", "python3", "python", ...args],
  };
}

async function _probePython(command: string): Promise<PythonCandidate | undefined> {
  const versionResult = await spawn(command, ["-V"], {
    check: false,
    stdin: "ignore",
    stdout: "capture",
    stderr: "capture",
    trim: true,
  });
  if (versionResult.exitCode !== 0) return undefined;
  const version = coerce(`${versionResult.stdout}\n${versionResult.stderr}`);
  if (!version) return undefined;

  const importResult = await spawn(command, ["-c", GRAPHITI_IMPORT_PROBE], {
    check: false,
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  return importResult.exitCode === 0 ? { command, version } : undefined;
}

/** Build one HTTP URL for a resolved Graphiti listener. */
export function graphitiHttpUrl(
  options: Pick<ResolvedGraphitiOptions, "listen">,
  path: string,
): string {
  return `${formatListenAddress(options.listen).replace(
    /^tcp:/,
    "http:",
  )}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Build one readiness-gated Graphiti sidecar from the shared typed options. */
export async function createGraphitiChildProcess(
  options: GraphitiRuntimeOptions = {},
): Promise<GraphitiChildProcess> {
  const healthCheck = options.healthCheck;
  const resolved = resolveGraphitiOptions(graphitiRuntimeOptions(options));
  const python = await resolveGraphitiPythonCommand(
    { dev: !resolved.databaseUrl },
    "-m",
    "dbx_tools.graphiti",
  );
  const child = spawn(python.command, python.args, {
    detached: false,
    env: _runtimeEnvironment(resolved),
    forwardTerminationSignals: false,
  });
  const controller = new AbortController();
  const startupSignal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  const probe = healthCheck ?? (({ signal }) => graphitiHealthCheck(resolved, signal));
  try {
    await Promise.race([
      waitForGraphitiChild(child, probe, resolved.startupTimeoutMs, startupSignal),
      child.then((result) => {
        throw new Error(
          `Graphiti child ${child.pid ?? "<unknown>"} exited before becoming ready ` +
            `(exit ${result.exitCode})`,
        );
      }),
    ]);
    return { child };
  } catch (error) {
    await child.shutdown();
    throw error;
  } finally {
    controller.abort();
  }
}

async function waitForGraphitiChild(
  child: ChildProcessResult,
  healthCheck: GraphitiHealthCheck,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<void> {
  for await (const healthy of poll(
    ({ attempt, signal: pollSignal }) =>
      healthCheck({ process: child, signal: pollSignal, attempt }),
    {
      intervalMs: HEALTH_CHECK_INTERVAL_MS,
      timeoutMs,
      signal,
      predicate: (ready) => !ready,
    },
  )) {
    if (healthy) return;
  }
}

/** Run the supervised stack until the child exits. */
export async function runGraphiti(options: GraphitiRuntimeOptions = {}): Promise<void> {
  const { child } = await createGraphitiChildProcess(options);
  const outcome = await child;
  if (outcome.exitCode !== 0) {
    throw new Error(`Graphiti child exited with status ${outcome.exitCode}`);
  }
}
