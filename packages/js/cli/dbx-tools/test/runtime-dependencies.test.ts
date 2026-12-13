import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";

import { OPTIONAL_FEATURE_PACKAGES } from "../src/cli.ts";

interface PackageManifest {
  readonly name: string;
  readonly workspaces?: readonly string[];
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

const FORBIDDEN_RUNTIME_PACKAGES = new Set([
  "@dbx-tools/core-rs",
  "@dbx-tools/model-rs",
  "@dbx-tools/rust-binary",
]);

function workspaceManifests(): ReadonlyMap<string, PackageManifest> {
  const root = resolve(import.meta.dirname, "../../../../..");
  const rootManifest = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ) as PackageManifest;
  return new Map(
    (rootManifest.workspaces ?? []).map((workspace) => {
      const manifest = JSON.parse(
        readFileSync(join(root, workspace, "package.json"), "utf8"),
      ) as PackageManifest;
      return [manifest.name, manifest] as const;
    }),
  );
}

function dependencyReach(
  manifests: ReadonlyMap<string, PackageManifest>,
  packageName: string,
): ReadonlySet<string> {
  const reachable = new Set<string>();
  const pending = [packageName];
  while (pending.length > 0) {
    const current = pending.pop()!;
    for (const dependency of Object.keys(manifests.get(current)?.dependencies ?? {})) {
      if (!manifests.has(dependency) || reachable.has(dependency)) continue;
      reachable.add(dependency);
      pending.push(dependency);
    }
  }
  reachable.delete(packageName);
  return reachable;
}

function packageName(specifier: string): string | undefined {
  if (
    specifier.startsWith(".") ||
    specifier.startsWith("/") ||
    specifier.startsWith("node:") ||
    specifier.startsWith("bun:")
  ) {
    return undefined;
  }
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.isFile() && path.endsWith(".ts") && !path.endsWith(".d.ts") ? [path] : [];
  });
}

function runtimeImportSpecifiers(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const add = (node: ts.Expression | undefined): void => {
    if (node && ts.isStringLiteralLike(node)) found.push(node.text);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const hasRuntimeBinding =
        clause === undefined ||
        (!clause.isTypeOnly &&
          (clause.name !== undefined ||
            clause.namedBindings === undefined ||
            ts.isNamespaceImport(clause.namedBindings) ||
            clause.namedBindings.elements.some((element) => !element.isTypeOnly)));
      if (hasRuntimeBinding) add(node.moduleSpecifier);
    } else if (ts.isExportDeclaration(node)) {
      const hasRuntimeBinding =
        !node.isTypeOnly &&
        (node.exportClause === undefined ||
          ts.isNamespaceExport(node.exportClause) ||
          node.exportClause.elements.some((element) => !element.isTypeOnly));
      if (hasRuntimeBinding) add(node.moduleSpecifier);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function cliRuntimeImports(): ReadonlySet<string> {
  const root = resolve(import.meta.dirname, "..");
  return new Set(
    [join(root, "src"), join(root, "bin")]
      .flatMap(sourceFiles)
      .flatMap(runtimeImportSpecifiers)
      .map(packageName)
      .filter((name): name is string => name !== undefined),
  );
}

describe("Node-owned model and Lakebase runtimes", () => {
  const manifests = workspaceManifests();

  for (const packageName of [
    "@dbx-tools/cli",
    "@dbx-tools/model",
    "@dbx-tools/appkit-memory",
    "@dbx-tools/appkit",
    "@dbx-tools/postgres",
    "@dbx-tools/lakebase",
  ]) {
    it(`${packageName} cannot reach Rust runtime packages`, () => {
      const forbidden = [...dependencyReach(manifests, packageName)].filter((dependency) =>
        FORBIDDEN_RUNTIME_PACKAGES.has(dependency),
      );
      assert.deepEqual(forbidden, []);
    });
  }
});

describe("@dbx-tools/cli runtime declarations", () => {
  const root = resolve(import.meta.dirname, "..");
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as PackageManifest;
  const fullManifest = JSON.parse(
    readFileSync(resolve(root, "../cli-full/package.json"), "utf8"),
  ) as PackageManifest;
  const imports = cliRuntimeImports();
  const dependencies = new Set(Object.keys(manifest.dependencies ?? {}));
  const peers = new Set(Object.keys(manifest.peerDependencies ?? {}));
  const optionalFeaturePackages = new Set(Object.values(OPTIONAL_FEATURE_PACKAGES).flat());

  it("declares every external runtime import", () => {
    const undeclared = [...imports].filter(
      (dependency) => !dependencies.has(dependency) && !peers.has(dependency),
    );
    assert.deepEqual(undeclared.sort(), []);
  });

  it("uses every hard dependency from runtime source", () => {
    const unused = [...dependencies].filter((dependency) => !imports.has(dependency));
    assert.deepEqual(unused.sort(), []);
  });

  it("maps every optional peer to a lazy feature command", () => {
    assert.deepEqual([...peers].sort(), [...optionalFeaturePackages].sort());
  });

  it("installs every optional peer through the full CLI package", () => {
    const fullDependencies = new Set(Object.keys(fullManifest.dependencies ?? {}));
    assert.equal(fullDependencies.has("@dbx-tools/cli"), true);
    const missing = [...peers].filter((dependency) => !fullDependencies.has(dependency));
    assert.deepEqual(missing.sort(), []);
  });
});
