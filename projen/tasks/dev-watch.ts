#!/usr/bin/env -S bun
/** Restart a development command after relevant workspace changes settle. */
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  rmSync,
  statSync,
  watch as watchDirectory,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { serializeArgs } from "@dbx-tools/cli-args";
import {
  onParentExit,
  PARENT_TERMINATION_SIGNALS,
  relativePathWithin,
  shutdownChildProcesses,
  spawn,
  type ChildProcessResult,
  type DevService,
  type DevServiceHandle,
} from "@dbx-tools/core";
import { watchFiles } from "@dbx-tools/path";
import { log, sleep, toError } from "@dbx-tools/shared-core";
import { CommanderError } from "commander";
import { z } from "zod";
import { parsedTaskOptions, runTaskMain, taskCommand, taskPositionals } from "./cli.ts";
import {
  DEV_LOOP_APPLY_FILE,
  DEV_LOOP_HMR_PORT_ENV,
  DEV_LOOP_STATE_DIR_ENV,
  DEV_LOOP_STATE_FILE,
  type DevLoopPhase,
  type DevLoopState,
} from "../src/dev-loop.ts";
import {
  classifyDevWatchChange,
  commandEntryFile,
  RUNTIME_LOADED_FILES,
  serverModuleGraph,
  type ServerModuleGraph,
} from "../src/dev-watch-graph.ts";
import { freePort, waitForPortFree } from "../src/dev-watch-ports.ts";
import { loadDevServices } from "../src/dev-watch-services.ts";
import {
  DEV_APP_PORT_DEFAULT,
  DEV_APP_PORT_ENV,
  DEV_CHILD_KILL_TIMEOUT_MS,
  DEV_CHILD_TERMINATE_TIMEOUT_MS,
  DEV_HMR_PORT_DEFAULT,
  DEV_PAUSE_KEY,
  DEV_PORT_RELEASE_TIMEOUT_MS,
  DEV_PORT_SCAN_SPAN,
  DEV_RESTART_DEBOUNCE_MS,
  DEV_RESTART_KEY,
  DEV_SERVICE_STOP_TIMEOUT_MS,
  DEV_WATCH_GENERATED_IGNORES,
  DEV_WATCH_TASK,
} from "../src/dev-watch.ts";
import {
  recordedPackages,
  resolveRepoRoot,
  type RecordedPackage,
  workspaceDependencyDirectories,
} from "../src/packages.ts";

const logger = log.logger("projen:dev-watch");
/** Final wait for the backend: graceful plus forced termination and a margin. */
const CHILD_SHUTDOWN_DEADLINE_MS =
  DEV_CHILD_TERMINATE_TIMEOUT_MS + DEV_CHILD_KILL_TIMEOUT_MS + 1_000;
/** Pause between attempts to claim a development port that is still bound. */
const PORT_RETRY_DELAY_MS = 1_000;
/** Time for the backend to relay the restarting notice before it is stopped. */
const RESTART_NOTICE_MS = 150;

export const DevWatchOptionsSchema = z.object({
  debounceMs: z.coerce
    .number()
    .int()
    .nonnegative("Debounce must be a non-negative number of milliseconds")
    .default(DEV_RESTART_DEBOUNCE_MS)
    .describe("Quiet period before restarting the command")
    .meta({ short: false }),
  restartKey: z
    .string()
    .refine((value) => Array.from(value).length === 1, "Restart key must be exactly one character")
    .default(DEV_RESTART_KEY)
    .describe("Interactive immediate-restart key"),
  watchDisable: z
    .boolean()
    .default(false)
    .describe("Run the command once without watching files or restarting on changes")
    .meta({ env: "DEV_WATCH_DISABLE", short: "d" }),
  watchPause: z
    .boolean()
    .default(false)
    .describe(
      "Start with backend restarts held; UI updates stay live and pending changes are listed",
    )
    .meta({ env: "DEV_WATCH_PAUSE", short: false }),
  watchInclude: z
    .array(z.string())
    .default([])
    .describe("Glob patterns to watch; replaces the default workspace-package directories")
    .meta({ env: "DEV_WATCH_INCLUDE", short: "i" }),
  watchExclude: z
    .array(z.string())
    .default([])
    .describe("Glob patterns to ignore after the include set is chosen")
    .meta({ env: "DEV_WATCH_EXCLUDE", short: "e" }),
  watchBackend: z
    .array(z.string().trim().min(1).describe("Directory whose source requires a backend restart."))
    .default([])
    .describe(
      "Additional directories to watch as backend input, including editor assets built by sidecars; appends to normal watch paths and still honors exclusions",
    )
    .meta({ env: "DEV_WATCH_BACKEND", short: false }),
  watchService: z
    .array(z.string())
    .default([])
    .describe(
      "Persistent service modules (`<module>[#export]`) started once and kept across backend restarts",
    )
    .meta({ env: "DEV_WATCH_SERVICE", short: false }),
});

/** Parsed watcher flags plus the pass-through command argv. */
export type DevWatchOptions = z.output<typeof DevWatchOptionsSchema> & {
  readonly command: readonly string[];
};

/** Parse watcher flags while passing every token after the command through unchanged. */
export function parseDevWatchOptions(args: readonly string[]): DevWatchOptions {
  const program = taskCommand(
    import.meta.url,
    "Restart a development command after watched changes settle",
    DevWatchOptionsSchema,
  )
    .name(DEV_WATCH_TASK)
    .exitOverride()
    .configureOutput({
      writeErr: (message) => {
        if (process.argv[1]) process.stderr.write(message);
      },
    })
    .enablePositionalOptions()
    .passThroughOptions()
    .argument("<command>")
    .argument("[args...]")
    .parse([...args], { from: "user" });
  const options = parsedTaskOptions(program, DevWatchOptionsSchema);
  const [command, commandArgs = []] = taskPositionals(program) as [string, string[]?];
  return {
    ...options,
    command: [command, ...commandArgs],
  };
}

/** Watcher flags the root demo may forward into a nested `dev:watch`. */
export type DevWatchForwardOptions = Pick<
  DevWatchOptions,
  "watchDisable" | "watchPause" | "watchInclude" | "watchExclude" | "watchBackend"
>;

/**
 * Parse `--watch-disable` / `--watch-pause` / `--watch-include` / `--watch-exclude` / `--watch-backend` from argv that
 * may contain unrelated tokens (the root demo forwards only these flags).
 */
export function parseWatchGlobOptions(args: readonly string[]): DevWatchForwardOptions {
  const program = taskCommand(
    import.meta.url,
    "Restart a development command after watched changes settle",
    DevWatchOptionsSchema,
  )
    .name(DEV_WATCH_TASK)
    .exitOverride()
    .allowUnknownOption(true)
    .allowExcessArguments(true)
    .parse([...args], { from: "user" });
  const options = parsedTaskOptions(program, DevWatchOptionsSchema);
  return {
    watchDisable: options.watchDisable,
    watchPause: options.watchPause,
    watchInclude: options.watchInclude,
    watchExclude: options.watchExclude,
    watchBackend: options.watchBackend,
  };
}

/** Serialize forwarded watcher flags for a nested `dev:watch`. */
export function serializedWatchGlobArgs(options: DevWatchForwardOptions): string[] {
  return serializeArgs({
    ...(options.watchDisable ? { watchDisable: true } : {}),
    ...(options.watchPause ? { watchPause: true } : {}),
    watchInclude: options.watchInclude,
    watchExclude: options.watchExclude,
    watchBackend: options.watchBackend,
  });
}

function workspacePackages(root: string): RecordedPackage[] {
  return recordedPackages(root).sort((left, right) => right.dir.length - left.dir.length);
}

function optionArgument(
  command: readonly string[],
  longName: string,
  shortName?: string,
): string | undefined {
  for (let index = 0; index < command.length; index++) {
    const token = command[index]!;
    if (token === longName || (shortName !== undefined && token === shortName)) {
      return command[index + 1];
    }
    if (token.startsWith(`${longName}=`)) return token.slice(longName.length + 1);
    if (shortName !== undefined && token.startsWith(`${shortName}=`)) {
      return token.slice(shortName.length + 1);
    }
  }
  return undefined;
}

function commandWorkingDirectory(command: readonly string[], cwd: string): string {
  const configured = optionArgument(command, "--cwd");
  return configured ? resolve(cwd, configured) : cwd;
}

function commandPackage(
  command: readonly string[],
  cwd: string,
  packages: readonly RecordedPackage[],
): RecordedPackage | undefined {
  const selected = optionArgument(command, "--filter", "-F");
  if (selected) {
    const filtered = packages.find(({ name }) => name === selected);
    if (filtered) return filtered;
  }

  const commandCwd = commandWorkingDirectory(command, cwd);
  for (const token of command) {
    if (token.startsWith("-")) continue;
    const candidate = resolve(commandCwd, token);
    const owner = packages.find(({ dir }) => relativePathWithin(dir, candidate) !== undefined);
    if (owner) return owner;
  }
  return packages.find(({ dir }) => relativePathWithin(dir, commandCwd) !== undefined);
}

/** Source directories most likely to affect the command, using workspace dependency metadata. */
export function devWatchDirectories(
  command: readonly string[],
  cwd: string = process.cwd(),
): string[] {
  const root = resolveRepoRoot(cwd);
  const packages = workspacePackages(root);
  const owner = commandPackage(command, cwd, packages);
  if (!owner) return [commandWorkingDirectory(command, cwd)];
  const dependencies = owner.name ? workspaceDependencyDirectories(owner.name, root, packages) : [];
  return dependencies.length > 0 ? dependencies : [owner.dir];
}

/**
 * Choose watch paths for {@link pathWatch.watchFiles}.
 * Default workspace-package directories apply until `--watch-include` is set;
 * `--watch-exclude` and the dev-server generated outputs are always ignored.
 */
export function devWatchTargets(
  command: readonly string[],
  cwd: string,
  include: readonly string[] = [],
  exclude: readonly string[] = [],
): { paths: readonly string[]; ignore: readonly string[] } {
  return {
    paths: include.length > 0 ? [...include] : devWatchDirectories(command, cwd),
    ignore: [...DEV_WATCH_GENERATED_IGNORES, ...exclude],
  };
}

/** Compare one raw terminal character with a configured interactive key. */
export function isRestartKey(key: string, restartKey: string): boolean {
  return key === restartKey || key.toLocaleLowerCase() === restartKey.toLocaleLowerCase();
}

/** Ports reserved for one supervised AppKit backend. */
export interface DevAppKitPorts {
  /** AppKit HTTP listen port, passed as `DATABRICKS_APP_PORT`. */
  readonly app: number;
  /** Vite HMR websocket port, passed to the dev-loop Vite plugin. */
  readonly hmr: number;
}

/** Whether the supervised command's owning package is an AppKit application. */
export function commandUsesAppKit(
  command: readonly string[],
  cwd: string,
  root: string = resolveRepoRoot(cwd),
): boolean {
  const manifest = commandPackage(command, cwd, workspacePackages(root))?.manifest;
  const dependencies = manifest?.dependencies;
  return (
    typeof dependencies === "object" &&
    dependencies !== null &&
    "@databricks/appkit" in dependencies
  );
}

/**
 * Reserve an AppKit listen port and a Vite HMR port that are free on loopback and
 * on both wildcard addresses. `preferred` ports are kept when they free up within
 * the release timeout, so a restarted backend returns on the same URL. With
 * `pinApp`, a preferred app port that is still bound is an error instead of a
 * move, because persistent services target it.
 */
export async function reserveDevAppKitPorts(
  preferred?: DevAppKitPorts,
  env: NodeJS.ProcessEnv = process.env,
  pinApp = false,
): Promise<DevAppKitPorts> {
  const keep = async (port: number | undefined): Promise<number | undefined> =>
    port !== undefined && (await waitForPortFree(port, DEV_PORT_RELEASE_TIMEOUT_MS))
      ? port
      : undefined;
  const keptApp = await keep(preferred?.app);
  if (pinApp && preferred && keptApp === undefined) {
    throw new Error(
      `AppKit port ${preferred.app} is still in use after ${DEV_PORT_RELEASE_TIMEOUT_MS}ms; ` +
        "persistent dev services target it, so the backend waits for it",
    );
  }
  const app =
    keptApp ??
    (await freePort(Number(env[DEV_APP_PORT_ENV]) || DEV_APP_PORT_DEFAULT, DEV_PORT_SCAN_SPAN));
  const hmr =
    (await keep(preferred?.hmr)) ??
    (await freePort(DEV_HMR_PORT_DEFAULT, DEV_PORT_SCAN_SPAN, new Set([app])));
  return { app, hmr };
}

/** Workspace package names whose sources the server graph follows. */
function workspacePackageNames(root: string): Set<string> {
  return new Set(recordedPackages(root).flatMap(({ name }) => (name === undefined ? [] : [name])));
}

/**
 * Trace the command's server module graph, or `undefined` when the command has no
 * script entry or tracing fails (every change then restarts, as before).
 */
export async function devWatchServerGraph(
  command: readonly string[],
  cwd: string,
  root: string = resolveRepoRoot(cwd),
): Promise<ServerModuleGraph | undefined> {
  const entry = commandEntryFile(command, commandWorkingDirectory(command, cwd));
  if (!entry) return undefined;
  const owner = commandPackage(command, cwd, workspacePackages(root));
  const runtimeLoaded = owner
    ? RUNTIME_LOADED_FILES.map((file) => join(owner.dir, file)).filter((file) => existsSync(file))
    : [];
  try {
    return await serverModuleGraph(entry, root, workspacePackageNames(root), runtimeLoaded);
  } catch (err) {
    logger.warn("server module graph unavailable; every change restarts the command", {
      error: toError(err),
    });
    return undefined;
  }
}

/** Supervise one command until the user or host stops the task. */
export async function main(args: string[] = process.argv.slice(2)): Promise<void> {
  let options: DevWatchOptions;
  try {
    options = parseDevWatchOptions(args);
  } catch (err) {
    if (!(err instanceof CommanderError)) throw err;
    if (err.exitCode !== 0) process.exitCode = err.exitCode;
    return;
  }
  const cwd = process.cwd();
  const commandLabel = options.command.map((part) => JSON.stringify(part)).join(" ");
  if (options.watchDisable) {
    logger.info(`watch disabled; running ${commandLabel}`);
    const [command, ...commandArgs] = options.command;
    const { exitCode } = await spawn(command!, commandArgs, {
      cwd,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
      check: false,
    });
    if (exitCode !== 0) process.exitCode = exitCode;
    return;
  }

  const parentController = new AbortController();
  const stopWatchingParent = onParentExit(() => parentController.abort());
  const services = await loadDevServices(options.watchService, cwd);
  const root = resolveRepoRoot(cwd);
  const { paths: watchPaths, ignore: watchIgnore } = devWatchTargets(
    options.command,
    cwd,
    options.watchInclude,
    options.watchExclude,
  );
  const backendDirectories = [...new Set(options.watchBackend.map((dir) => resolve(root, dir)))];
  for (const directory of backendDirectories) {
    if (!statSync(directory).isDirectory()) {
      throw new Error(`Additional backend source is not a directory: ${directory}`);
    }
  }
  const appKit = commandUsesAppKit(options.command, cwd, root);
  let ports: DevAppKitPorts | undefined;
  const stateDir = join(tmpdir(), "dbx-tools-dev-loop", String(process.pid));
  mkdirSync(stateDir, { recursive: true });
  let child: ChildProcessResult | undefined;
  let childStopping: Promise<void> | undefined;
  let forcing: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let restartReason: string | undefined;
  let restarting = false;
  let stopping = false;
  let paused = options.watchPause;
  let phase: DevLoopPhase = "running";
  let startedAt = 0;
  const pending = new Set<string>();
  const serviceController = new AbortController();
  const startedServices: Array<{ readonly name: string; readonly handle: DevServiceHandle }> = [];
  const serviceEnv: Record<string, string> = {};
  let servicesStarting: Promise<void> = Promise.resolve();
  let graph: Promise<ServerModuleGraph | undefined> = devWatchServerGraph(
    options.command,
    cwd,
    root,
  );

  function writeState(): void {
    const state: DevLoopState = { phase, paused, pending: [...pending].sort(), startedAt };
    try {
      writeFileSync(join(stateDir, DEV_LOOP_STATE_FILE), JSON.stringify(state));
    } catch (err) {
      logger.debug("failed to write dev-loop state", { error: toError(err) });
    }
  }

  const watcher = await watchFiles([...watchPaths], {
    cwd: root,
    ignore: watchIgnore.length > 0 ? [...watchIgnore] : undefined,
    ignoreInitial: true,
    ignoreOptions: {
      git: true,
    },
  });
  const applicationReady = once(watcher, "ready");
  const backendWatches = await Promise.all(
    backendDirectories.map(async (directory) => {
      const sourceWatcher = await watchFiles(directory, {
        cwd: directory,
        ignore: [...watchIgnore],
        ignoreInitial: true,
        ignoreOptions: { git: true },
      });
      return { directory, watcher: sourceWatcher, ready: once(sourceWatcher, "ready") };
    }),
  );
  const applyWatcher = watchDirectory(stateDir, (_event, filename) => {
    if (filename === DEV_LOOP_APPLY_FILE && !stopping) {
      clearTimeout(timer);
      requestRestart("apply requested from the browser");
    }
  });

  function stopChild(): Promise<void> {
    const current = child;
    if (!current) return childStopping ?? Promise.resolve();
    child = undefined;
    childStopping = current
      .shutdown({
        terminateTimeout: DEV_CHILD_TERMINATE_TIMEOUT_MS,
        killTimeout: DEV_CHILD_KILL_TIMEOUT_MS,
      })
      .catch((err) => {
        logger.error("failed to stop command process tree", {
          error: toError(err),
        });
      })
      .finally(() => {
        childStopping = undefined;
      });
    return childStopping;
  }

  /** Keep the previous backend's ports when they free up; otherwise move and say so. */
  async function claimPorts(): Promise<void> {
    if (!appKit) return;
    const previous = ports;
    ports = await reserveDevAppKitPorts(previous, process.env, startedServices.length > 0);
    if (!previous) {
      logger.info(
        `AppKit listen port ${ports.app} and Vite HMR port ${ports.hmr} are free on every address`,
      );
    } else if (previous.app !== ports.app || previous.hmr !== ports.hmr) {
      logger.warn(
        `previous backend ports were not released within ${DEV_PORT_RELEASE_TIMEOUT_MS}ms; ` +
          `AppKit now listens on ${ports.app} (was ${previous.app}), Vite HMR on ${ports.hmr} (was ${previous.hmr})`,
      );
    }
  }

  function startChild(reason: string): void {
    logger.info(`${reason}; starting ${commandLabel}`);
    const [command, ...commandArgs] = options.command;
    pending.clear();
    phase = "running";
    startedAt = Date.now();
    writeState();
    const current = spawn(command!, commandArgs, {
      cwd,
      env: {
        ...process.env,
        ...serviceEnv,
        [DEV_LOOP_STATE_DIR_ENV]: stateDir,
        ...(ports
          ? { [DEV_APP_PORT_ENV]: String(ports.app), [DEV_LOOP_HMR_PORT_ENV]: String(ports.hmr) }
          : {}),
      },
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
      check: false,
      forwardTerminationSignals: false,
      detached: false,
    });
    child = current;
    const failTogether = (message: string, exitCode: number): void => {
      if (child !== current || stopping) return;
      child = undefined;
      phase = "exited";
      writeState();
      logger.warn(`${message}; stopping the development supervisor and its services`);
      void shutdown(exitCode);
    };
    void current
      .then(({ exitCode }) => {
        failTogether(`command exited with code ${exitCode}`, exitCode);
      })
      .catch((err) => {
        logger.error("command failed", { error: toError(err) });
        failTogether("command failed", 1);
      });
  }

  async function startService(service: DevService): Promise<void> {
    let handle: DevServiceHandle | undefined;
    try {
      handle = await service.start({
        cwd,
        appPort: ports?.app,
        signal: serviceController.signal,
      });
    } catch (err) {
      logger.error(`dev service ${service.name} failed to start; continuing without it`, {
        error: toError(err),
      });
      return;
    }
    if (!handle) {
      logger.info(`dev service ${service.name} is not configured; skipped`);
      return;
    }
    startedServices.push({ name: service.name, handle });
    Object.assign(serviceEnv, handle.env);
    logger.info(`dev service ${service.name} started; it stays up across backend restarts`);
  }

  /** Claim the backend port, then start each service once before the first backend start. */
  async function startServices(): Promise<void> {
    if (services.length === 0) return;
    try {
      await claimPorts();
    } catch (err) {
      logger.error("no free development port for dev services", { error: toError(err) });
    }
    for (const service of services) {
      if (stopping) return;
      await startService(service);
    }
  }

  /** Stop started services in reverse start order. */
  async function stopServices(): Promise<void> {
    while (startedServices.length > 0) {
      const { name, handle } = startedServices.at(-1)!;
      try {
        await handle.stop();
        logger.info(`dev service ${name} stopped`);
      } catch (err) {
        logger.error(`dev service ${name} did not stop cleanly`, { error: toError(err) });
      }
      startedServices.pop();
    }
  }

  async function drainRestarts(): Promise<void> {
    if (restarting) return;
    restarting = true;
    try {
      await servicesStarting;
      while (restartReason !== undefined && !stopping) {
        const reason = restartReason;
        restartReason = undefined;
        if (child) {
          phase = "restarting";
          writeState();
          await sleep(RESTART_NOTICE_MS);
        }
        await stopChild();
        if (stopping) break;
        // Newly added server imports become part of the restart set.
        graph = devWatchServerGraph(options.command, cwd, root);
        try {
          await claimPorts();
        } catch (err) {
          logger.warn(`no free development port; retrying in ${PORT_RETRY_DELAY_MS}ms`, {
            error: toError(err),
          });
          phase = "restarting";
          writeState();
          restartReason ??= reason;
          await sleep(PORT_RETRY_DELAY_MS);
          continue;
        }
        if (!stopping) startChild(reason);
      }
    } finally {
      restarting = false;
    }
  }

  function requestRestart(reason: string): void {
    restartReason = reason;
    void drainRestarts();
  }

  function scheduleRestart(): void {
    clearTimeout(timer);
    timer = setTimeout(
      () => requestRestart(`backend changes settled for ${options.debounceMs}ms`),
      options.debounceMs,
    );
  }

  async function onChange(path: string): Promise<void> {
    const absolute = resolve(root, path);
    const display = relative(root, absolute);
    if (classifyDevWatchChange(absolute, await graph, backendDirectories) === "frontend") {
      logger.info(`UI change ${display}; Vite applies it without a backend restart`);
      return;
    }
    pending.add(display);
    if (paused) {
      writeState();
      logger.info(
        `backend change pending: ${display} (${pending.size} pending); press ${JSON.stringify(options.restartKey)} to apply`,
      );
      return;
    }
    scheduleRestart();
  }

  function togglePause(): void {
    paused = !paused;
    writeState();
    if (paused) {
      clearTimeout(timer);
      logger.info(
        `backend reload paused; press ${JSON.stringify(options.restartKey)} to apply pending changes or ${JSON.stringify(DEV_PAUSE_KEY)} to resume`,
      );
      return;
    }
    logger.info("backend reload resumed");
    if (pending.size > 0) requestRestart("backend reload resumed with pending changes");
  }

  watcher.on("all", (_event, path) => void onChange(path));
  for (const source of backendWatches) {
    source.watcher.on("all", (_event, path) => void onChange(resolve(source.directory, path)));
    source.watcher.on("error", (err) =>
      logger.error("backend watcher error", { error: toError(err) }),
    );
  }
  watcher.on("error", (err) => logger.error("watcher error", { error: toError(err) }));
  void Promise.all([applicationReady, ...backendWatches.map((source) => source.ready)]).then(
    () => {
      const count = watchPaths.length + backendWatches.length;
      const kind = options.watchInclude.length > 0 ? "configured source" : "source directory";
      logger.info(
        `watching ${count} ${kind}${count === 1 ? "" : "s"} with ${options.debounceMs}ms restart debounce`,
      );
      void graph.then((traced) => {
        if (traced) {
          logger.info(
            `backend restarts cover ${traced.files.size} server modules and ${options.watchBackend.length} additional source directories; other UI files use Vite HMR`,
          );
        }
      });
      const pauseHint = `${JSON.stringify(DEV_PAUSE_KEY)} to ${paused ? "resume" : "pause"} backend reloads`;
      logger.info(
        `press ${JSON.stringify(options.restartKey)} to restart, ${pauseHint}; Ctrl-C to stop`,
      );
    },
    (err) => logger.error("source watcher initialization failed", { error: toError(err) }),
  );

  const stdin = process.stdin;
  const wasRaw = stdin.isTTY ? Boolean(stdin.isRaw) : false;
  const onInput = (chunk: Buffer | string): void => {
    for (const key of String(chunk)) {
      if (key === "\u0003") {
        void shutdown();
        return;
      }
      if (isRestartKey(key, options.restartKey)) {
        clearTimeout(timer);
        requestRestart(
          pending.size > 0 ? "pending backend changes applied" : "manual restart requested",
        );
      } else if (isRestartKey(key, DEV_PAUSE_KEY)) {
        togglePause();
      }
    }
  };

  function restoreStdin(): void {
    stdin.off("data", onInput);
    if (stdin.isTTY) stdin.setRawMode(wasRaw);
    stdin.pause();
  }

  if (stdin.isTTY) stdin.setRawMode(true);
  stdin.resume();
  stdin.on("data", onInput);

  function exit(exitCode: number): never {
    stopWatchingParent();
    rmSync(stateDir, { recursive: true, force: true });
    process.exit(exitCode);
  }

  function forceShutdown(exitCode: number): Promise<void> {
    forcing ??= (async () => {
      logger.warn("forcing shutdown of the development process tree");
      for (const { handle } of startedServices) {
        void Promise.resolve()
          .then(() => handle.stop())
          .catch((err) => logger.debug("service force-stop hook failed", { error: toError(err) }));
      }
      try {
        await shutdownChildProcesses({
          terminateTimeout: 0,
          killTimeout: DEV_CHILD_KILL_TIMEOUT_MS,
        });
      } catch (err) {
        logger.error("failed to force-stop development processes", { error: toError(err) });
        exitCode ||= 1;
      }
      exit(exitCode);
    })();
    return forcing;
  }

  async function shutdown(exitCode = 0): Promise<void> {
    if (stopping) return forceShutdown(exitCode || 130);
    stopping = true;
    clearTimeout(timer);
    restartReason = undefined;
    restoreStdin();
    applyWatcher.close();
    serviceController.abort();
    const deadline = setTimeout(
      () => void forceShutdown(exitCode || 1),
      CHILD_SHUTDOWN_DEADLINE_MS + DEV_SERVICE_STOP_TIMEOUT_MS,
    );
    await Promise.allSettled([
      watcher.close(),
      ...backendWatches.map((source) => source.watcher.close()),
      stopChild(),
    ]);
    await servicesStarting;
    await stopServices();
    if (forcing) return forcing;
    clearTimeout(deadline);
    exit(exitCode);
  }

  for (const signal of PARENT_TERMINATION_SIGNALS) {
    process.on(signal, () => void shutdown());
  }

  parentController.signal.addEventListener("abort", () => void shutdown(), { once: true });
  if (parentController.signal.aborted) return shutdown();

  if (paused) {
    logger.info("backend reload paused; UI updates stay live and backend changes are listed");
  }
  servicesStarting = startServices();
  requestRestart("initial start");
  await new Promise<void>(() => {});
}

await runTaskMain(import.meta, main);
