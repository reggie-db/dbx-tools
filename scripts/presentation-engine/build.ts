import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir, copyFile, cp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

const SOURCE_URL = "https://github.com/Kevin-Liu-01/Turboslide.git";
const SOURCE_REVISION = "61a3e1e6a647ea64f769be2d3fee4210da52fed6";
const artifactRoot = resolve(import.meta.dir, "../../vendor/turboslide-engine");
const version = (await readFile(resolve(import.meta.dir, "../../VERSION"), "utf8")).trim();
const sourceOption = process.argv.indexOf("--source");
const suppliedSource = sourceOption < 0 ? undefined : process.argv[sourceOption + 1];
const groupOption = process.argv.indexOf("--group");
const selectedGroup = groupOption < 0 ? undefined : process.argv[groupOption + 1];
const runtimeResourcesDirectory = "resources";

function run(command: string, args: string[], cwd?: string): string {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

const temporaryDirectory = await mkdtemp(join(tmpdir(), "dbx-presentation-engine-"));
const source = join(temporaryDirectory, "source");

try {
  if (suppliedSource) {
    const checkout = resolve(suppliedSource);
    if (run("git", ["rev-parse", "HEAD"], checkout) !== SOURCE_REVISION) {
      throw new Error(`The presentation engine source must be at ${SOURCE_REVISION}.`);
    }
    await mkdir(source);
    const archive = join(temporaryDirectory, "source.tar");
    run("git", ["archive", "--format=tar", `--output=${archive}`, SOURCE_REVISION], checkout);
    run("tar", ["-xf", archive, "-C", source]);
  } else {
    run("git", ["clone", "--quiet", "--no-checkout", SOURCE_URL, source]);
    run("git", ["checkout", "--quiet", SOURCE_REVISION], source);
  }
  run(
    "git",
    ["apply", resolve(import.meta.dir, "patches/0001-injected-render-resources.patch")],
    source,
  );
  run(
    process.execPath,
    [
      "install",
      "--filter",
      "@turboslide/schema",
      "--filter",
      "@turboslide/render",
      "--filter",
      "@turboslide/viewer",
      "--filter",
      "@turboslide/export",
      "--filter",
      "@turboslide/cli",
    ],
    source,
  );
  const viewerEntry = join(source, "dbx-viewer.ts");
  await writeFile(viewerEntry, (await readFile(resolve(import.meta.dir, "viewer-entry.ts.txt"), "utf8"))
    .replaceAll("__DBX_RUNTIME_RESOURCES__", runtimeResourcesDirectory));

  const groups = [
    {
      name: "schema",
      target: "browser" as const,
      entries: [
        "schema/src/deck.ts",
        "schema/src/ids.ts",
        "schema/src/mutations.ts",
        "schema/src/reduce.ts",
        "schema/src/validate.ts",
      ],
      dependencies: { zod: "4.6.7" },
    },
    {
      name: "browser",
      target: "browser" as const,
      entries: ["render/src/slide.ts", "render/src/standalone.ts", "viewer/src/Editor.tsx"],
      dependencies: {
        "@paper-design/shaders": "0.0.78",
        zod: "4.6.7",
      },
      peerDependencies: {
        "@dbx-tools/presentation-engine-schema": version,
        react: "^19.0.0",
        "react-dom": "^19.0.0",
      },
      external: [] as string[],
    },
    {
      name: "server",
      target: "bun" as const,
      entries: [
        "export/src/pptx/build.ts",
        "export/src/scene/extract.ts",
        "export/src/pdf/build.ts",
      ],
      dependencies: {
        dompurify: "3.4.16",
        jsdom: "26.1.0",
        jszip: "3.10.2",
        "playwright-core": "1.62.1",
        pptxgenjs: "4.0.1",
        sharp: "0.35.5",
        zod: "4.6.7",
      },
      external: [] as string[],
    },
  ];

  if (groupOption >= 0 && !groups.some((entry) => entry.name === selectedGroup)) {
    throw new Error(`--group must name ${groups.map((entry) => entry.name).join(", ")}.`);
  }
  for (const group of groups.filter((entry) => !selectedGroup || entry.name === selectedGroup)) {
    const output = join(artifactRoot, group.name);
    await rm(output, { recursive: true, force: true });
    await mkdir(output, { recursive: true });
    const entrypoints = group.entries.map((entry) => join(source, "packages", entry));
    const result = await Bun.build({
      entrypoints,
      outdir: join(output, "dist"),
      target: group.target,
      format: "esm",
      splitting: true,
      minify: true,
      external: [
        ...Object.keys(group.dependencies),
        ...Object.keys(group.peerDependencies ?? {}),
        ...(group.external ?? []),
      ],
      naming: "[dir]/[name].[ext]",
    });
    if (!result.success) {
      throw new Error(`${group.name} bundle failed: ${result.logs.map(String).join("\n")}`);
    }
    if (group.name === "server") {
      const resources = join(output, "dist", runtimeResourcesDirectory);
      for (const asset of [
        "theme/src/gt-ink-paper",
        "theme/assets",
        "fonts/assets",
      ]) {
        const destination = join(resources, asset);
        await mkdir(resolve(destination, ".."), { recursive: true });
        await cp(join(source, "packages", asset), destination, { recursive: true });
      }
      await mkdir(join(resources, "fonts/src"), { recursive: true });
      await copyFile(join(source, "packages/fonts/src/inter.css"), join(resources, "fonts/src/inter.css"));
      const viewerResult = await Bun.build({
        entrypoints: [viewerEntry],
        outdir: join(output, "dist"),
        target: "node",
        format: "esm",
        minify: true,
        external: Object.keys(group.dependencies),
        naming: "viewer.[ext]",
      });
      if (!viewerResult.success) {
        throw new Error(`server viewer bundle failed: ${viewerResult.logs.map(String).join("\n")}`);
      }
      await copyFile(
        join(source, "packages/viewer/standalone/runtime.ts"),
        join(output, "dist/runtime.ts"),
      );
      const mcpResult = await Bun.build({
        entrypoints: [join(source, "apps/cli/src/main.ts")],
        outdir: join(output, "dist"),
        target: "bun",
        format: "esm",
        minify: true,
        external: Object.keys(group.dependencies),
        naming: "mcp.[ext]",
        banner: `import { fileURLToPath as dbxResourcePath } from "node:url"; process.env.TURBOSLIDE_PACKAGES_DIR ??= dbxResourcePath(new URL("./${runtimeResourcesDirectory}/", import.meta.url));`,
      });
      if (!mcpResult.success) {
        throw new Error(`server MCP bundle failed: ${mcpResult.logs.map(String).join("\n")}`);
      }
    }
    const outputPrefix =
      group.name === "schema" ? "schema/src/" : group.name === "server" ? "export/src/" : "";
    if (group.name === "schema") {
      const typeConfig = join(source, "packages/schema/dbx-library-types.json");
      try {
        await writeFile(
          typeConfig,
          `${JSON.stringify(
            {
              extends: "./tsconfig.json",
              compilerOptions: {
                lib: ["ES2023", "DOM"],
                rootDir: "src",
                outDir: join(output, "types"),
                declarationMap: false,
                tsBuildInfoFile: join(temporaryDirectory, "schema.tsbuildinfo"),
              },
              include: ["src/**/*.ts"],
              exclude: ["src/**/*.test.ts", "src/**/__tests__/**"],
            },
            null,
            2,
          )}\n`,
        );
        run(process.execPath, ["x", "tsc", "-p", typeConfig], source);
      } finally {
        await rm(typeConfig, { force: true });
      }
    }
    if (group.name === "browser") {
      const editorTypes = join(output, "types/viewer/src/Editor.d.ts");
      await mkdir(resolve(editorTypes, ".."), { recursive: true });
      await writeFile(
        editorTypes,
        `import type { ReactNode } from "react";
import type { DeckDocument } from "@dbx-tools/presentation-engine-schema/deck";
export interface EditorProps {
  document: DeckDocument;
  slideId: string;
  theme: string;
  assetBase: string;
  stageSize: { width: number; height: number };
  index: number;
  total: number;
  present?: boolean;
  narrow: boolean;
  dispatch: (id: string, input: Record<string, unknown>) => Promise<unknown> | unknown;
  onError?: (error: unknown) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  overlay?: (view: unknown) => ReactNode;
}
export declare function Editor(props: EditorProps): ReactNode;
`,
      );
    }
    const exports = Object.fromEntries(
      group.entries.map((entry) => [
        `./${entry.slice(outputPrefix.length).replace(/\.(tsx?|jsx?)$/, "")}`,
        group.name === "schema"
          ? {
              types: `./types/${entry.slice(outputPrefix.length).replace(/\.(tsx?|jsx?)$/, ".d.ts")}`,
              default: `./dist/${entry.slice(outputPrefix.length).replace(/\.(tsx?|jsx?)$/, ".js")}`,
            }
          : group.name === "browser" && entry === "viewer/src/Editor.tsx"
            ? {
                types: "./types/viewer/src/Editor.d.ts",
                default: "./dist/viewer/src/Editor.js",
              }
            : `./dist/${entry.slice(outputPrefix.length).replace(/\.(tsx?|jsx?)$/, ".js")}`,
      ]),
    );
    if (group.name === "browser") exports["./editor.css"] = "./dist/viewer/src/Editor.css";
    if (group.name === "server") exports["./mcp"] = "./dist/mcp.js";
    if (group.name === "server") exports["./viewer"] = "./dist/viewer.js";
    await writeFile(
      join(output, "package.json"),
      `${JSON.stringify(
        {
          name: `@dbx-tools/presentation-engine-${group.name}`,
          version,
          type: "module",
          license: "MIT",
          exports,
          dependencies: group.dependencies,
          ...("peerDependencies" in group ? { peerDependencies: group.peerDependencies } : {}),
          files: [
            "dist",
            ...(group.name === "schema" || group.name === "browser" ? ["types"] : []),
            "LICENSE",
            "THIRD_PARTY_NOTICES.md",
          ],
        },
        null,
        2,
      )}\n`,
    );
    await copyFile(join(source, "LICENSE"), join(output, "LICENSE"));
    await copyFile(join(source, "THIRD_PARTY_NOTICES.md"), join(output, "THIRD_PARTY_NOTICES.md"));
  }
  await writeFile(
    join(artifactRoot, "source.json"),
    `${JSON.stringify({ url: SOURCE_URL, revision: SOURCE_REVISION, bunVersion: Bun.version }, null, 2)}\n`,
  );
  const license = await readFile(join(source, "LICENSE"), "utf8");
  if (!license.startsWith("MIT License")) throw new Error("Expected the upstream MIT license.");
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
