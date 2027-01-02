#!/usr/bin/env -S bun
/** Build selected Python workspace distributions for the release workflow to publish. */
import { z } from "zod";
import { runTaskMain, taskCommand, taskOptions, taskPositionals } from "./cli.ts";
import { buildPythonProjects } from "../src/python-packaging.ts";

/** Options for building Python release distributions. */
export const PublishPythonOptionsSchema = z.object({
  root: z.string().trim().min(1).default("packages/py").describe("Python workspace package root"),
  package: z
    .array(z.string().trim().min(1))
    .default([])
    .describe("Repeatable Python package directory to build"),
  output: z.string().trim().min(1).describe("Build distributions into this directory"),
  packageDirectories: z
    .boolean()
    .default(false)
    .describe("Keep each package's distributions in its own output directory"),
});

/** Parse task options and build Python workspace distributions. */
export async function main(args: string[] = process.argv.slice(2)): Promise<void> {
  const command = taskCommand(
    import.meta.url,
    "Build Python workspace distributions",
    PublishPythonOptionsSchema,
  ).argument("<version>", "Python package version");
  const options = await taskOptions(command, PublishPythonOptionsSchema, args);
  const version = String(taskPositionals(command)[0]);
  buildPythonProjects({
    output: options.output,
    packages: options.package.length ? options.package : undefined,
    packageDirectories: options.packageDirectories,
    root: options.root,
    version,
  });
}

await runTaskMain(import.meta, main);
