import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { bin, bunExecutable, type BinContext } from "@dbx-tools/core";
import { z } from "zod";

/** Independently released native presentation engine name. */
export const PRESENTATION_ENGINE_NAME = "dbx-slides";
/** Pinned independently released native presentation engine tag. */
export const PRESENTATION_ENGINE_TAG = "v2026.12.8-dbx.1";
/** Source revision packaged by the pinned presentation engine release. */
export const PRESENTATION_ENGINE_REVISION = "a8639425e56e0b40bfed92d4ffe9a1b80715409a";

const PresentationEngineReleaseSchema = z
  .object({
    formatVersion: z.literal(1).describe("Release package manifest format version."),
    name: z.literal(PRESENTATION_ENGINE_NAME).describe("Released presentation engine name."),
    version: z
      .literal(PRESENTATION_ENGINE_TAG.slice(1))
      .describe("Released presentation engine version."),
    revision: z
      .literal(PRESENTATION_ENGINE_REVISION)
      .describe("Source revision packaged by the release."),
    platform: z
      .enum(["darwin", "linux"])
      .describe("Runtime operating system supported by this archive."),
    architecture: z
      .enum(["arm64", "x64"])
      .describe("Runtime processor architecture supported by this archive."),
    entrypoints: z
      .object({
        cli: z
          .literal("bin/dbx-slides")
          .describe("CLI path relative to the released package root."),
        skills: z
          .literal("skills")
          .describe("Skill directory relative to the released package root."),
      })
      .describe("Published presentation engine entrypoints."),
    contracts: z
      .object({
        describe: z
          .literal("contracts/describe.json")
          .describe("Action-description contract path."),
        manifest: z.literal("contracts/manifest.json").describe("Action manifest contract path."),
        mcpTools: z.literal("contracts/mcp-tools.json").describe("MCP tool contract path."),
        openapi: z.literal("contracts/openapi.json").describe("OpenAPI contract path."),
        llms: z.literal("contracts/llms.txt").describe("Concise language-model reference path."),
        llmsFull: z
          .literal("contracts/llms-full.txt")
          .describe("Complete language-model reference path."),
      })
      .describe("Published presentation engine contract files."),
    mcp: z
      .object({
        runtimeSchemaDialect: z
          .literal("http://json-schema.org/draft-07/schema#")
          .describe("JSON Schema dialect emitted by the MCP runtime."),
        repeatedInputSchemas: z
          .literal("ref")
          .describe("Representation used for repeated MCP input schemas."),
      })
      .describe("Published MCP schema contract."),
  })
  .passthrough()
  .describe("Manifest embedded in a dbx-slides release archive.");

const RELEASE_ASSETS: Readonly<Record<string, { readonly file: string; readonly sha256: string }>> =
  {
    "darwin-arm64": {
      file: "dbx-slides-2026.12.8-dbx.1-darwin-arm64.tar.gz",
      sha256: "c000a69e90da0b903d3bef438283e8d5d5035154ac1c97c00ca44011d50f0eee",
    },
    "linux-x64": {
      file: "dbx-slides-2026.12.8-dbx.1-linux-x64.tar.gz",
      sha256: "4df94955c33bcb00fe54dbb8a40c4c1153afbd40379f39f70512d28253cb0346",
    },
  };

/** Options for resolving the independently released presentation engine. */
export interface PresentationEngineOptions {
  /** Home directory containing the shared versioned engine cache. */
  readonly homeDirectory?: string;
}

/** Command and leading arguments for invoking the installed presentation engine. */
export interface PresentationEngineCommand {
  /** Bun executable used to run the released CLI module. */
  readonly command: string;
  /** Released CLI module arguments that precede the requested subcommand. */
  readonly args: readonly string[];
}

/** Install or reuse the pinned dbx-slides release through the shared executable owner. */
export async function ensurePresentationEngine(
  options: PresentationEngineOptions = {},
): Promise<BinContext> {
  const key = `${process.platform}-${process.arch}`;
  const home = options.homeDirectory ?? homedir();
  const root = join(home, `.${PRESENTATION_ENGINE_NAME}`, "releases", PRESENTATION_ENGINE_TAG);
  const packageRoot = join(root, PRESENTATION_ENGINE_NAME);
  const destination = {
    root,
    binDir: join(packageRoot, "bin"),
    path: join(packageRoot, "bin", PRESENTATION_ENGINE_NAME),
  };
  const installed = await bin.ensure(
    PRESENTATION_ENGINE_NAME,
    () => {
      const asset = RELEASE_ASSETS[key];
      if (!asset) {
        throw new Error(`dbx-slides ${PRESENTATION_ENGINE_TAG} does not support ${key}.`);
      }
      return {
        url: `https://github.com/reggie-db/dbx-slides/releases/download/${PRESENTATION_ENGINE_TAG}/${asset.file}`,
        sha256: asset.sha256,
      };
    },
    {
      destination,
      package: {
        entrypoint: `${PRESENTATION_ENGINE_NAME}/bin/${PRESENTATION_ENGINE_NAME}`,
        requiredPaths: [
          `${PRESENTATION_ENGINE_NAME}/release.json`,
          `${PRESENTATION_ENGINE_NAME}/apps/cli/dist/main.mjs`,
          `${PRESENTATION_ENGINE_NAME}/resources`,
          `${PRESENTATION_ENGINE_NAME}/skills`,
          `${PRESENTATION_ENGINE_NAME}/contracts/describe.json`,
          `${PRESENTATION_ENGINE_NAME}/contracts/manifest.json`,
          `${PRESENTATION_ENGINE_NAME}/contracts/mcp-tools.json`,
          `${PRESENTATION_ENGINE_NAME}/contracts/openapi.json`,
          `${PRESENTATION_ENGINE_NAME}/contracts/llms.txt`,
          `${PRESENTATION_ENGINE_NAME}/contracts/llms-full.txt`,
        ],
      },
      skipVersionCheck: true,
    },
  );
  const manifest = PresentationEngineReleaseSchema.parse(
    JSON.parse(await readFile(join(dirname(dirname(installed.path)), "release.json"), "utf8")),
  );
  if (manifest.platform !== process.platform || manifest.architecture !== process.arch) {
    throw new Error(
      `dbx-slides archive targets ${manifest.platform}-${manifest.architecture}, not ${key}.`,
    );
  }
  return installed;
}

/**
 * Resolve the released CLI through the active Bun runtime.
 *
 * The release's portable shell entrypoint invokes `bun` by name. Databricks Apps
 * starts Bun by absolute path and does not guarantee that directory is on PATH,
 * so library callers must use the runtime owner instead of the shell wrapper.
 */
export async function ensurePresentationEngineCommand(
  options: PresentationEngineOptions = {},
): Promise<PresentationEngineCommand> {
  const installed = await ensurePresentationEngine(options);
  return {
    command: bunExecutable(),
    args: [join(dirname(dirname(installed.path)), "apps", "cli", "dist", "main.mjs")],
  };
}
