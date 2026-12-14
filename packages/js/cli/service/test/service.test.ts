import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";

import { readServiceDefinition, writeServiceDefinition } from "../src/_config.ts";
import { resolveServicePackage } from "../src/_package.ts";
import {
  CliServiceInstallationSchema,
  CliServiceReinstallOptionsSchema,
} from "../src/installation.ts";
import { CliService, type CliServiceRuntimeOptions } from "../src/service.ts";

describe("CLI service lifecycle", () => {
  it("installs and uninstalls package-owned state without starting", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-"));
    const dataDirectory = join(root, "data");
    const globalHomeDirectory = join(root, ".dbx-tools");
    const hostEntrypoint = join(root, "service-host.ts");
    const authEntrypoint = join(root, "auth.ts");
    const commandEntrypoint = join(root, "gateway.ts");
    const trayExecutable = join(root, "tray_linux_release");
    await writeFile(hostEntrypoint, "");
    await writeFile(authEntrypoint, "");
    await writeFile(commandEntrypoint, "");
    await writeFile(trayExecutable, "#!/bin/sh\nexit 0\n");
    await chmod(trayExecutable, 0o755);
    await mkdir(join(globalHomeDirectory, "bin"), { recursive: true });
    await writeFile(join(globalHomeDirectory, "bin", "example-gateway"), "legacy host");
    await writeFile(join(globalHomeDirectory, "bin", "example-gateway-command"), "legacy command");
    const compiled: string[] = [];
    const pythonInstalls: unknown[] = [];
    const service = new CliService(
      {
        id: "com.example.gateway",
        name: "Example Gateway",
        packageName: "@dbx-tools/cli-service",
        version: "1.2.3",
        icon: join(root, "icon.png"),
        dataDirectory,
        pythonPackage: {
          name: "example-runtime[dev]",
          python: "3.12",
          dependencies: ["companion-runtime==4.5.6"],
        },
        waitForAuth: "auto",
        authCommand: {
          entrypoint: authEntrypoint,
        },
        command: {
          entrypoint: commandEntrypoint,
          arguments: ["--port", "4401"],
        },
      },
      {
        platform: "linux",
        homeDirectory: root,
        temporaryDirectory: root,
        environment: { XDG_CONFIG_HOME: join(root, "config") },
        globalHomeDirectory,
        bunExecutable: "/opt/bun",
        uvExecutable: "/opt/uv",
        hostEntrypoint,
        trayExecutable,
        async compile(entrypoint, output) {
          compiled.push(entrypoint);
          await writeFile(output, "#!/bin/sh\nexit 0\n");
          await chmod(output, 0o755);
        },
        async installRuntime() {},
        async installPython(uv, directory, packageSpecifiers, python, platform, offline) {
          pythonInstalls.push({ uv, directory, packageSpecifiers, python, platform, offline });
          return join(directory, "bin/python");
        },
      },
    );

    assert.deepEqual(await service.status(), { installed: false, running: false });
    await service.install({ start: false });

    assert.equal(service.logPath(), join(dataDirectory, "service.log"));
    assert.deepEqual(await service.status(), { installed: true, running: false });
    const configuration = JSON.parse(
      await readFile(join(dataDirectory, "service.json"), "utf8"),
    ) as {
      id: string;
      hostExecutable: string;
      pythonPackage: { name: string; version: string; python: string; dependencies: string[] };
      waitForAuth: string;
      authCommand: { executable: string; entrypoint?: string };
      command: { executable: string; entrypoint?: string; environment: Record<string, string> };
    };
    assert.equal(configuration.id, "com.example.gateway");
    assert.deepEqual(configuration.pythonPackage, {
      name: "example-runtime[dev]",
      version: "1.2.3",
      python: "3.12",
      dependencies: ["companion-runtime==4.5.6"],
    });
    assert.equal(configuration.command.entrypoint, undefined);
    assert.equal(configuration.waitForAuth, "auto");
    assert.equal(configuration.authCommand.entrypoint, undefined);
    const artifactId = configuration.command.executable.split("/").at(-2)!;
    assert.match(artifactId, /^1\.2\.3-[0-9a-f-]{36}$/);
    assert.equal(
      configuration.command.executable,
      join(
        globalHomeDirectory,
        "bin",
        "services",
        "example-gateway",
        "versions",
        artifactId,
        "example-gateway-command",
      ),
    );
    assert.equal(
      configuration.authCommand.executable,
      join(
        globalHomeDirectory,
        "bin",
        "services",
        "example-gateway",
        "versions",
        artifactId,
        "example-gateway-auth",
      ),
    );
    assert.equal(
      configuration.hostExecutable,
      join(
        globalHomeDirectory,
        "bin",
        "services",
        "example-gateway",
        "versions",
        artifactId,
        "example-gateway",
      ),
    );
    assert.equal(
      configuration.command.environment.PYTHON,
      join(dataDirectory, "versions", artifactId, "python/bin/python"),
    );
    assert.deepEqual(pythonInstalls, [
      {
        uv: "/opt/uv",
        directory: join(dataDirectory, "versions", artifactId, "python"),
        packageSpecifiers: ["example-runtime[dev]==1.2.3", "companion-runtime==4.5.6"],
        python: "3.12",
        platform: "linux",
        offline: false,
      },
    ]);
    assert.deepEqual(compiled, [commandEntrypoint, authEntrypoint, hostEntrypoint]);
    const startup = await readFile(
      join(root, "config", "autostart", "com.example.gateway.desktop"),
      "utf8",
    );
    assert.match(startup, /example-gateway/);
    await stat(join(dirname(configuration.hostExecutable), "traybin", "tray_linux_release"));

    const pythonProject = join(root, "python-project");
    await mkdir(pythonProject);
    await writeFile(join(pythonProject, "pyproject.toml"), "");
    await service.install({ start: false, pythonProject, offline: true });

    const updatedConfiguration = JSON.parse(
      await readFile(join(dataDirectory, "service.json"), "utf8"),
    ) as { command: { executable: string } };
    const updatedArtifactId = updatedConfiguration.command.executable.split("/").at(-2)!;
    assert.notEqual(updatedArtifactId, artifactId);
    await assert.rejects(() => stat(dirname(configuration.command.executable)), {
      code: "ENOENT",
    });

    assert.deepEqual(pythonInstalls[1], {
      uv: "/opt/uv",
      directory: join(dataDirectory, "versions", updatedArtifactId, "python"),
      packageSpecifiers: [`${pythonProject}[dev]`, "companion-runtime==4.5.6"],
      python: "3.12",
      platform: "linux",
      offline: true,
    });

    await service.uninstall();

    await assert.rejects(() => stat(dataDirectory), { code: "ENOENT" });
    await stat(join(globalHomeDirectory, "bin", "example-gateway"));
    await assert.rejects(
      () => stat(join(root, "config", "autostart", "com.example.gateway.desktop")),
      { code: "ENOENT" },
    );
  });

  it("persists the installer PATH into every service command", async () => {
    const configuration = await installWithPath("linux", "/opt/homebrew/bin:/usr/bin", {
      PATH: "/explicit/bin",
    });

    assert.equal(configuration.command.environment?.PATH, "/opt/homebrew/bin:/usr/bin");
    assert.equal(configuration.authCommand.environment?.PATH, "/explicit/bin");
  });

  it("leaves the inherited Windows Path untouched", async () => {
    const configuration = await installWithPath("win32", "C:\\Tools");

    assert.equal(configuration.command.environment?.PATH, undefined);
    assert.equal(configuration.authCommand.environment?.PATH, undefined);
  });

  it("requires an authentication preflight when explicitly enabled", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-"));
    const service = new CliService(
      {
        id: "com.example.gateway",
        name: "Example Gateway",
        packageName: "@dbx-tools/cli-service",
        version: "1.2.3",
        icon: join(root, "icon.png"),
      },
      {
        platform: "linux",
        homeDirectory: root,
        temporaryDirectory: root,
        environment: { XDG_CONFIG_HOME: join(root, "config") },
        globalHomeDirectory: join(root, ".dbx-tools"),
        hostEntrypoint: join(root, "service-host.ts"),
        trayExecutable: join(root, "tray_linux_release"),
        async compile() {},
        async installRuntime() {},
      },
    );

    await assert.rejects(
      () => service.install({ start: false, waitForAuth: "true" }),
      /does not provide an authentication preflight/,
    );
  });

  it("saves original rebuild inputs without generated executables or ambient secrets", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({
      start: false,
      pythonProject: fixture.pythonProject,
      offline: true,
    });

    const configuration = await readServiceDefinition(fixture.configFile);
    const receipt = configuration.installation!;
    assert.deepEqual(receipt.definition, fixture.service.definition);
    assert.deepEqual(receipt.options, {
      start: false,
      pythonProject: fixture.pythonProject,
      offline: true,
      waitForAuth: "auto",
    });
    assert.equal(receipt.definition.command?.entrypoint, fixture.commandEntrypoint);
    assert.equal(receipt.definition.command?.executable, undefined);
    assert.equal(receipt.definition.command?.environment?.PATH, undefined);
    assert.equal(JSON.stringify(receipt).includes("ambient-secret"), false);
    assert.equal((await stat(fixture.configFile)).mode & 0o777, 0o600);
  });

  it("rebuilds the current package with saved arguments, environment, menu, and Python options", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({
      start: false,
      pythonProject: fixture.pythonProject,
      offline: true,
    });
    const original = await readServiceDefinition(fixture.configFile);
    const userData = join(fixture.dataDirectory, "user-data.txt");
    await writeFile(userData, "keep");
    await writeFile(fixture.service.logPath(), "keep logs");
    fixture.compiled.length = 0;
    const defaultService = new CliService(
      { ...fixture.service.definition, command: { arguments: ["different defaults"] } },
      fixture.runtime,
    );

    await defaultService.reinstall();

    const updated = await readServiceDefinition(fixture.configFile);
    assert.equal(
      updated.version,
      resolveServicePackage(fixture.service.definition.packageName).version,
    );
    assert.notEqual(updated.hostExecutable, original.hostExecutable);
    assert.notEqual(updated.command?.executable, original.command?.executable);
    assert.deepEqual(updated.command?.arguments, original.command?.arguments);
    assert.deepEqual(
      updated.command?.environment,
      original.command?.environment
        ? { ...original.command.environment, PYTHON: fixture.pythonInstalls.at(-1)!.interpreter }
        : undefined,
    );
    assert.equal(updated.command?.cwd, original.command?.cwd);
    assert.deepEqual(updated.authCommand?.arguments, original.authCommand?.arguments);
    assert.equal(updated.menu?.[0]?.type, "command");
    assert.deepEqual(fixture.compiled, [
      fixture.commandEntrypoint,
      fixture.authEntrypoint,
      fixture.menuEntrypoint,
      fixture.hostEntrypoint,
    ]);
    assert.equal(fixture.pythonInstalls.length, 2);
    assert.deepEqual(fixture.pythonInstalls[1]?.specifiers, [fixture.pythonProject]);
    assert.equal(fixture.pythonInstalls[1]?.offline, true);
    assert.equal(await readFile(userData, "utf8"), "keep");
    assert.equal(await readFile(fixture.service.logPath(), "utf8"), "keep logs");
    await assert.rejects(() => stat(original.hostExecutable!), { code: "ENOENT" });
    assert.deepEqual(updated.installation?.options, original.installation?.options);
    assert.equal(updated.installation?.definition.command?.executable, undefined);
  });

  it("compiles the current auth preflight entrypoint when the saved one moved", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false, offline: true });
    fixture.compiled.length = 0;
    const movedAuth = join(fixture.dataDirectory, "..", "moved-auth.ts");
    const current = new CliService(
      {
        ...fixture.service.definition,
        authCommand: { ...fixture.service.definition.authCommand!, entrypoint: movedAuth },
      },
      fixture.runtime,
    );
    const original = await readServiceDefinition(fixture.configFile);

    await current.reinstall();

    const updated = await readServiceDefinition(fixture.configFile);
    assert.ok(fixture.compiled.includes(movedAuth));
    assert.equal(fixture.compiled.includes(fixture.authEntrypoint), false);
    assert.deepEqual(updated.authCommand?.arguments, original.authCommand?.arguments);
  });

  it("persists explicit overrides for subsequent reinstalls", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false, offline: true });
    await fixture.service.reinstall({ offline: false, pythonProject: fixture.pythonProject });
    await fixture.service.reinstall({ offline: undefined, start: undefined });

    const receipt = (await readServiceDefinition(fixture.configFile)).installation!;
    assert.deepEqual(receipt.options, {
      start: false,
      offline: false,
      pythonProject: fixture.pythonProject,
      waitForAuth: "auto",
    });
    assert.equal(fixture.pythonInstalls.at(-1)?.offline, false);
    assert.deepEqual(fixture.pythonInstalls.at(-1)?.specifiers, [fixture.pythonProject]);
  });

  it("does not replace a successful installation or receipt when compilation fails", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false, offline: true });
    const original = await readFile(fixture.configFile, "utf8");
    fixture.failCompilation();

    await assert.rejects(() => fixture.service.reinstall({ offline: false }), /compile failed/);

    assert.equal(await readFile(fixture.configFile, "utf8"), original);
    const installed = await readServiceDefinition(fixture.configFile);
    await stat(installed.hostExecutable!);
  });

  it("retains the previous receipt when the new service cannot start", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false, offline: true });
    const original = await readServiceDefinition(fixture.configFile);
    fixture.service.start = async () => {
      throw new Error("startup failed");
    };

    await assert.rejects(
      () => fixture.service.reinstall({ start: true, offline: false }),
      /startup failed/,
    );

    const failed = await readServiceDefinition(fixture.configFile);
    assert.deepEqual(failed.installation, original.installation);
    await stat(original.hostExecutable!);
  });

  it("preserves the saved auth mode without needing current factory output", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false, waitForAuth: "false" });
    await fixture.service.reinstall();
    const installed = await readServiceDefinition(fixture.configFile);

    assert.equal(installed.waitForAuth, "false");
    assert.equal(installed.authCommand, undefined);
    assert.equal(installed.installation?.options.waitForAuth, "false");
    assert.equal(
      installed.installation?.definition.authCommand?.entrypoint,
      fixture.authEntrypoint,
    );
    await assert.rejects(
      () => fixture.service.reinstall({ waitForAuth: "true" } as never),
      /Unrecognized key/,
    );
  });

  it("preserves relative install paths when reinstalling from another directory", async () => {
    const fixture = await reinstallFixture();
    const originalCwd = process.cwd();
    try {
      process.chdir(fixture.root);
      const service = new CliService(
        {
          ...fixture.service.definition,
          command: { entrypoint: "command.ts", cwd: ".", arguments: ["serve"] },
        },
        fixture.runtime,
      );
      await service.install({ start: false, pythonProject: "python-project" });
      process.chdir(originalCwd);
      await service.reinstall();

      const installed = await readServiceDefinition(fixture.configFile);
      assert.equal(installed.command?.cwd, fixture.root);
      assert.equal(
        installed.installation?.definition.command?.entrypoint,
        fixture.commandEntrypoint,
      );
      assert.equal(installed.installation?.options.pythonProject, fixture.pythonProject);
    } finally {
      process.chdir(originalCwd);
    }
  });

  it("fails before replacing the service if a saved local Python project disappears", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false, pythonProject: fixture.pythonProject });
    const original = await readFile(fixture.configFile, "utf8");
    await rm(fixture.pythonProject, { recursive: true });

    await assert.rejects(() => fixture.service.reinstall(), /has no pyproject.toml/);
    assert.equal(await readFile(fixture.configFile, "utf8"), original);
  });

  it("requires an existing installation with a matching receipt", async () => {
    const fixture = await reinstallFixture();
    await assert.rejects(() => fixture.service.reinstall(), /is not installed/);
    await fixture.service.install({ start: false });
    const installed = await readServiceDefinition(fixture.configFile);
    await writeServiceDefinition(fixture.configFile, {
      ...installed,
      hostExecutable: installed.hostExecutable!,
      installation: undefined,
    });
    const legacy = await readFile(fixture.configFile, "utf8");

    await assert.rejects(
      () => fixture.service.reinstall(),
      /service install once with the original options/,
    );
    assert.equal(await readFile(fixture.configFile, "utf8"), legacy);
    await writeServiceDefinition(fixture.configFile, {
      ...installed,
      hostExecutable: installed.hostExecutable!,
      installation: {
        ...installed.installation!,
        definition: { ...installed.installation!.definition, id: "another-service" },
      },
    });
    await assert.rejects(() => fixture.service.reinstall(), /does not belong to this service/);
  });

  it("rejects malformed or unsupported persisted receipt versions before compiling", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false });
    const original = await readServiceDefinition(fixture.configFile);
    const invalid = {
      ...original,
      installation: { ...original.installation, schemaVersion: 2 },
    };
    await writeFile(fixture.configFile, JSON.stringify(invalid));
    fixture.compiled.length = 0;

    await assert.rejects(() => fixture.service.reinstall(), /schemaVersion/);
    assert.deepEqual(fixture.compiled, []);
    assert.deepEqual(JSON.parse(await readFile(fixture.configFile, "utf8")), invalid);
  });

  it("rebases package-owned entrypoints after a package moves", async () => {
    const fixture = await reinstallFixture();
    await fixture.service.install({ start: false });
    const installed = await readServiceDefinition(fixture.configFile);
    const oldPackage = join(fixture.root, "old-package");
    await writeServiceDefinition(fixture.configFile, {
      ...installed,
      hostExecutable: installed.hostExecutable!,
      installation: {
        ...installed.installation!,
        packageDirectory: oldPackage,
        definition: {
          ...installed.installation!.definition,
          command: { entrypoint: join(oldPackage, "src", "command.ts") },
        },
      },
    });
    fixture.compiled.length = 0;

    await fixture.service.reinstall();

    const owner = resolveServicePackage(fixture.service.definition.packageName);
    assert.equal(fixture.compiled[0], join(owner.directory, "src", "command.ts"));
    assert.equal(fixture.compiled[1], fixture.authEntrypoint);
  });

  it("validates receipts and distinguishes absent overrides from explicit false", () => {
    assert.deepEqual(CliServiceReinstallOptionsSchema.parse({}), {});
    assert.deepEqual(CliServiceReinstallOptionsSchema.parse({ start: false, offline: false }), {
      start: false,
      offline: false,
    });
    assert.throws(() => CliServiceReinstallOptionsSchema.parse({ unknown: true }));
    assert.throws(() => CliServiceReinstallOptionsSchema.parse({ start: "false" }));
    assert.throws(() => CliServiceInstallationSchema.parse({ schemaVersion: 2 }));
  });
});

async function reinstallFixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-reinstall-")));
  const dataDirectory = join(root, "data");
  const commandEntrypoint = join(root, "command.ts");
  const authEntrypoint = join(root, "auth.ts");
  const menuEntrypoint = join(root, "menu.ts");
  const hostEntrypoint = join(root, "host.ts");
  const trayExecutable = join(root, "tray");
  const pythonProject = join(root, "python-project");
  await writeFile(trayExecutable, "");
  await mkdir(pythonProject);
  await writeFile(join(pythonProject, "pyproject.toml"), "");
  const compiled: string[] = [];
  const pythonInstalls: { specifiers: readonly string[]; offline: boolean; interpreter: string }[] =
    [];
  let compilationFailed = false;
  const runtime = {
    platform: "linux" as const,
    homeDirectory: root,
    temporaryDirectory: root,
    globalHomeDirectory: join(root, ".dbx-tools"),
    environment: {
      PATH: "/installer/bin",
      UNRELATED_TOKEN: "ambient-secret",
      XDG_CONFIG_HOME: root,
    },
    hostEntrypoint,
    trayExecutable,
    async compile(entrypoint, output) {
      if (compilationFailed) throw new Error("compile failed");
      compiled.push(entrypoint);
      await writeFile(output, "");
    },
    async installRuntime() {},
    async installPython(_uv, directory, specifiers, _python, _platform, offline = false) {
      const interpreter = join(directory, "bin", "python");
      pythonInstalls.push({ specifiers, offline, interpreter });
      return interpreter;
    },
  } satisfies CliServiceRuntimeOptions;
  const service = new CliService(
    {
      id: "com.example.reinstall",
      name: "Example Reinstall",
      packageName: "@dbx-tools/cli-service",
      version: "1.2.3",
      dataDirectory,
      icon: "icon",
      command: {
        entrypoint: commandEntrypoint,
        arguments: [
          "--profile",
          "first",
          "--profile",
          "second",
          "--no-events",
          "value with spaces",
        ],
        environment: { TOKEN_FILE: join(root, "token-file") },
        cwd: root,
      },
      authCommand: { entrypoint: authEntrypoint, arguments: ["--profile", "first"] },
      pythonPackage: { name: "example-runtime", python: "3.12", dependencies: [] },
      menu: [
        {
          type: "command",
          label: "Action",
          command: { entrypoint: menuEntrypoint, arguments: ["action"] },
        },
      ],
    },
    runtime,
  );
  return {
    root,
    dataDirectory,
    commandEntrypoint,
    authEntrypoint,
    menuEntrypoint,
    hostEntrypoint,
    pythonProject,
    compiled,
    pythonInstalls,
    runtime,
    service,
    configFile: join(dataDirectory, "service.json"),
    failCompilation: () => {
      compilationFailed = true;
    },
  };
}

interface InstalledEnvironments {
  command: { environment?: Record<string, string> };
  authCommand: { environment?: Record<string, string> };
}

async function installWithPath(
  platform: NodeJS.Platform,
  path: string,
  authEnvironment?: Record<string, string>,
): Promise<InstalledEnvironments> {
  const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-"));
  const dataDirectory = join(root, "data");
  const trayExecutable = join(root, "tray");
  await writeFile(trayExecutable, "#!/bin/sh\nexit 0\n");
  const service = new CliService(
    {
      id: "com.example.gateway",
      name: "Example Gateway",
      packageName: "@dbx-tools/cli-service",
      version: "1.2.3",
      icon: join(root, "icon.png"),
      dataDirectory,
      waitForAuth: "auto",
      authCommand: {
        executable: join(root, "auth"),
        ...(authEnvironment ? { environment: authEnvironment } : {}),
      },
      command: { executable: join(root, "gateway") },
    },
    {
      platform,
      homeDirectory: root,
      temporaryDirectory: root,
      environment: { PATH: path, APPDATA: join(root, "appdata"), XDG_CONFIG_HOME: root },
      globalHomeDirectory: join(root, ".dbx-tools"),
      hostEntrypoint: join(root, "service-host.ts"),
      trayExecutable,
      async compile(_entrypoint, output) {
        await writeFile(output, "");
      },
      async installRuntime() {},
    },
  );
  await service.install({ start: false });
  return JSON.parse(
    await readFile(join(dataDirectory, "service.json"), "utf8"),
  ) as InstalledEnvironments;
}
