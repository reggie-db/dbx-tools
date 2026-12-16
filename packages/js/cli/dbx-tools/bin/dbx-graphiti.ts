#!/usr/bin/env bun

import { runCliMain } from "../src/_cli-main.ts";
import { prepareFeature } from "../src/_install.ts";

await runCliMain(async () => {
  await prepareFeature("graphiti");
  const { buildProgram } = await import("../src/graphiti/cli.ts");
  await buildProgram("dbx-graphiti").parseAsync(process.argv);
});
