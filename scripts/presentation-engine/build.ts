import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

const SOURCE_URL = "https://github.com/Kevin-Liu-01/Turboslide.git";
const SOURCE_REVISION = "61a3e1e6a647ea64f769be2d3fee4210da52fed6";
const artifactRoot = resolve(import.meta.dir, "../../vendor/turboslide-engine");
const version = (await readFile(resolve(import.meta.dir, "../../VERSION"), "utf8")).trim();
const sourceOption = process.argv.indexOf("--source");
const suppliedSource = sourceOption < 0 ? undefined : process.argv[sourceOption + 1];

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

  for (const group of groups) {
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
      const mcpResult = await Bun.build({
        entrypoints: [join(source, "apps/cli/src/main.ts")],
        outdir: join(output, "dist"),
        target: "bun",
        format: "esm",
        minify: true,
        external: Object.keys(group.dependencies),
        naming: "mcp.[ext]",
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
