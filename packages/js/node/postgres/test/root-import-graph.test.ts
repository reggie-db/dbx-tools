/**
 * Guards the package root's import graph. Plugin hosts with dependency-boundary
 * checks follow every static, type-only and lazy `import()` edge, so the root
 * entrypoint must not reach the optional `@databricks/appkit` peer, whose types
 * import `vite` (aliased to `rolldown-vite`). The topic bus is the one module
 * that loads that peer, so it lives behind `@dbx-tools/postgres/topic-bus`.
 *
 * The built graph comes from an in-memory emit with the package's own
 * `tsconfig.json`, so the check always sees current `.js` and `.d.ts` output
 * instead of whatever `lib/` last held.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, resolve } from "node:path";
import { before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FORBIDDEN_PACKAGES = ["@databricks/appkit", "vite", "rolldown-vite"];
const TOPIC_BUS_SOURCE_DIR = join(PACKAGE_DIR, "src", "topic-bus");
const TOPIC_BUS_BUILT_DIR = join(PACKAGE_DIR, "lib", "src", "topic-bus");

/** Shape of the package manifest fields this test reads. */
type Manifest = {
  name?: string;
  exports?: Record<string, string>;
  publishConfig?: { exports?: Record<string, { types: string; default: string }> };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

/** Files and external packages reachable from one entrypoint. */
type ImportGraph = { files: Set<string>; packages: Set<string> };

const manifest = readManifest(join(PACKAGE_DIR, "package.json"));

/** Built `.js` and `.d.ts` files, keyed by absolute output path. */
let built: Map<string, string>;

before(() => {
  built = emitPackage();
});

describe("package root import graph", () => {
  for (const kind of ["source", "js", "dts"] as const) {
    it(`keeps the ${kind} root graph free of topic-bus and appkit`, () => {
      const graph = walk(entrypoint(".", kind), (file) => readGraphFile(file, kind));
      assert.ok(graph.files.size > 1, `the ${kind} root graph reached no modules`);

      const topicBusFiles = [...graph.files].filter(
        (file) => file.startsWith(TOPIC_BUS_SOURCE_DIR) || file.startsWith(TOPIC_BUS_BUILT_DIR),
      );
      assert.deepEqual(topicBusFiles, [], `the ${kind} root graph reaches topic-bus`);

      const direct = [...graph.packages].filter((name) => FORBIDDEN_PACKAGES.includes(name));
      assert.deepEqual(direct, [], `the ${kind} root graph imports a forbidden package`);

      for (const name of graph.packages) {
        const path = forbiddenDependencyPath(name, PACKAGE_DIR);
        assert.equal(path, undefined, `the ${kind} root graph reaches ${path?.join(" -> ")}`);
      }
    });
  }

  it("detects the lazy appkit import behind the topic-bus entrypoint", () => {
    const graph = walk(entrypoint("./topic-bus", "js"), (file) => readGraphFile(file, "js"));
    assert.ok(graph.packages.has("@databricks/appkit"));
  });

  it("finds the aliased vite dependency in the appkit dependency closure", () => {
    const path = forbiddenDependencyPath("@databricks/appkit", PACKAGE_DIR, [
      "vite",
      "rolldown-vite",
    ]);
    assert.deepEqual(path, ["@databricks/appkit", "vite (rolldown-vite)"]);
  });
});

/** Resolves a manifest export to its source, built JavaScript or declaration file. */
function entrypoint(subpath: string, kind: "source" | "js" | "dts"): string {
  if (kind === "source") {
    const source = manifest.exports?.[subpath];
    assert.ok(source, `package.json exports has no ${subpath}`);
    return resolve(PACKAGE_DIR, source);
  }
  const target = manifest.publishConfig?.exports?.[subpath];
  assert.ok(target, `publishConfig.exports has no ${subpath}`);
  return resolve(PACKAGE_DIR, kind === "js" ? target.default : target.types);
}

/** Reads a source file from disk or a built file from the in-memory emit. */
function readGraphFile(file: string, kind: "source" | "js" | "dts"): string | undefined {
  if (kind === "source") return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  return built.get(file);
}

/**
 * Follows every import edge in a module: static imports and re-exports
 * (including `export * as ns`), `import()` calls and types, `require()`,
 * `import x = require()` and triple-slash references. Relative edges recurse;
 * bare edges are recorded by package name.
 */
function walk(start: string, read: (file: string) => string | undefined): ImportGraph {
  const graph: ImportGraph = { files: new Set(), packages: new Set() };
  const pending = [start];
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (graph.files.has(file)) continue;
    const text = read(file);
    assert.ok(text !== undefined, `import graph references missing file ${file}`);
    graph.files.add(file);

    for (const specifier of moduleSpecifiers(file, text)) {
      if (specifier.startsWith(".")) {
        pending.push(resolveRelative(file, specifier, read));
      } else if (!isBuiltin(specifier)) {
        graph.packages.add(packageName(specifier));
      }
    }
  }
  return graph;
}

/**
 * Collects module specifiers from the syntax tree. `ts.preProcessFile` is not
 * used because it skips `export * as ns from` re-exports, which generated
 * barrels rely on.
 */
function moduleSpecifiers(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const specifiers = [
    ...source.referencedFiles.map((ref) =>
      ref.fileName.startsWith(".") ? ref.fileName : `./${ref.fileName}`,
    ),
    ...source.typeReferenceDirectives.map((ref) => ref.fileName),
  ];
  const literal = (node: ts.Node | undefined): void => {
    if (node && ts.isStringLiteralLike(node)) specifiers.push(node.text);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      literal(node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      literal(node.moduleReference.expression);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      literal(node.argument.literal);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isImport = callee.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(callee) && callee.text === "require";
      if (isImport || isRequire) literal(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers;
}

/** Maps a relative specifier to the file the graph holds for it. */
function resolveRelative(
  from: string,
  specifier: string,
  read: (file: string) => string | undefined,
): string {
  const target = resolve(dirname(from), specifier);
  const candidates = from.endsWith(".d.ts")
    ? [target.replace(/\.(js|ts)$/, ".d.ts"), `${target}.d.ts`]
    : [target, target.replace(/\.ts$/, ".js"), `${target}.js`];
  const found = candidates.find((candidate) => read(candidate) !== undefined);
  assert.ok(found, `cannot resolve ${specifier} from ${from}`);
  return found;
}

/** Returns the npm package name of a bare specifier, keeping scopes. */
function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
}

/**
 * Searches the declared dependency closure of an installed package for a
 * forbidden package and returns the dependency path that reaches it. The
 * isolated linker only resolves declared dependencies, so this closure bounds
 * what the package can import at runtime or through its types.
 */
function forbiddenDependencyPath(
  name: string,
  fromDir: string,
  forbidden: readonly string[] = FORBIDDEN_PACKAGES,
  path: string[] = [],
  seen = new Set<string>(),
): string[] | undefined {
  const chain = [...path, name];
  if (forbidden.includes(name)) return chain;
  const manifestPath = findInstalledManifest(name, fromDir);
  if (!manifestPath || seen.has(manifestPath)) return undefined;
  seen.add(manifestPath);

  const dependency = readManifest(manifestPath);
  const declared = {
    ...dependency.dependencies,
    ...dependency.peerDependencies,
    ...dependency.optionalDependencies,
  };
  for (const [child, range] of Object.entries(declared)) {
    const aliased = forbidden.find((target) => range.startsWith(`npm:${target}@`));
    if (aliased) return [...chain, `${child} (${aliased})`];
    const found = forbiddenDependencyPath(child, dirname(manifestPath), forbidden, chain, seen);
    if (found) return found;
  }
  return undefined;
}

/** Finds `node_modules/<name>/package.json` the way Node resolution would. */
function findInstalledManifest(name: string, fromDir: string): string | undefined {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name, "package.json");
    if (existsSync(candidate)) return realpathSync(candidate);
    if (dirname(dir) === dir) return undefined;
  }
}

/** Reads a package manifest. */
function readManifest(path: string): Manifest {
  return JSON.parse(readFileSync(path, "utf8")) as Manifest;
}

/** Emits the package with its own compiler options and returns the output in memory. */
function emitPackage(): Map<string, string> {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    join(PACKAGE_DIR, "tsconfig.json"),
    { incremental: false, tsBuildInfoFile: undefined },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) =>
        assert.fail(String(diagnostic.messageText)),
    },
  );
  assert.ok(parsed, "cannot parse tsconfig.json");
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const output = new Map<string, string>();
  const result = program.emit(undefined, (fileName, text) => {
    if (fileName.endsWith(".js") || fileName.endsWith(".d.ts")) output.set(resolve(fileName), text);
  });
  assert.equal(result.emitSkipped, false, "TypeScript emit was skipped");
  return output;
}
