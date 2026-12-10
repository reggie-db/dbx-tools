/**
 * AppKit runtime glue: the auto-configuring `createApp` drop-in, plus the
 * per-request execution context helpers and types derived from it.
 *
 * `createApp` runs dbx-tools auto-configuration, then delegates to AppKit's own
 * `createApp` with the same arguments and the same typed plugin-export map.
 * Drop it in as a one-for-one replacement:
 *
 * ```ts
 * import { lakebase, server } from "@databricks/appkit";
 * import { appkit } from "@dbx-tools/appkit";
 *
 * await appkit.createApp({ plugins: [server(), lakebase()] });
 * ```
 *
 * Auto-configuration runs BEFORE delegating so plugins see a fully populated
 * `process.env` during their synchronous `setup()`. Lakebase Postgres resolution
 * runs when a native `lakebase` or `database` plugin is present, or when
 * {@link AutoConfigureMode} is set explicitly on the config object.
 *
 * `getExecutionContext()` is AppKit's own accessor for the OBO-scoped workspace
 * client + request metadata; the wrappers here make it safe to call outside a
 * request scope ({@link tryGetExecutionContext}) and to lazily boot a bare app
 * ({@link ensureInitialized}), and re-export the derived types so add-on
 * packages can type a context / client without re-deriving them inline.
 *
 * @module
 */

import {
  type AppKitApi,
  ConfigurationError,
  createApp as appkitCreateApp,
  getExecutionContext,
  InitializationError,
  ServiceContext,
  lakebase as nativeLakebase,
  server as nativeServer,
} from "@databricks/appkit";
import { resolveProfile } from "@dbx-tools/auth";
import { configUtils } from "@dbx-tools/core";
import {
  LakebaseCredentialsOptionsSchema,
  type LakebaseCredentialsOptions,
} from "@dbx-tools/shared-appkit";
import { DEBUG_CAPTURE_PLUGIN_NAME } from "@dbx-tools/shared-appkit/debug";
import { log, tieAbortSignal, toBoolean } from "@dbx-tools/shared-core";

import { resolveAutoConfigurePolicy } from "./_auto-configure.ts";
import { appVite } from "./_vite.ts";
import { loadBrandContext } from "./brand-context.ts";
import { createAppKitCacheStorage } from "./cache-storage.ts";
import { debugCapture } from "./debug/plugin.ts";
import { FilesCachePlugin, filesCache } from "./files-cache.ts";
import {
  createInterceptorContext,
  type Interceptor,
  type InterceptorRuntime,
  lifecycleBridge,
  type ResolvedAppEnv,
} from "./interceptor.ts";
import { registerLakebaseCredentials } from "./lakebase-credentials.ts";
import { applyLakebaseEnv, type LakebaseConnection } from "./lakebase-resolver.ts";
import {
  provisionLakebaseAccess,
  resolveLakebaseProvisionTargets,
  type LakebaseProvisionTarget,
} from "./provision.ts";
import {
  applyConfiguredOtlpEndpoints,
  bindNativeTelemetryProvider,
  configureNativeHttpTelemetry,
  stampHttpTraceUser,
} from "./telemetry.ts";
import { createWorkspaceClient } from "./workspace-client.ts";

const logger = log.logger("appkit");

type AppKitCreateAppConfig = NonNullable<Parameters<typeof appkitCreateApp>[0]>;
type AppKitPlugins = NonNullable<AppKitCreateAppConfig["plugins"]>;

/**
 * What auto-configuration does before AppKit boots.
 *
 * - `"provision"`: resolve the Lakebase connection into `process.env`, then
 *   grant the built-in and configured provisioning targets to the connecting
 *   role.
 * - `"env"`: resolve the Lakebase connection into `process.env` only.
 *
 * Omit it to resolve database environment when a native `lakebase` or
 * `database` plugin is registered. Implicit grants remain gated on `lakebase`;
 * `database` owns its own pool and does not broaden grants. Set the
 * mode explicitly to run regardless of the plugin list, or pass `false` to skip
 * auto-configuration entirely.
 *
 * Set it EXPLICITLY on an app that has no `lakebase()` plugin but still wants
 * AppKit's PERSISTENT cache. AppKit picks Lakebase for `CacheManager` only when
 * `createLakebasePool()` can build a pool, and that reads `LAKEBASE_ENDPOINT` /
 * `PGHOST` / `PGDATABASE` straight from `process.env` - so without this step the
 * cache silently falls back to in-memory, and anything it holds (a session
 * signing key, a one-time code) is lost on restart. `"env"` is the right mode
 * there: the app SP cannot grant on the cache schema anyway.
 */
export type AutoConfigureMode = "env" | "provision";

/** Automatic browser debug-capture registration policy. */
export type DebugCaptureMode = "auto" | boolean;

/** AppKit's `createApp` config plus the dbx-tools auto-configuration switch. */
export type CreateAppConfig<T extends AppKitPlugins = AppKitPlugins> = Omit<
  AppKitCreateAppConfig,
  "plugins" | "onPluginsReady"
> & {
  plugins?: T;
  onPluginsReady?: (appkit: AppKitApi<T>) => void | Promise<void>;
  /** Auto-configuration to run before AppKit boots. Defaults to `"provision"`. */
  autoConfigure?: AutoConfigureMode | false;
  /**
   * Additional existing Lakebase schemas or schema.table targets to grant when
   * auto-configuration provisions access. Additive to the built-in AppKit and
   * Mastra schemas and to DBX_TOOLS_APPKIT_LAKEBASE_PROVISION_TARGETS.
   */
  lakebaseProvisionTargets?: readonly LakebaseProvisionTarget[];
  /**
   * Serve app-owned Lakebase passwords behind a persistent broker bearer token.
   * Requires native server() and lakebase() plugins; disabled when omitted.
   */
  lakebaseCredentials?: LakebaseCredentialsOptions;
  /**
   * Register AppKit browser debug-capture routes. `"auto"` (the default)
   * enables them only when `NODE_ENV` is `"development"`.
   */
  debug?: DebugCaptureMode;
  /**
   * One or many {@link Interceptor}s handed an {@link InterceptorContext} once
   * auto-configuration has computed the env. Each receives the resolved env, an
   * AppKit lifecycle hook. See `./interceptor`. The tunnel is the primary
   * consumer.
   */
  interceptor?: Interceptor | Interceptor[];
};

const LAKEBASE_PLUGIN = "lakebase";

/**
 * Upper bound on boot-time auto-configuration. It runs as the service principal
 * before any plugin is constructed, so it sits outside AppKit's interceptor
 * chain and inherits no timeout, retry, or telemetry from it. The budget covers
 * the resolver's own worst case (create a project, then wait for its endpoint)
 * plus the Lakebase grants.
 */
const AUTO_CONFIGURE_TIMEOUT_MS = 11 * 60_000;

function usesPlugin<T extends AppKitPlugins>(
  config: CreateAppConfig<T> | undefined,
  name: string,
): boolean {
  return Boolean(config?.plugins?.some((entry) => entry.name === name));
}

/** Plugin names for boot logs (order preserved). */
function pluginNames(config: CreateAppConfig | undefined): string[] {
  return (config?.plugins ?? []).map((entry) => entry.name);
}

/** Resolve the `createApp.debug` policy for one Node environment. */
export function debugCaptureEnabled(
  mode: DebugCaptureMode | undefined,
  nodeEnvironment = process.env.NODE_ENV,
): boolean {
  if (mode === true) return true;
  if (mode === false) return false;
  return nodeEnvironment === "development";
}

/**
 * Run enabled auto-configuration steps without calling AppKit's `createApp`.
 *
 * Lakebase Postgres resolves when {@link CreateAppConfig.autoConfigure} is set
 * explicitly or a native `lakebase`/`database` plugin is listed in
 * `config.plugins`. `signal` cancels the resolution; it is combined with an
 * internal boot timeout either way.
 *
 * @example
 * import { appkit } from "@dbx-tools/appkit";
 *
 * // Populate PGHOST / PGDATABASE / LAKEBASE_ENDPOINT without booting AppKit.
 * await appkit.autoConfigure({ autoConfigure: "env" });
 */
export async function autoConfigure<T extends AppKitPlugins>(
  config?: CreateAppConfig<T>,
  signal?: AbortSignal,
): Promise<LakebaseConnection | undefined> {
  const bundleProfile = applyDefaultProfile();
  const plugins = pluginNames(config);
  const policy = resolveAutoConfigurePolicy(plugins, config?.autoConfigure);
  logger.debug("autoConfigure: start", {
    ...policy,
    plugins,
    timeoutMs: AUTO_CONFIGURE_TIMEOUT_MS,
    callerSignal: Boolean(signal),
  });

  if (!policy.shouldResolve) {
    logger.debug("autoConfigure: skip", { ...policy, plugins });
    logger.info("ready", {
      autoConfigure: policy.mode,
      lakebasePluginPresent: policy.lakebasePluginPresent,
      databasePluginPresent: policy.databasePluginPresent,
      provisioned: false,
      skippedReason: policy.skippedReason,
    });
    return undefined;
  }

  const controller = new AbortController();
  tieAbortSignal(controller, signal);
  tieAbortSignal(controller, AbortSignal.timeout(AUTO_CONFIGURE_TIMEOUT_MS));

  logger.debug("autoConfigure: resolve lakebase", {
    provision: policy.provision,
    mode: policy.mode,
  });
  const provisionTargets = policy.provision
    ? resolveLakebaseProvisionTargets(config?.lakebaseProvisionTargets)
    : [];
  const resolved = await autoConfigureLakebase(provisionTargets, controller.signal, bundleProfile);
  logger.debug("autoConfigure: done", {
    mode: policy.mode,
    lakebasePluginPresent: policy.lakebasePluginPresent,
    databasePluginPresent: policy.databasePluginPresent,
    provisioned: policy.provision,
    ...redactLakebaseConnection(resolved),
  });
  logger.info("ready", {
    autoConfigure: policy.mode,
    lakebasePluginPresent: policy.lakebasePluginPresent,
    databasePluginPresent: policy.databasePluginPresent,
    provisioned: policy.provision,
  });
  return resolved;
}

/**
 * Resolve Lakebase Postgres connection info, write the resolved values to
 * `process.env`, and return the record. Used by {@link autoConfigure}; call
 * {@link applyLakebaseEnv} directly when finer control is needed (a different
 * `autoCreate` policy, or a caller that wants the env without booting AppKit).
 */
async function autoConfigureLakebase(
  provisionTargets: readonly LakebaseProvisionTarget[],
  signal: AbortSignal,
  bundleProfile?: string,
): Promise<LakebaseConnection> {
  logger.debug("autoConfigureLakebase: applyLakebaseEnv");
  const { resolved, user } = await applyLakebaseEnv({ bundleProfile }, signal);
  logger.debug("autoConfigureLakebase: env applied", {
    ...redactLakebaseConnection(resolved),
    user,
    env: {
      LAKEBASE_ENDPOINT: process.env.LAKEBASE_ENDPOINT,
      PGHOST: process.env.PGHOST,
      PGPORT: process.env.PGPORT,
      PGDATABASE: process.env.PGDATABASE,
      PGUSER: process.env.PGUSER,
      PGSSLMODE: process.env.PGSSLMODE,
    },
  });
  logger.info("env updated", { ...redactLakebaseConnection(resolved), user });
  if (provisionTargets.length > 0) {
    logger.debug("autoConfigureLakebase: provisionLakebaseAccess", {
      user,
      targets: provisionTargets,
    });
    await provisionLakebaseAccess(user, provisionTargets, logger);
    logger.debug("autoConfigureLakebase: provisionLakebaseAccess done");
  } else {
    logger.debug("autoConfigureLakebase: skip provision (mode=env)");
  }
  return resolved;
}

function applyDefaultProfile(): string | undefined {
  const configured = process.env.DATABRICKS_CONFIG_PROFILE?.trim();
  const resolved = resolveProfile(configured ? { profile: configured } : {});
  if (!resolved) {
    delete process.env.DATABRICKS_CONFIG_PROFILE;
    return undefined;
  }
  process.env.DATABRICKS_CONFIG_PROFILE = resolved.name;
  return resolved.name;
}

/** Whether `createApp` should inject the default memory-first cache storage. */
function shouldInjectCacheStorage(config: CreateAppConfig | undefined): boolean {
  const cache = config?.cache;
  if (cache?.enabled === false) return false;
  if (cache?.storage) return false;
  return true;
}

function redactLakebaseConnection(resolved: LakebaseConnection): Record<string, unknown> {
  return {
    project: resolved.project,
    branch: resolved.branch,
    endpoint: resolved.endpoint,
    database: resolved.database,
    host: resolved.host,
    port: resolved.port,
    sslMode: resolved.sslMode,
  };
}

/** Build the {@link ResolvedAppEnv} interceptors read, from the auto-config result. */
function resolvedAppEnv(lakebase: LakebaseConnection | undefined): ResolvedAppEnv {
  return {
    ...(lakebase ? { lakebase } : {}),
    ...(process.env.DATABRICKS_HOST ? { databricksHost: process.env.DATABRICKS_HOST } : {}),
  };
}

/** Normalize the `interceptor?: Interceptor | Interceptor[]` option to an array. */
function interceptorList(interceptor: CreateAppConfig["interceptor"]): Interceptor[] {
  if (!interceptor) return [];
  return Array.isArray(interceptor) ? interceptor : [interceptor];
}

/** One timed boot step. Offsets are milliseconds since process start (`performance.now`). */
export interface BootTraceRow {
  step: string;
  startMs: number;
  durationMs: number;
}

/** Recorder for boot steps. Disabled recorders keep no rows and print nothing. */
export interface BootTrace {
  readonly enabled: boolean;
  /** Time an awaited (or synchronous) unit of work and return its result. */
  step<T>(name: string, work: () => T | Promise<T>): Promise<T>;
  /** Start a step whose end is not a single promise; call the returned function to close it. */
  begin(name: string): () => void;
  /** Print the table once. Later calls are no-ops. */
  report(write?: (text: string) => void): void;
  /** Rows recorded so far, ordered by start time. */
  rows(): BootTraceRow[];
}

/**
 * Render boot rows as a fixed-width table ordered by start time. Plain ASCII so
 * it reads the same in any terminal or log collector.
 */
export function formatBootTrace(rows: readonly BootTraceRow[]): string {
  const ordered = [...rows].sort((a, b) => a.startMs - b.startMs);
  const stepWidth = Math.max("step".length, ...ordered.map((row) => row.step.length));
  const fmt = (value: number) => value.toFixed(1).padStart(10);
  const header = `${"step".padEnd(stepWidth)} ${"start ms".padStart(10)} ${"took ms".padStart(10)}`;
  const lines = ordered.map(
    (row) => `${row.step.padEnd(stepWidth)} ${fmt(row.startMs)} ${fmt(row.durationMs)}`,
  );
  return ["boot trace", header, "-".repeat(header.length), ...lines].join("\n");
}

/**
 * Create a recorder. `now` defaults to `performance.now()`, so offsets are from
 * process start and the table shows where boot time went before `createApp`.
 */
export function createBootTrace(
  options: { enabled: boolean; now?: () => number } = { enabled: false },
): BootTrace {
  const now = options.now ?? (() => performance.now());
  const recorded: BootTraceRow[] = [];
  let reported = false;
  const record = (step: string, startMs: number) => {
    const durationMs = now() - startMs;
    if (options.enabled) recorded.push({ step, startMs, durationMs });
  };
  return {
    enabled: options.enabled,
    async step<T>(name: string, work: () => T | Promise<T>): Promise<T> {
      const startMs = now();
      try {
        return await work();
      } finally {
        record(name, startMs);
      }
    },
    begin(name: string) {
      const startMs = now();
      let closed = false;
      return () => {
        if (closed) return;
        closed = true;
        record(name, startMs);
      };
    },
    report(write: (text: string) => void = (text) => console.log(text)) {
      if (!options.enabled || reported || recorded.length === 0) return;
      reported = true;
      write(formatBootTrace(recorded));
    },
    rows: () => [...recorded].sort((a, b) => a.startMs - b.startMs),
  };
}

let sharedBootTrace: BootTrace | undefined;

/**
 * The process-wide boot recorder. Enabled by `DBX_TOOLS_BOOT_TRACE=true` (env or
 * `.env` only, so a boot never spawns the Databricks CLI to read the bundle).
 * Packages that own boot steps record into this same recorder, so one table
 * covers the whole boot.
 */
export function bootTrace(): BootTrace {
  sharedBootTrace ??= createBootTrace({
    enabled: toBoolean(configUtils.text("BOOT_TRACE", { sources: ["env", "dotenv"] })) === true,
  });
  return sharedBootTrace;
}

/**
 * Auto-configuring drop-in for AppKit's `createApp`: same config, same typed
 * plugin-export map, with {@link autoConfigure} run first.
 *
 * When {@link CreateAppConfig.interceptor}s are given, each is invoked with an
 * {@link InterceptorContext} AFTER auto-configuration computes the env and BEFORE
 * AppKit boots - so an interceptor can read the resolved connection, register
 * lifecycle handlers, and start auxiliary work. A hidden {@link lifecycleBridge}
 * plugin is injected so those `onLifecycle` handlers fire on the genuine AppKit
 * events; it has no exports, so the returned {@link AppKitApi} is unchanged.
 *
 * @example
 * import { lakebase, server } from "@databricks/appkit";
 * import { appkit } from "@dbx-tools/appkit";
 *
 * const app = await appkit.createApp({ plugins: [server(), lakebase()] });
 */
export async function createApp<T extends AppKitPlugins>(
  config?: CreateAppConfig<T>,
): Promise<AppKitApi<T>> {
  let lakebaseCredentials: LakebaseCredentialsOptions | undefined;
  if (config?.lakebaseCredentials !== undefined) {
    const parsed = LakebaseCredentialsOptionsSchema.safeParse(config.lakebaseCredentials);
    if (!parsed.success) {
      throw new ConfigurationError(
        "lakebaseCredentials requires a nonempty bearerTokenFile path and no other options.",
      );
    }
    lakebaseCredentials = parsed.data;
    for (const required of [nativeServer(), nativeLakebase()]) {
      const registered = config.plugins?.filter((entry) => entry.name === required.name);
      if (registered?.length !== 1 || registered[0]?.plugin !== required.plugin) {
        throw new ConfigurationError(
          "lakebaseCredentials requires native server() and lakebase() plugins.",
        );
      }
    }
  }
  const boot = bootTrace();
  await boot.step("createApp: configureNativeHttpTelemetry", () =>
    configureNativeHttpTelemetry({ spanHook: stampHttpTraceUser }),
  );
  const plugins = pluginNames(config);
  const interceptors = interceptorList(config?.interceptor);
  logger.debug("createApp: start", {
    plugins,
    pluginCount: plugins.length,
    interceptorCount: interceptors.length,
    autoConfigure: config?.autoConfigure ?? "(default)",
    hasOnPluginsReady: typeof config?.onPluginsReady === "function",
  });

  logger.debug("createApp: autoConfigure");
  const brandContext = await boot.step("createApp: loadBrandContext", () => loadBrandContext());
  logger.debug("createApp: brand context loaded", { name: brandContext.name });
  const lakebase = await boot.step("createApp: autoConfigure", () => autoConfigure(config));
  logger.debug("createApp: autoConfigure returned", {
    lakebase: lakebase ? redactLakebaseConnection(lakebase) : undefined,
  });
  applyConfiguredOtlpEndpoints({ bundleProfile: process.env.DATABRICKS_CONFIG_PROFILE });

  const appConfig = { ...config };
  delete appConfig.autoConfigure;
  delete appConfig.lakebaseProvisionTargets;
  delete appConfig.lakebaseCredentials;
  delete appConfig.debug;
  delete appConfig.interceptor;
  // AppKit awaits plugin setup and `setup:complete`, then this hook, then the
  // server `start()` (listen), then returns. The three spans below split that
  // sequence without patching AppKit.
  const endPluginSetup = boot.begin("appkit: plugin setup + setup:complete");
  let endListen: (() => void) | undefined;
  const onPluginsReady = appConfig.onPluginsReady;
  appConfig.onPluginsReady = async (app) => {
    endPluginSetup();
    await boot.step("appkit: onPluginsReady", async () => {
      const bound = await bindNativeTelemetryProvider();
      logger.debug("createApp: native telemetry provider binding", { bound });
      if (lakebaseCredentials) {
        // The plugin descriptors above establish this native API subset.
        await registerLakebaseCredentials(
          app as unknown as Parameters<typeof registerLakebaseCredentials>[0],
          lakebaseCredentials,
        );
      }
      await onPluginsReady?.(app);
    });
    endListen = boot.begin("appkit: server start (listen)");
  };

  appConfig.client = appConfig.client
    ? createWorkspaceClient(appConfig.client)
    : await boot.step("createApp: createWorkspaceClient", () =>
        createWorkspaceClient({ clientOptions: ServiceContext.getClientOptions() }),
      );

  if (shouldInjectCacheStorage(config)) {
    logger.debug("createApp: inject memory-first cache storage");
    const storage = await boot.step("createApp: cache storage", () =>
      createAppKitCacheStorage({
        cache: config?.cache,
        preferLakebase: Boolean(lakebase) || usesPlugin(config, LAKEBASE_PLUGIN),
      }),
    );
    appConfig.cache = { ...config?.cache, storage };
    logger.debug("createApp: memory-first cache storage ready", {
      persistent: storage.isPersistent(),
    });
  }

  if (!usesPlugin(config, FilesCachePlugin.manifest.name)) {
    appConfig.plugins = [filesCache(), ...(appConfig.plugins ?? [])] as unknown as T;
    logger.debug("createApp: files cache injected");
  }

  appConfig.plugins = [...(appConfig.plugins ?? []), appVite()] as unknown as T;

  if (debugCaptureEnabled(config?.debug) && !usesPlugin(config, DEBUG_CAPTURE_PLUGIN_NAME)) {
    appConfig.plugins = [...(appConfig.plugins ?? []), debugCapture()] as unknown as T;
    logger.debug("createApp: browser debug capture injected", {
      mode: config?.debug ?? "auto",
      nodeEnvironment: process.env.NODE_ENV,
    });
  }

  if (interceptors.length === 0) {
    logger.debug("createApp: no interceptors; delegating to AppKit createApp", {
      plugins: pluginNames(appConfig),
    });
    const result = await bootAppKit(
      boot,
      () => appkitCreateApp<T>(appConfig),
      () => endListen?.(),
    );
    logger.debug("createApp: AppKit createApp returned", {
      exportKeys: Object.keys(result ?? {}),
    });
    return result;
  }

  // Build the context from the computed env, run each interceptor (they register
  // lifecycle handlers + bind processes), then inject the bridge that relays the
  // REAL AppKit lifecycle into `runtime.emitLifecycle` during its `setup()`.
  const env = resolvedAppEnv(lakebase);
  logger.debug("createApp: interceptor context", {
    hasLakebase: Boolean(env.lakebase),
    databricksHost: env.databricksHost,
    interceptorCount: interceptors.length,
  });
  const runtime: InterceptorRuntime = createInterceptorContext(env);
  for (let i = 0; i < interceptors.length; i++) {
    logger.debug("createApp: run interceptor", { index: i, of: interceptors.length });
    await boot.step(`createApp: interceptor[${i}]`, () => interceptors[i]!(runtime.context));
    logger.debug("createApp: interceptor done", { index: i });
  }
  // Append the bridge to the plugins tuple. It is hidden and exports nothing, so
  // the returned map still matches `AppKitApi<T>`; the cast (through `unknown`) is
  // only because appending widens the tuple type beyond `T`.
  appConfig.plugins = [...(appConfig.plugins ?? []), lifecycleBridge({ runtime })] as unknown as T;
  logger.debug("createApp: lifecycle bridge injected; delegating to AppKit createApp", {
    plugins: pluginNames(appConfig),
  });
  const result = await bootAppKit(
    boot,
    () => appkitCreateApp<T>(appConfig),
    () => endListen?.(),
  );
  logger.debug("createApp: AppKit createApp returned", {
    exportKeys: Object.keys(result ?? {}),
  });
  return result;
}

/**
 * Run AppKit's own `createApp` inside the boot trace, then print the table. The
 * listen span is closed here because AppKit returns only after the server starts.
 */
async function bootAppKit<T extends AppKitPlugins>(
  boot: BootTrace,
  runAppKit: () => Promise<AppKitApi<T>>,
  closeListen: () => void,
): Promise<AppKitApi<T>> {
  const result = await boot.step("appkit: createApp total", runAppKit);
  closeListen();
  boot.report();
  return result;
}

/**
 * The AppKit per-request execution context returned by `getExecutionContext()`
 * - the OBO-scoped workspace client plus the surrounding request metadata.
 * Derived from AppKit's own return type so it tracks the installed version, and
 * re-exported here so add-on packages can type a context parameter without each
 * re-deriving the same `ReturnType<typeof getExecutionContext>` inline.
 */
export type ExecutionContextLike = ReturnType<typeof getExecutionContext>;

/**
 * The auth-scoped Databricks workspace client carried on an
 * `ExecutionContextLike` (`getExecutionContext().client`). Typed structurally
 * off AppKit so consumers don't take a direct `@databricks/sdk-experimental`
 * dependency - the dep flows in transitively through `@databricks/appkit`.
 */
export type WorkspaceClientLike = ExecutionContextLike["client"];

/**
 * The current AppKit execution context, or `undefined` when AppKit isn't
 * initialized (outside a request scope). Swallows AppKit's
 * {@link InitializationError}; any other error propagates.
 *
 * @example
 * import { appkit } from "@dbx-tools/appkit";
 * import { createWorkspaceClient } from "@dbx-tools/appkit";
 *
 * // OBO-scoped inside a request, service principal from a CLI or script.
 * const client = appkit.tryGetExecutionContext()?.client ?? createWorkspaceClient();
 */
export function tryGetExecutionContext(): ExecutionContextLike | undefined {
  try {
    const ctx = getExecutionContext();
    if (ctx?.client) {
      return ctx;
    }
  } catch (error) {
    if (!(error instanceof InitializationError)) {
      throw error;
    }
  }
  return undefined;
}

/**
 * Initialize a bare AppKit app (no plugins) when none is running yet.
 *
 * @example
 * import { appkit } from "@dbx-tools/appkit";
 *
 * await appkit.ensureInitialized();
 * const client = appkit.tryGetExecutionContext()?.client;
 */
export async function ensureInitialized(): Promise<void> {
  if (tryGetExecutionContext()) {
    logger.debug("ensureInitialized: already initialized");
    return;
  }
  logger.debug("ensureInitialized: booting bare AppKit app");
  await createApp({ plugins: [], autoConfigure: false });
  logger.debug("ensureInitialized: bare AppKit initialization complete");
}
