/**
 * Make a local Ollama model ready, installing only what is missing.
 *
 * The order is: ask the caller's `available`, reuse a running server, reuse an
 * installed Ollama, reuse a downloaded model. Download checks run only when
 * something must be fetched. Runtime install, server start and model pulls are
 * check-lock-check across processes.
 *
 * @module
 */

import { homedir } from "node:os";
import { join } from "node:path";

import { configUtils, ensureLocked, type BinDownloadProgress } from "@dbx-tools/core";
import {
  formatListenAddress,
  functionUtils,
  isDatabricksAppEnv,
  isLoopbackHost,
  listenClientUrl,
  log,
  poll,
  predicate,
  toError,
} from "@dbx-tools/shared-core";
import { Ollama, type ProgressResponse } from "ollama";

import { defaults, type DiskSpace, type ModelCheck, type ModelCheckContext } from "./checks.ts";
import { assessFit, formatGib, type Hardware, type ModelFit } from "./model-fit.ts";
import { localModelName, registryManifestUrl } from "./model-name.ts";
import { localModelHost, type LocalModelHost, type OllamaInstall } from "./ollama-host.ts";
import {
  localModelConfigOptions,
  LocalModelOptionsSchema,
  type LocalModelOptions,
} from "./options.ts";

const logger = log.logger("model-local");
const PING_TIMEOUT_MS = 2_000;
const LOOKUP_TIMEOUT_MS = 15_000;
const START_TIMEOUT_MS = 60_000;
const START_POLL_MS = 100;
/** Archive, unpacked copy and staged install, relative to the download size. */
const RUNTIME_DISK_FACTOR = 4;

/** Download progress for the runtime or a model. */
export type LocalModelProgress =
  | ({ readonly step: "runtime" } & Pick<BinDownloadProgress, "completed" | "total">)
  | ({ readonly step: "model"; readonly model: string } & Pick<ProgressResponse, "status"> &
      Partial<Pick<ProgressResponse, "completed" | "total">>);

/** What to make ready and how far it may go to do so. */
export interface EnsureLocalModelRequest {
  /** Model name, or names in preference order. */
  readonly model: string | readonly string[];
  /** Return truthy when nothing local is needed; Ollama is then left untouched. */
  readonly available?: () => unknown;
  /** Conditions required with `defaultChecks`, run first and only before a download. */
  readonly when?: ModelCheck | readonly ModelCheck[];
  /** Replaces the built-in checks. Defaults to `checks.defaults`. */
  readonly defaultChecks?: readonly ModelCheck[];
  /** How to install Ollama. `false` uses only what already exists and downloads nothing. */
  readonly install?: false | OllamaInstall;
  readonly onProgress?: (progress: LocalModelProgress) => void;
  /** Cancels a model pull and stops between steps. */
  readonly signal?: AbortSignal;
}

/** Outcome of {@link LocalModels.ensure}. Download and pull failures throw instead. */
export type EnsureLocalModelResult =
  | {
      readonly status: "ready";
      readonly model: string;
      /** Native Ollama API root. */
      readonly baseUrl: string;
      /** OpenAI-compatible API root. */
      readonly openaiBaseUrl: string;
      /** What this call downloaded. */
      readonly installed: { readonly runtime: boolean; readonly model: boolean };
      /** Let an idle server started here stop. Safe to call more than once. */
      release(): void;
    }
  | { readonly status: "external" }
  | {
      readonly status: "unavailable";
      readonly reason: "declined" | "runtime_missing" | "model_missing";
      readonly reasons: readonly string[];
    };

/** Local state of one model. */
export interface LocalModelInfo {
  readonly model: string;
  readonly downloaded: boolean;
  readonly loaded: boolean;
  readonly capabilities?: readonly string[];
  /** Registry size, reported for a model that is not downloaded. */
  readonly downloadBytes?: number;
  readonly fit: ModelFit;
}

/** Local state of the server, runtime and machine. */
export interface LocalModelStatus {
  readonly databricksApp: boolean;
  readonly server: {
    readonly baseUrl: string;
    readonly reachable: boolean;
    readonly version?: string;
    /** Started by this process. */
    readonly managed: boolean;
  };
  readonly executable?: string;
  readonly hardware: Hardware;
  readonly disk: DiskSpace;
  /** Downloaded models. Absent when the server is not running to list them. */
  readonly models?: readonly string[];
  /** Models in memory. Absent when the server is not running. */
  readonly loaded?: readonly string[];
}

/** One configured connection to a local Ollama. */
export interface LocalModels {
  ensure(request: string | EnsureLocalModelRequest): Promise<EnsureLocalModelResult>;
  /** Never installs Ollama or downloads weights; may start an installed server. */
  inspect(model: string): Promise<LocalModelInfo>;
  status(): Promise<LocalModelStatus>;
  /** Unload one model, or every loaded model. Returns the names unloaded. */
  unload(model?: string): Promise<readonly string[]>;
  /** Stop the server if this instance started it. */
  close(): Promise<void>;
}

/** Create an independently configured connection. */
export function createLocalModels(
  options: LocalModelOptions = {},
  host: LocalModelHost = localModelHost(),
): LocalModels {
  const settings = configUtils.resolveOpts(
    LocalModelOptionsSchema,
    options,
    localModelConfigOptions,
  );
  const baseUrl = listenClientUrl(settings.listen);
  const bindAddress = formatListenAddress(settings.listen).replace("tcp://", "");
  // A wildcard listener is reached over loopback, so its client URL stays local.
  const local = isLoopbackHost(baseUrl);
  const modelsDirectory = settings.modelsDirectory ?? join(homedir(), ".ollama", "models");
  const client = new Ollama({ host: baseUrl, fetch: host.fetch });
  const pingClient = new Ollama({
    host: baseUrl,
    fetch: ((input, init) =>
      host.fetch(input, { ...init, signal: AbortSignal.timeout(PING_TIMEOUT_MS) })) as typeof fetch,
  });
  let server: { stop(): Promise<void> } | undefined;
  let stopping: Promise<void> | undefined;
  let cancelIdle: (() => void) | undefined;
  let leases = 0;
  /** Last runtime used, so a restart finds one installed in a request's custom directory. */
  let lastExecutable: string | undefined;

  const serverVersion = async (): Promise<string | undefined> => {
    try {
      return (await pingClient.version()).version;
    } catch {
      return undefined;
    }
  };
  const reachable = async () => (await serverVersion()) !== undefined;
  const downloadedModels = async () => (await client.list()).models.map((model) => model.name);
  const loadedModels = async () => (await client.ps()).models.map((model) => model.name);

  const stopServer = (): Promise<void> => {
    cancelIdle?.();
    const running = server;
    server = undefined;
    if (running) {
      stopping = running.stop().finally(() => {
        stopping = undefined;
      });
    }
    return stopping ?? Promise.resolve();
  };

  const scheduleIdleStop = () => {
    cancelIdle?.();
    if (leases > 0 || !server) return;
    cancelIdle = host.setTimer(() => {
      void stopIfIdle().catch((error: unknown) =>
        logger.warn("idle stop failed", { error: toError(error) }),
      );
    }, settings.idleTimeout);
  };

  const stopIfIdle = async () => {
    const loaded = await loadedModels().catch(() => []);
    if (leases > 0) return;
    if (loaded.length > 0) return scheduleIdleStop();
    logger.info("stopping idle Ollama server", { baseUrl });
    await stopServer();
  };

  /** Hold the server open until the returned function is called. */
  const lease = () => {
    leases += 1;
    cancelIdle?.();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      leases -= 1;
      scheduleIdleStop();
    };
  };

  const startServer = async (executable: string) => {
    lastExecutable = executable;
    await ensureLocked({
      key: ["ollama-server", baseUrl],
      check: reachable,
      install: async () => {
        await server?.stop();
        server = host.startServer(executable, {
          ...process.env,
          OLLAMA_HOST: bindAddress,
          OLLAMA_KEEP_ALIVE: `${Math.round(settings.keepAlive / 1_000)}s`,
          OLLAMA_CONTEXT_LENGTH: String(settings.contextLength),
          OLLAMA_NO_CLOUD: "1",
          ...(settings.modelsDirectory ? { OLLAMA_MODELS: settings.modelsDirectory } : {}),
        });
        try {
          for await (const up of poll(reachable, {
            intervalMs: START_POLL_MS,
            timeoutMs: START_TIMEOUT_MS,
            predicate: (ready) => !ready,
          })) {
            if (up) break;
          }
        } catch (error) {
          await stopServer();
          throw new Error(`Ollama did not start at ${baseUrl}`, { cause: error });
        }
        logger.info("started Ollama server", { baseUrl, executable });
      },
    });
  };

  /** Reach a running server, starting an installed Ollama when needed. */
  const connect = async (install?: OllamaInstall): Promise<boolean> => {
    await stopping;
    if (await reachable()) return true;
    if (!local) return false;
    const executable = (await host.findRuntime(settings.minVersion, install)) ?? lastExecutable;
    if (!executable) return false;
    await startServer(executable);
    return true;
  };

  const diskSpace = async (): Promise<DiskSpace> => ({
    path: modelsDirectory,
    freeBytes: await host.freeDiskBytes(modelsDirectory),
    reserveBytes: settings.diskReserveBytes,
  });

  const registryBytes = async (model: string): Promise<number | undefined> => {
    try {
      const response = await host.fetch(registryManifestUrl(model), {
        headers: { accept: "application/vnd.docker.distribution.manifest.v2+json" },
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      });
      if (!response.ok) return undefined;
      const manifest = (await response.json()) as {
        config?: { size?: number };
        layers?: { size?: number }[];
      };
      if (!manifest.layers) return undefined;
      return manifest.layers.reduce(
        (total, layer) => total + (layer.size ?? 0),
        manifest.config?.size ?? 0,
      );
    } catch (error) {
      logger.debug("registry lookup failed", { model, error: toError(error) });
      return undefined;
    }
  };

  const modelFit = async (model: string): Promise<ModelFit> => {
    const [memory, hardware] = await Promise.all([
      host.estimateMemory(model, settings.contextLength),
      host.hardware(),
    ]);
    return assessFit(memory, hardware);
  };

  /** Evaluate a request's checks at most once per model. */
  const checker = (request: EnsureLocalModelRequest) => {
    // The caller's conditions go first, so they can stop a costly default lookup.
    const checks = [...[request.when ?? []].flat(), ...(request.defaultChecks ?? defaults)];
    const install = request.install === false ? undefined : request.install;
    const verdicts = new Map<string, Promise<readonly string[]>>();
    const evaluate = async (model: string): Promise<readonly string[]> => {
      const reasons: string[] = [];
      const context: ModelCheckContext = {
        model,
        ollamaInstalled: functionUtils.memoize(
          async () =>
            (await reachable()) ||
            (await host.findRuntime(settings.minVersion, install)) !== undefined,
        ),
        hardware: functionUtils.memoize(() => host.hardware()),
        disk: functionUtils.memoize(diskSpace),
        downloadBytes: functionUtils.memoize(() => registryBytes(model)),
        fit: functionUtils.memoize(() => modelFit(model)),
        reject: (reason) => {
          reasons.push(reason);
          return false;
        },
      };
      const allowed = await predicate.createAsync<ModelCheckContext>(() => true).and(...checks)(
        context,
      );
      if (allowed) return [];
      return reasons.length > 0 ? reasons : [`a check declined ${model}`];
    };
    return (model: string) => {
      let verdict = verdicts.get(model);
      if (!verdict) verdicts.set(model, (verdict = evaluate(model)));
      return verdict;
    };
  };

  const firstAllowed = async (
    models: readonly string[],
    check: (model: string) => Promise<readonly string[]>,
  ): Promise<{ model?: string; reasons: readonly string[] }> => {
    const reasons: string[] = [];
    for (const model of models) {
      const rejected = await check(model);
      if (rejected.length === 0) return { model, reasons };
      reasons.push(...rejected);
    }
    return { reasons };
  };

  const pull = async (model: string, request: EnsureLocalModelRequest) => {
    logger.info("pulling model", { model });
    const stream = await client.pull({ model, stream: true });
    const abort = () => stream.abort();
    request.signal?.addEventListener("abort", abort, { once: true });
    try {
      request.signal?.throwIfAborted();
      for await (const progress of stream) {
        request.onProgress?.({
          step: "model",
          model,
          status: progress.status,
          ...(progress.total ? { completed: progress.completed ?? 0, total: progress.total } : {}),
        });
      }
    } finally {
      request.signal?.removeEventListener("abort", abort);
    }
  };

  const unavailable = (
    reason: "declined" | "runtime_missing" | "model_missing",
    reasons: readonly string[],
  ): EnsureLocalModelResult => ({ status: "unavailable", reason, reasons });

  const prepare = async (
    request: EnsureLocalModelRequest,
    models: readonly string[],
    release: () => void,
  ): Promise<EnsureLocalModelResult> => {
    const install = request.install === false ? undefined : request.install;
    const mayDownload = request.install !== false && local;
    const check = checker(request);
    let installedRuntime = false;

    if (!(await connect(install))) {
      if (!mayDownload) {
        return unavailable("runtime_missing", [
          local ? "Ollama is not installed" : `Ollama is not reachable at ${baseUrl}`,
        ]);
      }
      // Ollama is only worth installing for a model that may then be downloaded.
      const candidate = await firstAllowed(models, check);
      if (!candidate.model) return unavailable("declined", candidate.reasons);
      const bytes = host.runtimeDownloadBytes(install);
      if (bytes !== undefined) {
        const disk = await diskSpace();
        const needed = bytes * RUNTIME_DISK_FACTOR + disk.reserveBytes;
        if (disk.freeBytes < needed) {
          return unavailable("declined", [
            `installing Ollama needs ${formatGib(needed)} free, found ${formatGib(disk.freeBytes)}`,
          ]);
        }
      }
      request.signal?.throwIfAborted();
      let executable: string | undefined;
      const outcome = await ensureLocked({
        key: ["ollama-runtime", install?.dir ?? null],
        check: async () => {
          executable = await host.findRuntime(settings.minVersion, install);
          return executable !== undefined;
        },
        install: () =>
          host.installRuntime(install, ({ completed, total }) =>
            request.onProgress?.({
              step: "runtime",
              completed,
              ...(total === undefined ? {} : { total }),
            }),
          ),
      });
      installedRuntime = outcome === "installed";
      await startServer(executable!);
    }

    request.signal?.throwIfAborted();
    const ready = (model: string, pulled: boolean): EnsureLocalModelResult => ({
      status: "ready",
      model,
      baseUrl,
      openaiBaseUrl: `${baseUrl}/v1`,
      installed: { runtime: installedRuntime, model: pulled },
      release,
    });
    const downloaded = new Set(await downloadedModels());
    const existing = models.find((model) => downloaded.has(model));
    if (existing) return ready(existing, false);
    if (!mayDownload) {
      return unavailable("model_missing", [`not downloaded: ${models.join(", ")}`]);
    }

    const chosen = await firstAllowed(models, check);
    if (!chosen.model) return unavailable("declined", chosen.reasons);
    const model = chosen.model;
    request.signal?.throwIfAborted();
    const outcome = await ensureLocked({
      key: ["ollama-model", baseUrl, model],
      check: async () => (await downloadedModels()).includes(model),
      install: () => pull(model, request),
    });
    return ready(model, outcome === "installed");
  };

  return {
    async ensure(input) {
      const request = typeof input === "string" ? { model: input } : input;
      const models = [request.model].flat().map(localModelName);
      if (models.length === 0) throw new TypeError("at least one model is required");
      request.signal?.throwIfAborted();
      if (request.available && (await request.available())) return { status: "external" };
      const release = lease();
      try {
        const result = await prepare(request, models, release);
        if (result.status !== "ready") release();
        return result;
      } catch (error) {
        release();
        throw error;
      }
    },

    async inspect(input) {
      const model = localModelName(input);
      const release = lease();
      try {
        const connected = await connect();
        const downloaded = connected && (await downloadedModels()).includes(model);
        const [loaded, capabilities, downloadBytes, fit] = await Promise.all([
          downloaded ? loadedModels().then((names) => names.includes(model)) : false,
          downloaded ? client.show({ model }).then((shown) => shown.capabilities) : undefined,
          downloaded ? undefined : registryBytes(model),
          modelFit(model),
        ]);
        return {
          model,
          downloaded,
          loaded,
          ...(capabilities ? { capabilities } : {}),
          ...(downloadBytes === undefined ? {} : { downloadBytes }),
          fit,
        };
      } finally {
        release();
      }
    },

    async status() {
      const version = await serverVersion();
      const [executable, hardware, disk, models, loaded] = await Promise.all([
        local ? host.findRuntime(settings.minVersion) : undefined,
        host.hardware(),
        diskSpace(),
        version === undefined ? undefined : downloadedModels(),
        version === undefined ? undefined : loadedModels(),
      ]);
      return {
        databricksApp: isDatabricksAppEnv(),
        server: {
          baseUrl,
          reachable: version !== undefined,
          ...(version === undefined ? {} : { version }),
          managed: server !== undefined,
        },
        ...(executable ? { executable } : {}),
        hardware,
        disk,
        ...(models ? { models } : {}),
        ...(loaded ? { loaded } : {}),
      };
    },

    async unload(input) {
      if (!(await reachable())) return [];
      const loaded = await loadedModels();
      const requested = input === undefined ? undefined : localModelName(input);
      const targets = loaded.filter((name) => requested === undefined || name === requested);
      for (const model of targets) {
        try {
          await client.generate({ model, prompt: "", keep_alive: 0 });
        } catch {
          // Embedding models have no generate endpoint.
          await client.embed({ model, input: [], keep_alive: 0 });
        }
      }
      return targets;
    },

    close: stopServer,
  };
}

const shared = functionUtils.memoize(() => createLocalModels());

/** {@link LocalModels.ensure} on a connection configured from the environment. */
export function ensureLocalModel(
  request: string | EnsureLocalModelRequest,
): Promise<EnsureLocalModelResult> {
  return shared().ensure(request);
}

/** {@link LocalModels.inspect} on the shared connection. */
export function inspectLocalModel(model: string): Promise<LocalModelInfo> {
  return shared().inspect(model);
}

/** {@link LocalModels.status} on the shared connection. */
export function localStatus(): Promise<LocalModelStatus> {
  return shared().status();
}

/** {@link LocalModels.unload} on the shared connection. */
export function unloadLocalModel(model?: string): Promise<readonly string[]> {
  return shared().unload(model);
}
