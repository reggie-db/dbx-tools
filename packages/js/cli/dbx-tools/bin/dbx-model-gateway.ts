#!/usr/bin/env bun

import { runCliMain } from "../src/_cli-main.ts";
import { prepareFeature } from "../src/_install.ts";

await runCliMain(async () => {
  await prepareFeature("model-gateway");
  const { buildProgram } = await import("../src/model-gateway/cli.ts");
  await buildProgram("dbx-model-gateway").parseAsync(process.argv);
});
