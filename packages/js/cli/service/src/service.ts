/**
 * Install, start, stop, and inspect a system-tray user service.
 *
 * This module owns current-user service compilation and lifecycle across
 * consuming CLIs. Reuse {@link CliService} rather than adding product-specific
 * installers, uv Python environments, startup registration, runtime
 * directories, or control sockets.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  type BinContext,
  ensure,
  executableOnPath,
  relativePathWithin,
  withFileLock,
} from "@dbx-tools/core";
import { sleep } from "@dbx-tools/shared-core";
import { z } from "zod";
import { compileWithBun } from "./_compile.ts";
import { readServiceDefinition, writeServiceDefinition } from "./_config.ts";
import { requestServiceControl, ServiceControlResponseSchema } from "./_control.ts";
import {
  compiledServicePackageDefine,
  resolveServicePackage,
  type ServicePackage,
} from "./_package.ts";
import {
  defaultRuntimeContext,
  resolveServicePaths,
  type ServiceRuntimeContext,
} from "./_paths.ts";
import {
  externalRuntimePackages,
  installServicePythonPackage,
  installServiceRuntime,
} from "./_runtime.ts";
import {
  installStartup,
  removeStartup,
  startStartup,
  stopStartup,
  type ServiceLaunch,
} from "./_startup.ts";
import {
  CliServiceDefinitionSchema,
  type CliServiceCommand,
  type CliServiceDefinition,
  type CliServiceMenuItem,
  WAIT_FOR_AUTH_DEFAULT,
} from "./definition.ts";
import {
  CliServiceInstallationSchema,
  CliServiceInstallOptionsSchema,
  CliServiceReinstallOptionsSchema,
  type CliServiceInstallation,
  type CliServiceInstallOptions,
  type CliServiceReinstallOptions,
} from "./installation.ts";

const DEFAULT_START_TIMEOUT_MILLISECONDS = 15_000;
const DEFAULT_STOP_TIMEOUT_MILLISECONDS = 10_000;
const POLL_INTERVAL_MILLISECONDS = 100;

/** Compile one TypeScript or JavaScript entrypoint into a standalone executable. */
export type CliServiceCompiler = (
  entrypoint: Parameters<typeof compileWithBun>[1],
  output: Parameters<typeof compileWithBun>[2],
  workingDirectory: Parameters<typeof compileWithBun>[3],
  external?: Parameters<typeof compileWithBun>[4],
  define?: Parameters<typeof compileWithBun>[6],
  stub?: Parameters<typeof compileWithBun>[7],
) => ReturnType<typeof compileWithBun>;

/** Install one service's exact external runtime dependencies into the dbx-tools home. */
export type CliServiceRuntimeInstaller = typeof installServiceRuntime;

/** Install a Python package into a service-owned uv environment. */
export type CliServicePythonInstaller = typeof installServicePythonPackage;

/** Host runtime overrides for tests, embedded distributions, and nonstandard homes. */
export interface CliServiceRuntimeOptions extends Partial<ServiceRuntimeContext> {
  /** Shared dbx-tools home containing installed service binaries. */
  readonly globalHomeDirectory?: string;
  /** Package-provided Bun executable override. */
  readonly bunExecutable?: string;
  /** uv executable used for managed Python package environments. */
  readonly uvExecutable?: string;
  /** Standalone compiler override. */
  readonly compile?: CliServiceCompiler;
  /** External runtime dependency installer override. */
  readonly installRuntime?: CliServiceRuntimeInstaller;
  /** Python package installer override. */
  readonly installPython?: CliServicePythonInstaller;
  /** System-tray host source entrypoint override. */
  readonly hostEntrypoint?: string;
  /** systray2 native executable override. */
  readonly trayExecutable?: string;
}

export const CliServiceStatusSchema = ServiceControlResponseSchema.unwrap()
  .partial({ pid: true })
  .extend({
    installed: z.boolean().describe("Whether the serialized service definition exists."),
    running: z.boolean().describe("Whether the tray host answered its local control socket."),
  })
  .readonly()
  .describe("Current installation and process state for a system-tray service.");

/** Current installation and process state for a system-tray service. */
export type CliServiceStatus = z.infer<typeof CliServiceStatusSchema>;

/** Lifecycle contract consumed by CLI command builders. */
export type CliServiceLifecycle = Pick<
  CliService,
  "install" | "reinstall" | "start" | "stop" | "restart" | "logPath" | "uninstall" | "status"
>;

/** Cross-platform lifecycle manager for one system-tray user service. */
export class CliService {
  readonly definition: CliServiceDefinition;

  private readonly runtime: ServiceRuntimeContext;
  private readonly globalHomeDirectory: string;
  private readonly bunExecutable: string;
  private readonly uvExecutable: string;
  private readonly compiler: CliServiceCompiler;
  private readonly runtimeInstaller: CliServiceRuntimeInstaller;
  private readonly pythonInstaller: CliServicePythonInstaller;
  private readonly hostEntrypoint: string;
  private readonly trayExecutable: string;

  /**
   * Create a lifecycle manager from a serializable definition.
   *
   * @param definition Product-owned service metadata, process, and menu.
   * @param options Host runtime overrides.
   */
  constructor(definition: CliServiceDefinition, options: CliServiceRuntimeOptions = {}) {
    this.definition = CliServiceDefinitionSchema.parse(definition);
    const defaults = defaultRuntimeContext();
    this.runtime = {
      platform: options.platform ?? defaults.platform,
      environment: options.environment ?? defaults.environment,
      homeDirectory: options.homeDirectory ?? defaults.homeDirectory,
      temporaryDirectory: options.temporaryDirectory ?? defaults.temporaryDirectory,
      userId: options.userId ?? defaults.userId,
    };
    this.globalHomeDirectory =
      options.globalHomeDirectory ?? join(this.runtime.homeDirectory, ".dbx-tools");
    this.bunExecutable = options.bunExecutable ?? resolveBunExecutable();
    this.uvExecutable = options.uvExecutable ?? "uv";
    this.compiler =
      options.compile ??
      ((entrypoint, output, workingDirectory, external, define, stub) =>
        compileWithBun(
          this.bunExecutable,
          entrypoint,
          output,
          workingDirectory,
          external,
          undefined,
          define,
          stub,
        ));
    this.runtimeInstaller = options.installRuntime ?? installServiceRuntime;
    this.pythonInstaller = options.installPython ?? installServicePythonPackage;
    this.hostEntrypoint = options.hostEntrypoint ?? resolveHostEntrypoint();
    this.trayExecutable = options.trayExecutable ?? resolveTrayExecutable(this.runtime.platform);
  }

  /** Install the login entry and optionally start the service. */
  async install(options: CliServiceInstallOptions = {}): Promise<void> {
    const paths = resolveServicePaths(this.definition, this.runtime);
    await withFileLock(["cli-service-install", paths.directory], () =>
      this.installLocked(paths, options),
    );
  }

  /** Rebuild the installed service with its saved inputs and the current package version. */
  async reinstall(options: CliServiceReinstallOptions = {}): Promise<void> {
    const overrides = Object.fromEntries(
      Object.entries(CliServiceReinstallOptionsSchema.parse(options)).filter(
        ([, value]) => value !== undefined,
      ),
    );
    const paths = resolveServicePaths(this.definition, this.runtime);
    await withFileLock(["cli-service-install", paths.directory], async () => {
      if (!existsSync(paths.configFile)) {
        throw new Error(`${this.definition.name} is not installed; run service install first`);
      }
      const { installation } = await readServiceDefinition(paths.configFile);
      if (!installation) {
        throw new Error(
          `${this.definition.name} has no saved install receipt; run service install once with the original options before using service reinstall`,
        );
      }
      if (
        installation.definition.id !== this.definition.id ||
        installation.definition.packageName !== this.definition.packageName
      ) {
        throw new Error("Saved install receipt does not belong to this service");
      }
      const owner = resolveServicePackage(this.definition.packageName);
      const rebased = rebaseServiceDefinition(installation, owner);
      // The auth preflight entrypoint belongs to this library, not the owning package, so a
      // saved path goes stale when the library moves it. Keep the saved arguments and take the
      // entrypoint from the current definition.
      const currentAuth = this.definition.authCommand;
      const definition =
        rebased.authCommand && currentAuth?.entrypoint
          ? {
              ...rebased,
              authCommand: { ...rebased.authCommand, entrypoint: currentAuth.entrypoint },
            }
          : rebased;
      await this.installLocked(paths, { ...installation.options, ...overrides }, definition);
    });
  }

  private async installLocked(
    paths: ReturnType<typeof resolveServicePaths>,
    options: CliServiceInstallOptions,
    definition = this.definition,
  ): Promise<void> {
    definition = normalizeServiceDefinition(definition);
    options = CliServiceInstallOptionsSchema.parse({
      ...options,
      waitForAuth: options.waitForAuth ?? definition.waitForAuth,
      ...(options.pythonProject ? { pythonProject: resolve(options.pythonProject) } : {}),
    });
    if (options.pythonProject && !definition.pythonPackage) {
      throw new Error(`${definition.name} does not define a Python package`);
    }
    const previous = existsSync(paths.configFile)
      ? await readServiceDefinition(paths.configFile)
      : undefined;
    const owner = resolveServicePackage(definition.packageName);
    const installation = CliServiceInstallationSchema.parse({
      schemaVersion: 1,
      definition,
      options,
      packageDirectory: owner.directory,
    });
    const dependencies = owner.dependencies();
    const external = new Set(externalRuntimePackages(dependencies));
    await this.runtimeInstaller(
      this.bunExecutable,
      this.globalHomeDirectory,
      Object.fromEntries(Object.entries(dependencies).filter(([name]) => external.has(name))),
      definition.id,
      owner.overrides(),
    );
    const version = definition.version ?? owner.version;
    const artifactId = `${safeToken(version)}-${randomUUID()}`;
    const artifactDirectory = join(paths.directory, "versions", artifactId);
    const artifactBinDirectory = join(
      this.globalHomeDirectory,
      "bin",
      "services",
      this.binaryName(definition, "service"),
      "versions",
      artifactId,
    );
    const installedDefinition = await this.installDefinition(
      owner,
      artifactDirectory,
      artifactBinDirectory,
      options,
      definition,
    );
    const host = await this.ensureCompiledBinary(
      this.binaryName(installedDefinition, "service"),
      this.hostEntrypoint,
      resolve(dirname(this.hostEntrypoint), ".."),
      [],
      artifactBinDirectory,
    );
    await this.ensureTrayBinary(artifactBinDirectory);
    await this.stop();
    const installed = { ...installedDefinition, hostExecutable: host.path };
    // Keep the previous recipe until startup succeeds; failed builds never replace it.
    await writeServiceDefinition(paths.configFile, {
      ...installed,
      installation: previous?.installation,
    });
    await installStartup(installed, paths, this.runtime, this.launch(host.path, paths.configFile));
    if (options.start ?? true) await this.start();
    await writeServiceDefinition(paths.configFile, { ...installed, installation });
    await Promise.all([
      removeOtherArtifacts(dirname(artifactDirectory), artifactId),
      removeOtherArtifacts(dirname(artifactBinDirectory), artifactId),
      rm(join(paths.directory, "python"), { recursive: true, force: true }),
    ]);
  }

  /** Start the installed service when it is not already running. */
  async start(): Promise<void> {
    const paths = resolveServicePaths(this.definition, this.runtime);
    if (!(await this.status()).installed) {
      throw new Error(`${this.definition.name} is not installed`);
    }
    if ((await requestServiceControl(paths.controlAddress, "status")) !== undefined) return;

    const installedDefinition = await readServiceDefinition(paths.configFile);
    const launch = this.launch(
      installedDefinition.hostExecutable ??
        this.binaryContext(this.binaryName(installedDefinition, "service")).path,
      paths.configFile,
    );
    const { child } = await startStartup(installedDefinition, paths, this.runtime, launch);
    const started = waitForState(
      async () => (await requestServiceControl(paths.controlAddress, "status")) !== undefined,
      true,
      DEFAULT_START_TIMEOUT_MILLISECONDS,
      `${this.definition.name} did not start`,
    );
    if (!child) {
      await started;
      return;
    }
    await Promise.race([
      started,
      new Promise<never>((_resolve, reject) => {
        void child.once("error", reject);
        void child.once("exit", (code, signal) => {
          reject(
            new Error(
              `${this.definition.name} host exited before startup (${signal ?? String(code)})`,
            ),
          );
        });
      }),
    ]);
  }

  /** Stop the running tray host and its managed child process. */
  async stop(): Promise<void> {
    const paths = resolveServicePaths(this.definition, this.runtime);
    const response = await requestServiceControl(paths.controlAddress, "stop");
    if (!response) {
      await stopStartup(this.definition, this.runtime);
      return;
    }
    await waitForState(
      async () => (await requestServiceControl(paths.controlAddress, "status")) !== undefined,
      false,
      DEFAULT_STOP_TIMEOUT_MILLISECONDS,
      `${this.definition.name} did not stop`,
    );
  }

  /** Stop and start the installed service. */
  async restart(): Promise<void> {
    await this.stop();
    await this.start();
  }

  /** Return the managed service process log path. */
  logPath(): string {
    return resolveServicePaths(this.definition, this.runtime).processLog;
  }

  /** Stop the service and remove its login entry and package-owned state. */
  async uninstall(): Promise<void> {
    const paths = resolveServicePaths(this.definition, this.runtime);
    await this.stop();
    await removeStartup(this.definition, paths, this.runtime);
    await rm(paths.directory, { recursive: true, force: true });
  }

  /** Read the current installation and process state. */
  async status(): Promise<CliServiceStatus> {
    const paths = resolveServicePaths(this.definition, this.runtime);
    const installed = existsSync(paths.configFile);
    const response = await requestServiceControl(paths.controlAddress, "status");
    return CliServiceStatusSchema.parse({
      installed,
      running: response !== undefined,
      ...(response
        ? {
            pid: response.pid,
            ...(response.servicePid ? { servicePid: response.servicePid } : {}),
          }
        : {}),
    });
  }

  private launch(executable: string, configFile: string): ServiceLaunch {
    return {
      executable,
      arguments: ["--service-config", configFile],
    };
  }

  private async installDefinition(
    owner: ServicePackage,
    artifactDirectory: string,
    artifactBinDirectory: string,
    options: CliServiceInstallOptions,
    source: CliServiceDefinition,
  ): Promise<CliServiceDefinition> {
    const definition = CliServiceDefinitionSchema.parse({
      ...source,
      version: source.version ?? owner.version,
      waitForAuth: options.waitForAuth ?? source.waitForAuth ?? WAIT_FOR_AUTH_DEFAULT,
    });
    if (!definition.version) throw new Error(`${definition.name} has no installable version`);
    const pythonPackage = definition.pythonPackage
      ? {
          ...definition.pythonPackage,
          version: definition.pythonPackage.version ?? definition.version,
        }
      : undefined;
    const pythonEnvironment: Record<string, string> = {};
    if (pythonPackage) {
      const primarySpecifier = options.pythonProject
        ? _localPythonSpecifier(options.pythonProject, pythonPackage.name)
        : `${pythonPackage.name}==${pythonPackage.version}`;
      pythonEnvironment.PYTHON = await this.pythonInstaller(
        this.uvExecutable,
        join(artifactDirectory, "python"),
        [primarySpecifier, ...pythonPackage.dependencies],
        pythonPackage.python,
        this.runtime.platform,
        options.offline ?? false,
      );
    }
    const command = definition.command
      ? await this.installCommand(
          definition,
          owner,
          definition.command,
          "command",
          pythonEnvironment,
          artifactBinDirectory,
        )
      : undefined;
    if (definition.waitForAuth === "true" && !definition.authCommand) {
      throw new Error(`${definition.name} does not provide an authentication preflight`);
    }
    const authCommand =
      definition.waitForAuth !== "false" && definition.authCommand
        ? await this.installCommand(
            definition,
            owner,
            definition.authCommand,
            "auth",
            pythonEnvironment,
            artifactBinDirectory,
          )
        : undefined;
    const menu: CliServiceMenuItem[] = [];
    for (const [index, item] of (definition.menu ?? []).entries()) {
      menu.push(
        item.type === "command"
          ? {
              ...item,
              command: await this.installCommand(
                definition,
                owner,
                item.command,
                `menu-${index + 1}`,
                pythonEnvironment,
                artifactBinDirectory,
              ),
            }
          : item,
      );
    }
    return CliServiceDefinitionSchema.parse({
      ...definition,
      ...(pythonPackage ? { pythonPackage } : {}),
      authCommand,
      ...(command ? { command } : {}),
      ...(menu.length > 0 ? { menu } : {}),
    });
  }

  private async installCommand(
    definition: CliServiceDefinition,
    owner: ServicePackage,
    command: CliServiceCommand,
    purpose: string,
    runtimeEnvironment: Readonly<Record<string, string>>,
    artifactBinDirectory: string,
  ): Promise<CliServiceCommand> {
    const environment = {
      ...this.inheritedEnvironment(),
      ...command.environment,
      ...runtimeEnvironment,
    };
    if (command.executable) {
      return {
        ...command,
        ...(Object.keys(environment).length > 0 ? { environment } : {}),
      };
    }
    const entrypoint = command.entrypoint ?? owner.bin(command.binName);
    const installed = await this.ensureCompiledBinary(
      this.binaryName(definition, purpose),
      resolve(entrypoint),
      owner.directory,
      externalRuntimePackages(owner.dependencies()),
      artifactBinDirectory,
      compiledServicePackageDefine(owner),
      owner.absentOptionalPeers(),
    );
    return {
      executable: installed.path,
      ...(command.arguments ? { arguments: command.arguments } : {}),
      ...(Object.keys(environment).length > 0 ? { environment } : {}),
      cwd: command.cwd ?? this.globalHomeDirectory,
    };
  }

  /**
   * Installer PATH persisted into every service command.
   *
   * launchd starts login agents with `/usr/bin:/bin:/usr/sbin:/sbin`, and
   * desktop autostart sessions often omit shell-profile additions, so tools
   * such as the Databricks CLI or uv resolve at install time but not at
   * launch. Windows startup entries inherit the full user environment and use
   * case-insensitive `Path`, so a second copy would only add ambiguity there.
   */
  private inheritedEnvironment(): Record<string, string> {
    if (this.runtime.platform === "win32") return {};
    const path = this.runtime.environment.PATH;
    return path ? { PATH: path } : {};
  }

  private async ensureCompiledBinary(
    name: string,
    entrypoint: string,
    workingDirectory: string,
    external: readonly string[] = [],
    binDirectory?: string,
    define?: Readonly<Record<string, string>>,
    stub: readonly string[] = [],
  ): Promise<BinContext> {
    return ensure(
      name,
      async ({ tempDir }) => {
        const output = join(tempDir, executableName(name, this.runtime.platform));
        await this.compiler(entrypoint, output, workingDirectory, external, define, stub);
        return pathToFileURL(output).href;
      },
      {
        destination: this.binaryContext(name, binDirectory),
        skipVersionCheck: true,
      },
    );
  }

  private async ensureTrayBinary(artifactBinDirectory: string): Promise<BinContext> {
    const name = trayExecutableName(this.runtime.platform);
    const binDir = join(artifactBinDirectory, "traybin");
    return ensure(name, pathToFileURL(this.trayExecutable).href, {
      destination: {
        root: this.globalHomeDirectory,
        binDir,
        path: join(binDir, name),
      },
      skipVersionCheck: true,
    });
  }

  private binaryContext(name: string, directory?: string): BinContext {
    const binDir = directory ?? join(this.globalHomeDirectory, "bin");
    return {
      root: this.globalHomeDirectory,
      binDir,
      path: join(binDir, executableName(name, this.runtime.platform)),
    };
  }

  private binaryName(definition: CliServiceDefinition, purpose: string): string {
    const name = safeToken(definition.name.toLowerCase()).replace(/[._]+/g, "-");
    return purpose === "service" ? name : `${name}-${purpose}`;
  }
}

function mapServiceCommands(
  definition: CliServiceDefinition,
  transform: (command: CliServiceCommand) => CliServiceCommand,
): CliServiceDefinition {
  return CliServiceDefinitionSchema.parse({
    ...definition,
    command: definition.command ? transform(definition.command) : undefined,
    authCommand: definition.authCommand ? transform(definition.authCommand) : undefined,
    menu: definition.menu?.map((item) =>
      item.type === "command" ? { ...item, command: transform(item.command) } : item,
    ),
  });
}

function normalizeServiceDefinition(definition: CliServiceDefinition): CliServiceDefinition {
  return mapServiceCommands(
    {
      ...definition,
      ...(definition.dataDirectory ? { dataDirectory: resolve(definition.dataDirectory) } : {}),
    },
    (command) => ({
      ...command,
      ...(command.entrypoint ? { entrypoint: resolve(command.entrypoint) } : {}),
      ...(command.executable && !isAbsolute(command.executable) && command.executable.includes(sep)
        ? { executable: resolve(command.cwd ?? process.cwd(), command.executable) }
        : {}),
      ...(command.cwd ? { cwd: resolve(command.cwd) } : {}),
    }),
  );
}

function rebaseServiceDefinition(
  installation: CliServiceInstallation,
  owner: ServicePackage,
): CliServiceDefinition {
  const rebasePath = (path: string): string => {
    if (!isAbsolute(path)) return path;
    const withinPackage = relativePathWithin(installation.packageDirectory, path);
    return withinPackage === undefined ? path : resolve(owner.directory, withinPackage);
  };
  return mapServiceCommands({ ...installation.definition, version: owner.version }, (command) => ({
    ...command,
    ...(command.entrypoint ? { entrypoint: rebasePath(command.entrypoint) } : {}),
    ...(command.executable ? { executable: rebasePath(command.executable) } : {}),
    ...(command.cwd ? { cwd: rebasePath(command.cwd) } : {}),
  }));
}

async function removeOtherArtifacts(directory: string, current: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  await Promise.all(
    entries
      .filter((entry) => entry.name !== current)
      .map((entry) => rm(join(directory, entry.name), { recursive: true, force: true })),
  );
}

/** Preserve a package's extras while replacing its registry name with a local project path. */
function _localPythonSpecifier(project: string, packageName: string): string {
  const directory = resolve(project);
  if (!existsSync(join(directory, "pyproject.toml"))) {
    throw new Error(`Local Python project has no pyproject.toml: ${directory}`);
  }
  const extras = /(\[[^\]]+\])$/.exec(packageName)?.[1] ?? "";
  return `${directory}${extras}`;
}

function resolveHostEntrypoint(): string {
  const current = fileURLToPath(import.meta.url);
  const source =
    extname(current) === ".ts"
      ? join(dirname(current), "_host.ts")
      : resolve(dirname(current), "..", "..", "src", "_host.ts");
  if (existsSync(source)) return source;
  throw new Error(`could not resolve cli-service host source: ${source}`);
}

function resolveBunExecutable(): string {
  if (process.versions.bun) return process.execPath;
  const ambient = executableOnPath("bun");
  if (ambient) return ambient;
  try {
    return createRequire(import.meta.url).resolve("bun/bin/bun.exe");
  } catch {
    throw new Error(
      "Bun is required to compile CLI services. Install Bun on PATH or add the optional bun package.",
    );
  }
}

function trayExecutableName(platform: NodeJS.Platform): string {
  if (platform === "darwin") return "tray_darwin_release";
  if (platform === "linux") return "tray_linux_release";
  if (platform === "win32") return "tray_windows_release.exe";
  throw new Error(`systray2 does not support ${platform}`);
}

function resolveTrayExecutable(platform: NodeJS.Platform): string {
  const manifest = createRequire(import.meta.url).resolve("systray2/package.json");
  return join(dirname(manifest), "traybin", trayExecutableName(platform));
}

function executableName(name: string, platform: NodeJS.Platform): string {
  return platform === "win32" ? `${name}.exe` : name;
}

function safeToken(value: string): string {
  const token = value.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "");
  if (!token) throw new TypeError(`invalid binary version: ${value}`);
  return token;
}

async function waitForState(
  read: () => Promise<boolean>,
  expected: boolean,
  timeoutMilliseconds: number,
  message: string,
): Promise<void> {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    if ((await read()) === expected) return;
    await sleep(POLL_INTERVAL_MILLISECONDS);
  }
  throw new Error(message);
}
