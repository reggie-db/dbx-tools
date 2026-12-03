/** Typed workspace package declarations and their shared application logic. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { project, projectJs } from "@dbx-tools/projen";

/** Declarative package configuration shared by routine workspace members. */
export interface PackageSpec {
  /** Logical unscoped workspace identifier. */
  readonly identifier: string;
  /** Exact project path selector for packages whose identifier is not tagged. */
  readonly path?: string;
  /** Package description written to its manifest. */
  readonly description?: string;
  /** Tag required when selecting the discovered project. */
  readonly tag?: string;
  /** Workspace runtime dependencies by logical identifier. */
  readonly workspaceDeps?: readonly string[];
  /** Catalog runtime dependencies by package name. */
  readonly catalogDeps?: readonly string[];
  /** Explicit runtime dependency specifications. */
  readonly deps?: readonly string[];
  /** Workspace development dependencies by logical identifier. */
  readonly devWorkspaceDeps?: readonly string[];
  /** Catalog development dependencies by package name. */
  readonly devCatalogDeps?: readonly string[];
  /** Explicit development dependency specifications. */
  readonly devDeps?: readonly string[];
  /** Catalog-backed optional peers by package name. */
  readonly optionalCatalogPeers?: readonly string[];
  /** Workspace optional peers by logical identifier. */
  readonly optionalWorkspacePeers?: readonly string[];
  /** Explicit optional peer dependency specifications. */
  readonly optionalPeers?: readonly string[];
  /** Additional TypeScript include patterns. */
  readonly includes?: readonly string[];
  /** Extra directories copied into the published package. */
  readonly packageFiles?: readonly string[];
  /** Type declaration inputs consumed by schema code generation. */
  readonly codegenInputs?: readonly string[];
  /** Vitest-owned files excluded from Bun test and run by Vitest. */
  readonly vitestFiles?: readonly string[];
  /** Package executable map. */
  readonly bins?: Readonly<Record<string, string>>;
  /** Additional package export map entries. */
  readonly exports?: Readonly<Record<string, string>>;
  /** Unique imperative configuration that cannot be expressed as package data. */
  readonly configure?: (project: projectJs.DBXToolsTypeScriptProject) => void;
}

/** Apply package specs and reject every unknown workspace identifier first. */
export function applyPackageSpecs(
  root: projectJs.DBXToolsNodeProject,
  specs: readonly PackageSpec[],
): void {
  const projects = new Map(
    root.subprojects
      .filter(
        (child): child is projectJs.DBXToolsTypeScriptProject =>
          child instanceof projectJs.DBXToolsTypeScriptProject,
      )
      .map((child) => [projectJs.identifier(child).name, child] as const),
  );
  const packages = new Map(
    [...projects].map(([identifier, child]) => [identifier, child.package.packageName] as const),
  );
  for (const directory of root.extraWorkspaceMembers) {
    const manifest = JSON.parse(
      readFileSync(join(root.outdir, directory, "package.json"), "utf8"),
    ) as { name?: string };
    const identifier = manifest.name ? projectJs.PackageIdentifier.parse(manifest.name) : undefined;
    if (identifier) packages.set(identifier.name, identifier.packageName);
  }
  for (const spec of specs) {
    if (!packages.has(spec.identifier)) {
      throw new Error(`Package spec references unknown workspace identifier: ${spec.identifier}`);
    }
    for (const dependency of [
      ...(spec.workspaceDeps ?? []),
      ...(spec.devWorkspaceDeps ?? []),
      ...(spec.optionalWorkspacePeers ?? []),
    ]) {
      if (!packages.has(dependency)) {
        throw new Error(
          `Package spec ${spec.identifier} references unknown workspace identifier: ${dependency}`,
        );
      }
    }
  }
  const workspaceDependency = (identifier: string): string =>
    `${packages.get(identifier)!}@workspace:*`;
  const catalogDependency = (name: string): string => `${name}@catalog:`;
  for (const spec of specs) {
    project.applyToProjects(
      root,
      {
        ...(spec.path ? { path: spec.path } : { identifierName: spec.identifier }),
        ...(spec.tag ? { tags: spec.tag } : {}),
      },
      (member) => {
        if (!(member instanceof projectJs.DBXToolsTypeScriptProject)) {
          throw new Error(`Package spec selected a non-TypeScript project: ${spec.identifier}`);
        }
        if (spec.description) member.package.addField("description", spec.description);
        member.addDeps(
          ...(spec.workspaceDeps ?? []).map(workspaceDependency),
          ...(spec.catalogDeps ?? []).map(catalogDependency),
          ...(spec.deps ?? []),
        );
        member.addDevDeps(
          ...(spec.devWorkspaceDeps ?? []).map(workspaceDependency),
          ...(spec.devCatalogDeps ?? []).map(catalogDependency),
          ...(spec.devDeps ?? []),
        );
        for (const peer of spec.optionalCatalogPeers ?? []) {
          projectJs.addOptionalPeer(member, catalogDependency(peer));
        }
        for (const peer of spec.optionalWorkspacePeers ?? []) {
          projectJs.addOptionalPeer(member, workspaceDependency(peer));
        }
        for (const peer of spec.optionalPeers ?? []) projectJs.addOptionalPeer(member, peer);
        for (const include of spec.includes ?? []) projectJs.applyIncludes(member, include);
        for (const directory of spec.packageFiles ?? []) {
          projectJs.addPackageFiles(member, directory);
        }
        member.dbxToolsConfig.codegenInputs.push(...(spec.codegenInputs ?? []));
        if (spec.bins) member.package.addBin(spec.bins);
        if (spec.exports) projectJs.addExports(member, spec.exports);
        spec.configure?.(member);
      },
    );
  }
}
