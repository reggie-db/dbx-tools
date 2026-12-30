/**
 * Root `tsconfig.base.json` and `tsconfig.json` for the projenrc program.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { isRecord } from "@dbx-tools/shared-core";
import { Component, type Project, javascript, typescript } from "projen";

/**
 * Repository-local incremental TypeScript state for one project/config name,
 * relative to the directory holding the config (the project directory by default).
 */
export function tsBuildInfoFile(project: Project, name = "project", configDirectory = "."): string {
  const projectPath = relative(project.root.outdir, project.outdir).replaceAll("\\", "/");
  const identifier = [projectPath || "root", name].filter(Boolean).join("-").replaceAll("/", "-");
  return relative(
    resolve(project.outdir, configDirectory),
    resolve(project.root.outdir, ".tmp", "tsbuildinfo", `${identifier}.tsbuildinfo`),
  ).replaceAll("\\", "/");
}

/** Whether a directory holds TypeScript sources a test config would type-check. */
export function hasTypeScriptSources(directory: string): boolean {
  if (!existsSync(directory)) return false;
  return readdirSync(directory, { recursive: true, encoding: "utf8" }).some(
    (path) => /\.tsx?$/.test(path) && !path.split(/[\\/]/).includes("node_modules"),
  );
}

function buildInfoPath(file: string): string | undefined {
  const parsed: unknown = Bun.JSONC.parse(readFileSync(file, "utf8"));
  const options = isRecord(parsed) ? parsed.compilerOptions : undefined;
  const value = isRecord(options) ? options.tsBuildInfoFile : undefined;
  return typeof value === "string" && value.trim() ? resolve(dirname(file), value) : undefined;
}

/**
 * The test config of a self-synthesized workspace member (`test/tsconfig.json`),
 * when it has sources and its own incremental state. A test config that inherits
 * the member's build-info file would overwrite it in the same `tsc --build`.
 */
export function memberTestTsconfig(memberDirectory: string): string | undefined {
  const main = join(memberDirectory, "tsconfig.json");
  const test = join(memberDirectory, "test", "tsconfig.json");
  if (!existsSync(main) || !existsSync(test)) return undefined;
  if (!hasTypeScriptSources(join(memberDirectory, "test"))) return undefined;
  const info = buildInfoPath(test);
  return info && info !== buildInfoPath(main) ? test : undefined;
}

/** Consumer overrides for the repository-root TypeScript program. */
export interface DBXToolsRootTsconfigOptions {
  readonly compilerOptions?: javascript.TypeScriptCompilerOptions;
  readonly include?: readonly string[];
}

/**
 * Compiler options for the ROOT program only (`.projenrc.ts` + the engine as
 * seen from the root). Each package owns its own projen-generated
 * `tsconfig.json` (scope `lib`/`jsx`/`types` overlaid on projen's defaults), so
 * this base does not feed packages - it just gives the projenrc/editor program
 * a sane ESM config. `lib` is set narrowly in the root `tsconfig.json`.
 */
const BASE_COMPILER_OPTIONS: javascript.TypeScriptCompilerOptions = {
  target: "ESNext",
  module: "ESNext",
  moduleResolution: javascript.TypeScriptModuleResolution.BUNDLER,
  moduleDetection: javascript.TypeScriptModuleDetection.FORCE,
  allowJs: true,
  esModuleInterop: true,
  resolveJsonModule: true,
  isolatedModules: true,
  allowImportingTsExtensions: true,
  noEmit: true,
  strict: true,
  skipLibCheck: true,
  forceConsistentCasingInFileNames: true,
  noUncheckedIndexedAccess: true,
  noImplicitOverride: true,
  noFallthroughCasesInSwitch: true,
  incremental: true,
  tsBuildInfoFile: ".tmp/tsbuildinfo/root.tsbuildinfo",
};

/** Root-owned TypeScript sources: the projenrc entry point, root tests, and repository scripts. */
const ROOT_INCLUDE = [".projenrc.ts", "test/**/*.ts", "test/**/*.tsx", "scripts/**/*.ts"];

/**
 * Emits `tsconfig.base.json` and `tsconfig.json` for the monorepo root program.
 * Packages type-check against their own projen-generated tsconfigs via `compile`.
 */
export class DBXToolsRootTsconfig extends Component {
  /** Shared compiler floor inherited by the root program. */
  readonly base?: javascript.TypescriptConfig;

  /** Root program config inherited by the generated Projen config. */
  readonly config?: javascript.TypescriptConfig;

  constructor(scope: Project, options: DBXToolsRootTsconfigOptions = {}) {
    super(scope);

    if (scope instanceof typescript.TypeScriptProject) {
      return;
    }

    this.base = new javascript.TypescriptConfig(scope, {
      fileName: "tsconfig.base.json",
      compilerOptions: BASE_COMPILER_OPTIONS,
    });
    this.config = new javascript.TypescriptConfig(scope, {
      extends: javascript.TypescriptConfigExtends.fromTypescriptConfigs([this.base]),
      compilerOptions: {
        lib: ["ESNext"],
        types: ["node", "bun"],
        jsx: javascript.TypeScriptJsxMode.REACT_JSX,
        ...options.compilerOptions,
      },
      include: [...new Set([...ROOT_INCLUDE, ...(options.include ?? [])])],
      exclude: ["node_modules", "**/dist", "**/node_modules"],
    });
  }
}
