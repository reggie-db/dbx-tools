import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";

import { FEATURE_PACKAGES, type FeatureName } from "../src/features/features.ts";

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

function runtimeImportSpecifiers(file: string, includeDynamic = true): string[] {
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
      includeDynamic &&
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

const PACKAGE_ROOT = resolve(import.meta.dirname, "..");
const MODULE_EXTENSIONS = ["", ".ts", "/index.ts"] as const;

function sourceModule(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  return MODULE_EXTENSIONS.map((extension) => `${base}${extension}`).find(
    (candidate) => existsSync(candidate) && candidate.endsWith(".ts"),
  );
}

/**
 * External packages reached from `entries`; the package barrel is treated as a leaf.
 * A feature command must not reach the root command registry, whose lazy imports
 * would pull every other command into a compiled service executable.
 */
function externalImports(
  entries: readonly string[],
  includeDynamic = true,
  rejectProgram = false,
): ReadonlySet<string> {
  const barrel = join(PACKAGE_ROOT, "index.ts");
  const program = join(PACKAGE_ROOT, "src", "cli", "program.ts");
  const pending = entries.map((entry) => join(PACKAGE_ROOT, entry));
  const visited = new Set<string>();
  const found = new Set<string>();
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);
    for (const specifier of runtimeImportSpecifiers(file, includeDynamic)) {
      if (!specifier.startsWith(".")) {
        const name = packageName(specifier);
        if (name) found.add(name);
        continue;
      }
      const module = sourceModule(file, specifier);
      if (!module) throw new Error(`unresolved import ${specifier} in ${file}`);
      if (rejectProgram && module === program) {
        throw new Error(`${file} imports the root command registry`);
      }
      if (module !== barrel) pending.push(module);
    }
  }
  return found;
}

const COMMAND_ENTRIES: Readonly<Record<FeatureName, readonly string[]>> = {
  projen: ["src/_bootstrap.ts"],
  update: ["src/update/cli.ts"],
  dev: ["src/dev/cli.ts"],
  appkit: ["src/appkit/cli.ts"],
  auth: ["src/auth/cli.ts"],
  brand: ["src/brand/cli.ts"],
  tunnel: ["src/tunnel/cli.ts"],
  "lakebase-proxy": ["src/lakebase-proxy/cli.ts"],
  "auth-proxy": ["src/auth-proxy/cli.ts"],
  "model-gateway": ["src/model-gateway/cli.ts"],
  "model-local": ["src/model-local/cli.ts"],
  genie: ["src/genie-code/cli.ts", "bin/dbx-genie.ts"],
  graphiti: ["src/graphiti/cli.ts"],
  slides: ["src/slides/cli.ts"],
};

/** Packages whose only CLI use moved to a capability owner; owners install them now. */
const MOVED_DEPENDENCIES = [
  "@dbx-tools/appkit-web-search",
  "@dbx-tools/auth-gate",
  "@dbx-tools/shared-generator",
  "better-call",
  "concurrently",
  "get-port",
  "http-proxy-3",
  "pg",
  "smol-toml",
  "yaml",
] as const;

/** Schemas the CLI owns: `update` upgrades this package, so no other package can. */
const CLI_OWNED_SCHEMAS = ["src/update/cli.ts UpdateOptionsSchema"];

/** Position of the schema argument in each function that binds one to a command. */
const SCHEMA_ARGUMENTS: Readonly<Record<string, number>> = {
  addArgs: 1,
  parseArgs: 1,
  buildConfiguredServiceCommand: 1,
};

/** `file schema` for every bound schema that does not come from another package. */
function locallyOwnedSchemas(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const external = new Set<string>();
  const local = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const bindings = node.importClause?.namedBindings;
      if (packageName(node.moduleSpecifier.text) && bindings && ts.isNamedImports(bindings)) {
        for (const { name } of bindings.elements) external.add(name.text);
      }
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const position = SCHEMA_ARGUMENTS[node.expression.text];
      const schema = position === undefined ? undefined : node.arguments[position];
      if (schema && !(ts.isIdentifier(schema) && external.has(schema.text))) {
        local.add(`${file.slice(PACKAGE_ROOT.length + 1)} ${schema.getText(source)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...local];
}

function allSourceEntries(): string[] {
  return [join(PACKAGE_ROOT, "src"), join(PACKAGE_ROOT, "bin")]
    .flatMap(sourceFiles)
    .map((file) => file.slice(PACKAGE_ROOT.length + 1));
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
  const manifests = workspaceManifests();
  const manifest = JSON.parse(
    readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"),
  ) as PackageManifest & {
    readonly devDependencies?: Readonly<Record<string, string>>;
    readonly optionalDependencies?: Readonly<Record<string, string>>;
    readonly peerDependenciesMeta?: Readonly<Record<string, { readonly optional?: boolean }>>;
  };
  const dependencies = new Set(Object.keys(manifest.dependencies ?? {}));
  const peers = new Set(Object.keys(manifest.peerDependencies ?? {}));
  const featurePackages = new Set<string>(Object.values(FEATURE_PACKAGES).flat());
  const imports = externalImports(allSourceEntries());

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

  it("keeps command packages out of hard and eagerly installed dependencies", () => {
    const eager = Object.keys(manifest.optionalDependencies ?? {});
    assert.deepEqual(eager, []);
    assert.deepEqual(
      [...featurePackages].filter((dependency) => dependencies.has(dependency)),
      [],
    );
  });

  it("declares every command package as an optional peer and nothing else", () => {
    assert.deepEqual([...peers].sort(), [...featurePackages].sort());
    const required = [...peers].filter(
      (dependency) => manifest.peerDependenciesMeta?.[dependency]?.optional !== true,
    );
    assert.deepEqual(required, []);
  });

  it("leaves dependencies of moved runtimes to their owning packages", () => {
    const declared = new Set([
      ...dependencies,
      ...peers,
      ...Object.keys(manifest.devDependencies ?? {}),
    ]);
    assert.deepEqual(
      MOVED_DEPENDENCIES.filter((dependency) => declared.has(dependency)),
      [],
    );
  });

  it("binds only option schemas owned by other packages", () => {
    assert.deepEqual(
      sourceFiles(join(PACKAGE_ROOT, "src")).flatMap(locallyOwnedSchemas).sort(),
      CLI_OWNED_SCHEMAS,
    );
  });

  it("loads only bootstrap dependencies before a command is selected", () => {
    const bootstrap = externalImports(
      [
        "index.ts",
        ...sourceFiles(join(PACKAGE_ROOT, "bin")).map((file) =>
          file.slice(PACKAGE_ROOT.length + 1),
        ),
      ],
      false,
    );
    const lazy = [...bootstrap].filter((dependency) => featurePackages.has(dependency));
    assert.deepEqual(lazy.sort(), []);
    assert.ok(!bootstrap.has("typescript"));
  });

  for (const [command, entries] of Object.entries(COMMAND_ENTRIES) as [
    FeatureName,
    readonly string[],
  ][]) {
    describe(`dbx ${command}`, () => {
      const listed = new Set<string>(FEATURE_PACKAGES[command]);
      const reached = externalImports(entries, true, true);

      it("lists every non-bootstrap package its modules import", () => {
        const unlisted = [...reached].filter(
          (dependency) => !dependencies.has(dependency) && !listed.has(dependency),
        );
        assert.deepEqual(unlisted.sort(), []);
      });

      it("lists only imported packages or optional peers of other listed packages", () => {
        const transitive = new Set(
          [...listed].flatMap((name) => Object.keys(manifests.get(name)?.peerDependencies ?? {})),
        );
        const unexplained = [...listed].filter(
          (dependency) => !reached.has(dependency) && !transitive.has(dependency),
        );
        assert.deepEqual(unexplained.sort(), []);
      });
    });
  }

  it("has no companion full-CLI package", () => {
    assert.equal(manifests.has("@dbx-tools/cli-full"), false);
    assert.equal(dependencies.has("@dbx-tools/cli-full"), false);
  });
});
