import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { projectUtils, readJsonFileSync } from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";

export interface ServicePackage {
  readonly directory: string;
  readonly name: string;
  readonly version: string;
  bin(name?: string): string;
  dependencies(): Readonly<Record<string, string>>;
}

/**
 * Build-time global holding the owning package of a compiled service executable.
 *
 * Inside a `bun build --compile` binary, `import.meta.url` points into Bun's
 * embedded `$bunfs` filesystem, which has no `package.json` to walk to. The
 * service installer defines this global so those references still resolve.
 */
export const COMPILED_SERVICE_PACKAGE_GLOBAL = "__DBX_TOOLS_SERVICE_PACKAGE__";

declare const __DBX_TOOLS_SERVICE_PACKAGE__: string | undefined;

/** Embedded package identity for a compiled service executable. */
export interface CompiledServicePackage {
  readonly name: string;
  readonly version: string;
}

/** Bun `--define` entries that embed a package identity into a compiled executable. */
export function compiledServicePackageDefine(
  pkg: CompiledServicePackage,
): Readonly<Record<string, string>> {
  const value = JSON.stringify({ name: pkg.name, version: pkg.version });
  return { [COMPILED_SERVICE_PACKAGE_GLOBAL]: JSON.stringify(value) };
}

export function resolveServicePackage(
  reference: string,
  cwd: string = process.cwd(),
  embedded: CompiledServicePackage | undefined = embeddedServicePackage(),
): ServicePackage {
  const compiled = compiledPackage(reference, embedded);
  if (compiled) return compiled;

  const local = localManifest(reference);
  if (local) return servicePackage(local);

  const name = reference;
  const installed = installedManifest(name);
  if (installed) return servicePackage(installed, name);

  const root = projectUtils.root(cwd);
  if (!root) throw new Error(`could not resolve package: ${name}`);
  const manifest = readRecord(join(root, "package.json"));
  const workspaces = Array.isArray(manifest.workspaces) ? manifest.workspaces : [];
  for (const member of workspaces) {
    if (typeof member !== "string" || /[*?[\]{}]/.test(member)) continue;
    const path = join(root, member, "package.json");
    if (!existsSync(path)) continue;
    const candidate = readRecord(path);
    if (candidate.name === name) return servicePackage(path, name);
  }
  throw new Error(`could not resolve installed or workspace package: ${name}`);
}

export function servicePackageDefaults(pkg: ServicePackage): {
  id: string;
  name: string;
} {
  const segments = pkg.name.replace(/^@/, "").split("/");
  const rawName = segments.at(-1)!;
  const rawScope = segments.length > 1 ? segments[0]!.split("-")[0]! : "";
  const name = rawName.replace(/^cli-/, "").replaceAll("-", " ");
  return {
    id: pkg.name
      .replace(/^@/, "")
      .replaceAll("/", ".")
      .replace(/[^a-z0-9._-]+/gi, "-"),
    name: [rawScope, name].filter(Boolean).join(" "),
  };
}

/** Match module URLs and paths inside Bun's compiled-executable filesystem. */
const BUN_COMPILED_REFERENCE = /^(?:file:\/\/)?(?:\/\$bunfs\/|\/?[A-Za-z]:[\\/]~BUN[\\/])/;

function compiledPackage(
  reference: string,
  embedded: CompiledServicePackage | undefined,
): ServicePackage | undefined {
  if (!BUN_COMPILED_REFERENCE.test(reference)) return undefined;
  if (!embedded) {
    throw new Error(
      `compiled executable has no embedded package metadata (${COMPILED_SERVICE_PACKAGE_GLOBAL}): ${reference}`,
    );
  }
  const { name, version } = embedded;
  return {
    directory: dirname(process.execPath),
    name,
    version,
    bin() {
      throw new Error(`package bins are unavailable inside compiled executable for ${name}`);
    },
    dependencies() {
      throw new Error(
        `package dependencies are unavailable inside compiled executable for ${name}`,
      );
    },
  };
}

function embeddedServicePackage(): CompiledServicePackage | undefined {
  const raw =
    typeof __DBX_TOOLS_SERVICE_PACKAGE__ === "string" ? __DBX_TOOLS_SERVICE_PACKAGE__ : undefined;
  if (!raw) return undefined;
  const value: unknown = JSON.parse(raw);
  if (
    !isRecord(value) ||
    typeof value.name !== "string" ||
    !value.name ||
    typeof value.version !== "string" ||
    !value.version
  ) {
    throw new Error(`invalid ${COMPILED_SERVICE_PACKAGE_GLOBAL}: ${raw}`);
  }
  return { name: value.name, version: value.version };
}

function localManifest(reference: string): string | undefined {
  let path: string;
  if (reference.startsWith("file:")) {
    path = fileURLToPath(reference);
  } else if (isAbsolute(reference)) {
    path = reference;
  } else {
    return undefined;
  }
  let current = existsSync(path) ? dirname(path) : path;
  while (true) {
    const manifest = join(current, "package.json");
    if (existsSync(manifest)) return manifest;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

function installedManifest(name: string): string | undefined {
  return packageManifest(createRequire(import.meta.url), name);
}

function servicePackage(manifestPath: string, expectedName?: string): ServicePackage {
  const manifest = readRecord(manifestPath);
  if (typeof manifest.name !== "string" || !manifest.name) {
    throw new Error(`package has no name: ${manifestPath}`);
  }
  if (expectedName && manifest.name !== expectedName) {
    throw new Error(`resolved package name does not match ${expectedName}: ${manifestPath}`);
  }
  if (typeof manifest.version !== "string" || !manifest.version) {
    throw new Error(`package has no version: ${manifestPath}`);
  }
  const directory = dirname(manifestPath);
  return {
    directory,
    name: manifest.name,
    version: manifest.version,
    bin(name) {
      return resolveBin(directory, manifest.bin, name);
    },
    dependencies() {
      const dependencies = isRecord(manifest.dependencies)
        ? Object.keys(manifest.dependencies)
        : [];
      const require = createRequire(manifestPath);
      // Installed peers are runtime dependencies too: a package that slims its dependencies
      // into optional peers must keep them external, or Bun bundles packages such as AppKit and
      // Vite whose module initialization reads files beside them. Missing optional peers are
      // skipped.
      const peers = (
        isRecord(manifest.peerDependencies) ? Object.keys(manifest.peerDependencies) : []
      )
        .filter((peer) => !dependencies.includes(peer))
        .filter((peer) => packageManifest(require, peer) !== undefined);
      return Object.fromEntries(
        [...dependencies, ...peers].map((dependency) => {
          const path = packageManifest(require, dependency);
          if (!path) throw new Error(`could not resolve dependency package: ${dependency}`);
          const resolved = readRecord(path);
          if (typeof resolved.version !== "string" || !resolved.version) {
            throw new Error(`dependency has no version: ${path}`);
          }
          return [dependency, resolved.version];
        }),
      );
    },
  };
}

/** Resolve a package manifest without requiring its unexported `package.json` subpath. */
function packageManifest(require: NodeJS.Require, name: string): string | undefined {
  for (const specifier of [name, `${name}/package.json`]) {
    try {
      const entry = require.resolve(specifier);
      const manifest = namedManifest(entry, name);
      if (manifest) return manifest;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "MODULE_NOT_FOUND" && code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw error;
    }
  }
  for (const directory of require.resolve.paths(name) ?? []) {
    const manifest = join(directory, name, "package.json");
    if (existsSync(manifest) && readRecord(manifest).name === name) return manifest;
  }
  return undefined;
}

/** Walk from a resolved package entry to the nearest manifest with the expected name. */
function namedManifest(path: string, name: string): string | undefined {
  let current = dirname(path);
  while (true) {
    const manifest = join(current, "package.json");
    if (existsSync(manifest) && readRecord(manifest).name === name) return manifest;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

function resolveBin(directory: string, value: unknown, name?: string): string {
  if (typeof value === "string") {
    if (name) throw new Error(`package exposes one unnamed bin, not ${name}`);
    return resolve(directory, value);
  }
  if (!isRecord(value)) throw new Error("package has no bin");
  if (name) {
    const target = value[name];
    if (typeof target !== "string") throw new Error(`package has no bin named ${name}`);
    return resolve(directory, target);
  }
  const targets = Object.values(value).filter(
    (target): target is string => typeof target === "string",
  );
  if (targets.length !== 1) {
    throw new Error("package has multiple bins; command.binName is required");
  }
  return resolve(directory, targets[0]!);
}

function readRecord(path: string): Record<string, unknown> {
  const value = readJsonFileSync(path);
  if (!isRecord(value)) throw new Error(`package manifest is not an object: ${path}`);
  return value;
}
