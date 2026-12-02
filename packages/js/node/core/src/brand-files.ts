/**
 * Node-only discovery and file loading for the shared brand context.
 *
 * This module owns repository-wide brand file discovery, YAML/JSON loading,
 * validation, defaulting, and relative asset resolution. Reuse it instead of
 * teaching each CLI or docs generator how to locate and parse brand files. The
 * browser-safe contract itself remains owned by `@dbx-tools/shared-core`.
 *
 * @module
 */
import { readFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import {
  BrandContextSchema,
  defaultBrandContext,
  parseBrandContext,
  type BrandContext,
} from "@dbx-tools/shared-core";
import { z } from "zod";
import { statSync } from "./file.ts";
import { resolveProjectRoots } from "./project-utils.ts";

const BRAND_CONTEXT_FILES = [
  "branding/brand.yaml",
  "branding/brand.yml",
  "branding/brand.json",
  "brand.yaml",
  "brand.yml",
  "brand.json",
] as const;

/** Find a conventional YAML or JSON brand file from known project roots. */
export function findBrandContextFile(cwd: string = process.cwd()): string | undefined {
  for (const root of resolveProjectRoots(cwd)) {
    for (const candidate of BRAND_CONTEXT_FILES) {
      const path = resolve(root, candidate);
      if (statSync(path)?.isFile()) return path;
    }
  }
  return undefined;
}

/** Read and validate one `.yaml`, `.yml`, or `.json` brand context file. */
export async function loadBrandContextFile(path: string): Promise<BrandContext> {
  const source = await readFile(path, "utf8");
  const extension = extname(path).toLowerCase();
  let input: unknown;

  if (extension === ".json") {
    input = JSON.parse(source) as unknown;
  } else if (extension === ".yaml" || extension === ".yml") {
    const { parse } = await import("yaml");
    input = parse(source) as unknown;
  } else {
    throw new Error(`Unsupported brand context format: ${extension || "no extension"}`);
  }

  return parseBrandContext(input);
}

/**
 * Discover and load a brand context. Missing files resolve to dbx tools defaults;
 * malformed files fail with their parser or Zod validation error.
 */
export async function loadBrandContext(cwd: string = process.cwd()): Promise<BrandContext> {
  const path = findBrandContextFile(cwd);
  return path ? loadBrandContextFile(path) : defaultBrandContext;
}

/** JSON Schema representation for docs and structured-output consumers. */
export function brandContextJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(BrandContextSchema) as Record<string, unknown>;
}

/** Stable prompt block for an LLM that needs the repository brand context. */
export function brandContextPrompt(context: BrandContext = defaultBrandContext): string {
  return [
    `Use the following ${context.name} brand context for names, visual choices, and writing voice.`,
    "Treat explicit task instructions as higher priority than this context.",
    "",
    JSON.stringify(context, null, 2),
  ].join("\n");
}

/** Resolve a relative asset reference against the brand file that declared it. */
export function resolveBrandAssetPath(brandFile: string, asset: string): string {
  if (
    isAbsolute(asset) ||
    asset.startsWith("@") ||
    asset.startsWith("//") ||
    /^[a-z][a-z\d+.-]*:/i.test(asset)
  ) {
    return asset;
  }
  return resolve(dirname(brandFile), asset);
}
