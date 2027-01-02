#!/usr/bin/env -S bun
/** Attach the published package files of one version to its GitHub release. */
import { z } from "zod";
import { runTaskMain } from "./cli.ts";
import { publishReleaseAssets } from "../src/github-release.ts";
import { PUBLIC_NPM_REGISTRY_URL, PUBLIC_PYPI_INDEX_URL } from "../src/release-context.ts";

export const ReleaseAssetsOptionsSchema = z
  .object({
    version: z.string().trim().min(1).describe("Published release version"),
    tag: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Tag of the GitHub release, v<version> by default"),
    npmDirectory: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Directory containing published npm archives"),
    pypiDirectory: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Directory containing published Python distributions"),
    npmRegistry: z
      .string()
      .url()
      .default(PUBLIC_NPM_REGISTRY_URL)
      .describe("npm registry used to verify the archives"),
    pypiIndex: z
      .string()
      .url()
      .default(PUBLIC_PYPI_INDEX_URL)
      .describe("PyPI simple index used to verify the distributions"),
    allowUnserved: z
      .boolean()
      .default(false)
      .describe("Attach files the registry does not serve yet; only for files just published"),
    dryRun: z.boolean().default(false).describe("Check everything without writing to GitHub"),
  })
  .refine((options) => options.npmDirectory || options.pypiDirectory, {
    message: "At least one publication directory is required",
  })
  .describe("Attach published package files to a GitHub release");

/** Parse task options and attach the verified files to the release. */
export const main = await runTaskMain(import.meta, ReleaseAssetsOptionsSchema, async (options) => {
  await publishReleaseAssets({ ...options, tag: options.tag ?? `v${options.version}` });
});
