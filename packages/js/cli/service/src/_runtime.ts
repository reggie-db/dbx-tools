import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

import { readJsonFile, spawn, withFileLock, writeJsonFile } from "@dbx-tools/core";
import { log, isRecord } from "@dbx-tools/shared-core";

const logger = log.logger("cli:service");

export function externalRuntimePackages(dependencies: Readonly<Record<string, string>>): string[] {
  return Object.keys(dependencies).filter((name) => !name.startsWith("@dbx-tools/"));
}

/** Manifest field recording the external packages each installed service declared. */
const SERVICE_OWNERS_FIELD = "dbxToolsServices";

/**
 * Install one service's external packages into the shared runtime directory.
 *
 * Every service shares one manifest, so each install replaces only the owning
 * service's recorded package set. A package leaves the manifest once no
 * service declares it. Entries written before ownership was recorded have no
 * known owner and are preserved.
 *
 * `overrides` are the owning package's own `overrides`; they are merged into the shared
 * manifest so the install resolves against the same pins the package was built with.
 */
export async function installServiceRuntime(
  bunExecutable: string,
  directory: string,
  dependencies: Readonly<Record<string, string>>,
  owner: string,
  overrides: Readonly<Record<string, string>> = {},
): Promise<void> {
  const runtimeDirectory = resolve(directory);
  if (await serviceRuntimeSatisfied(runtimeDirectory, dependencies, owner, overrides)) return;
  await withFileLock(["cli-service-runtime", runtimeDirectory], async () => {
    if (await serviceRuntimeSatisfied(runtimeDirectory, dependencies, owner, overrides)) return;
    await mkdir(runtimeDirectory, { recursive: true });
    const packages = Object.keys(dependencies);
    const manifestPath = join(runtimeDirectory, "package.json");
    const current = await readOptionalRecord(manifestPath);
    const previousOwners = ownerRecords(current[SERVICE_OWNERS_FIELD]);
    const owners = { ...previousOwners, [owner]: { ...dependencies } };
    await writeJsonFile(manifestPath, {
      ...current,
      name: "@dbx-tools/service-runtime",
      private: true,
      dependencies: {
        ...unownedDependencies(stringRecord(current.dependencies), previousOwners),
        ...Object.assign({}, ...Object.values(owners)),
        ...dependencies,
      },
      overrides: {
        ...(isRecord(current.overrides) ? current.overrides : {}),
        ...overrides,
      },
      [SERVICE_OWNERS_FIELD]: owners,
    });
    if (packages.length > 0) {
      logger.info("installing service runtime packages", { directory: runtimeDirectory, packages });
    }
    await spawn(bunExecutable, ["install", "--production", "--cwd", runtimeDirectory], {
      check: true,
      cwd: runtimeDirectory,
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
    });
    if (packages.length > 0) {
      logger.info("service runtime packages installed", {
        directory: runtimeDirectory,
        packages,
      });
    }
  });
}

async function serviceRuntimeSatisfied(
  directory: string,
  dependencies: Readonly<Record<string, string>>,
  owner: string,
  overrides: Readonly<Record<string, string>>,
): Promise<boolean> {
  const manifest = await readOptionalRecord(join(directory, "package.json"));
  const recorded = ownerRecords(manifest[SERVICE_OWNERS_FIELD])[owner];
  if (!recorded || !sameRecord(recorded, dependencies)) return false;
  const installed = stringRecord(manifest.overrides);
  if (Object.entries(overrides).some(([name, version]) => installed[name] !== version)) {
    return false;
  }
  const declared = stringRecord(manifest.dependencies);
  for (const [name, version] of Object.entries(dependencies)) {
    if (declared[name] !== version) return false;
    const installedPackage = await readOptionalRecord(
      join(directory, "node_modules", ...name.split("/"), "package.json"),
    );
    if (installedPackage.version !== version) return false;
  }
  return true;
}

/** Create a clean uv environment and install the primary and companion Python packages. */
export async function installServicePythonPackage(
  uvExecutable: string,
  directory: string,
  packageSpecifiers: readonly string[],
  python: string,
  platform: NodeJS.Platform,
  offline: boolean,
): Promise<string> {
  logger.info("creating service Python environment", { directory, python });
  await rm(directory, { recursive: true, force: true });
  await spawn(
    uvExecutable,
    ["venv", "--managed-python", "--no-project", "--python", python, directory],
    {
      check: true,
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
    },
  );
  const executable = join(directory, platform === "win32" ? "Scripts/python.exe" : "bin/python");
  logger.info("installing service Python packages", {
    executable,
    offline,
    packages: packageSpecifiers,
  });
  await spawn(
    uvExecutable,
    [
      "pip",
      "install",
      "--python",
      executable,
      ...(offline ? ["--offline"] : []),
      ...packageSpecifiers,
    ],
    {
      check: true,
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
    },
  );
  logger.info("service Python packages installed", {
    executable,
    offline,
    packages: packageSpecifiers,
  });
  return executable;
}

async function readOptionalRecord(path: string): Promise<Record<string, unknown>> {
  try {
    const value = await readJsonFile(path);
    if (!isRecord(value)) throw new Error(`JSON file is not an object: ${path}`);
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

function ownerRecords(value: unknown): Record<string, Record<string, string>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([owner, dependencies]) => [owner, stringRecord(dependencies)]),
  );
}

/** Manifest dependencies that no recorded service declared, such as pre-ownership installs. */
function unownedDependencies(
  dependencies: Readonly<Record<string, string>>,
  owners: Readonly<Record<string, Readonly<Record<string, string>>>>,
): Record<string, string> {
  const owned = new Set(Object.values(owners).flatMap((record) => Object.keys(record)));
  return Object.fromEntries(Object.entries(dependencies).filter(([name]) => !owned.has(name)));
}

function sameRecord(
  left: Readonly<Record<string, string>>,
  right: Readonly<Record<string, string>>,
): boolean {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}
