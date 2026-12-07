import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import ts from "typescript";

const root = resolve(import.meta.dir, "../..");
const engine = join(root, "vendor/turboslide-engine");
const browserPackages = ["schema", "browser"] as const;
const browserDependencies = new Set(["@paper-design/shaders", "react", "react-dom", "zod"]);
const excludedModules = /(?:^|\/)(?:studio|chrome|rooms?|accounts?|realtime|store|cli)(?:\/|$)/i;

async function files(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory()
        ? files(path)
        : Promise.resolve(entry.name.endsWith(".js") ? [path] : []);
    }),
  );
  return nested.flat();
}

function inspectImports(text: string, path: string): void {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const inspect = (node: ts.Node): void => {
    let specifier: string | undefined;
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifier = node.moduleSpecifier.text;
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specifier = node.arguments[0].text;
    }
    if (specifier) {
      if (
        specifier.startsWith("node:") ||
        excludedModules.test(specifier) ||
        specifier.startsWith("@turboslide/") ||
        specifier.startsWith("@dbx-tools/presentation-engine-server")
      ) {
        throw new Error(`${path} imports an excluded module: ${specifier}`);
      }
      const dependency = specifier.startsWith("@")
        ? specifier.split("/").slice(0, 2).join("/")
        : specifier.split("/")[0];
      if (!specifier.startsWith(".") && !browserDependencies.has(dependency)) {
        throw new Error(`${path} imports an undeclared browser dependency: ${specifier}`);
      }
    }
    ts.forEachChild(node, inspect);
  };
  inspect(source);
}

for (const specifier of [
  "node:fs",
  "@turboslide/studio",
  "@turboslide/rooms",
  "@dbx-tools/presentation-engine-server/pdf/build",
]) {
  let rejected = false;
  try {
    inspectImports(`import "${specifier}";`, "boundary-fixture.js");
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error(`Browser boundary failed to reject ${specifier}`);
}

for (const name of browserPackages) {
  const manifest = JSON.parse(await readFile(join(engine, name, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
    exports: Record<string, unknown>;
  };
  for (const dependency of Object.keys(manifest.dependencies)) {
    if (!browserDependencies.has(dependency))
      throw new Error(`${name} has a non-browser dependency: ${dependency}`);
  }
  for (const entry of Object.keys(manifest.exports)) {
    if (excludedModules.test(entry))
      throw new Error(`${name} exposes an excluded application entry: ${entry}`);
  }
  for (const path of await files(join(engine, name, "dist"))) {
    inspectImports(await readFile(path, "utf8"), path);
  }
}

const shared = JSON.parse(
  await readFile(join(root, "packages/js/shared/presentation/package.json"), "utf8"),
) as { dependencies: Record<string, string> };
const ui = JSON.parse(
  await readFile(join(root, "packages/js/ui/presentation/package.json"), "utf8"),
) as { dependencies: Record<string, string> };
for (const [name, manifest] of [
  ["shared-presentation", shared],
  ["ui-presentation", ui],
] as const) {
  for (const dependency of Object.keys(manifest.dependencies)) {
    if (
      dependency === "@dbx-tools/presentation-engine-server" ||
      dependency === "@dbx-tools/presentation" ||
      dependency === "@dbx-tools/appkit-presentation"
    ) {
      throw new Error(`${name} depends on a server presentation package: ${dependency}`);
    }
  }
}

console.log("Presentation browser entrypoints and package boundaries are isolated.");
