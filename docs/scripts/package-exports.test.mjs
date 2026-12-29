import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolvePackageTypeScriptExports } from "./package-exports.mjs";
import { discoverJavaScriptPackages } from "./repository-docs.mjs";

const temporaryDirectories = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { force: true, recursive: true });
  }
});

function packageFixture(manifest, files = []) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dbx-tools-package-exports-"));
  temporaryDirectories.push(directory);
  for (const file of files) {
    const destination = path.join(directory, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, "export const value = true;\n");
  }
  const manifestPath = path.join(directory, "package.json");
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifestPath;
}

describe("resolvePackageTypeScriptExports", () => {
  test("package README code imports address published package exports", () => {
    const packages = discoverJavaScriptPackages(process.cwd());
    const exportsByPackage = new Map(
      packages.map((pkg) => [
        pkg.name,
        new Set(resolvePackageTypeScriptExports(pkg.manifest).map((entry) => entry.importPath)),
      ]),
    );
    for (const pkg of packages) {
      const markdown = fs.readFileSync(pkg.readme, "utf8");
      const code = [...markdown.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)]
        .map((match) => match[1])
        .join("\n");
      for (const match of code.matchAll(
        /(?:from\s*|import\s*\(|require\s*\()\s*["'](@dbx-tools\/[^"']+)["']/g,
      )) {
        const importPath = match[1];
        const owner = importPath.split("/").slice(0, 2).join("/");
        const exports = exportsByPackage.get(owner);
        if (!exports || /\.(?:css|svg|json)$/.test(importPath)) continue;
        expect(
          exports.has(importPath),
          `${pkg.relDir}/README.md imports unexported ${importPath}`,
        ).toBe(true);
      }
    }
  });

  test("resolves root, subpath, and conditional TypeScript targets", () => {
    const manifest = packageFixture(
      {
        name: "@scope/example",
        exports: {
          ".": {
            types: "./src/index.ts",
            default: "./dist/index.js",
          },
          "./browser": [{ types: "./missing/browser.d.ts" }, { import: "./src/browser.ts" }],
          "./styles.css": "./src/styles.css",
          "./package.json": "./package.json",
        },
      },
      ["src/index.ts", "src/browser.ts", "src/styles.css"],
    );

    expect(resolvePackageTypeScriptExports(manifest)).toEqual([
      expect.objectContaining({
        subpath: ".",
        importPath: "@scope/example",
        target: "./src/index.ts",
      }),
      expect.objectContaining({
        subpath: "./browser",
        importPath: "@scope/example/browser",
        target: "./src/browser.ts",
      }),
    ]);
  });

  test("rejects targets outside the package", () => {
    const manifest = packageFixture({
      name: "@scope/example",
      exports: { ".": "./../outside.ts" },
    });

    expect(() => resolvePackageTypeScriptExports(manifest)).toThrow("escapes its package");
  });

  test("expands wildcard TypeScript targets and lets exact subpaths win", () => {
    const manifest = packageFixture(
      {
        name: "@scope/example",
        exports: {
          "./exact": "./src/exact/index.ts",
          "./*": "./src/*/index.ts",
        },
      },
      ["src/exact/index.ts", "src/example/index.ts", "src/example/wasm/index.ts"],
    );

    expect(
      resolvePackageTypeScriptExports(manifest).map(({ subpath, relativeFile }) => ({
        subpath,
        relativeFile,
      })),
    ).toEqual([
      { subpath: "./exact", relativeFile: "src/exact/index.ts" },
      { subpath: "./example", relativeFile: "src/example/index.ts" },
      { subpath: "./example/wasm", relativeFile: "src/example/wasm/index.ts" },
    ]);
  });

  test("uses only the published ui-mastra root and folder barrels, including the router entrypoint", () => {
    const manifest = path.resolve("packages/js/ui/mastra/package.json");

    expect(
      resolvePackageTypeScriptExports(manifest).map(({ subpath, relativeFile }) => ({
        subpath,
        relativeFile,
      })),
    ).toEqual([
      { subpath: ".", relativeFile: "index.ts" },
      { subpath: "./react", relativeFile: "index.react.ts" },
      { subpath: "./router", relativeFile: "index.router.ts" },
      { subpath: "./support", relativeFile: "index.support.ts" },
    ]);
  });
});
