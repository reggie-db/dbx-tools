#!/usr/bin/env bun

import { configUtils } from "@dbx-tools/core";
import { runCliMain } from "../src/_cli-main.ts";
import { prepareFeature } from "../src/_install.ts";

await runCliMain(async () => {
  await prepareFeature("genie");
  const { RUNNER_OPTIONS_KEY, runGenieCodeChild } = await import("../src/genie-code/runner.ts");
  if (configUtils.resolveValue(RUNNER_OPTIONS_KEY, { sources: "env" })) {
    await runGenieCodeChild();
  } else {
    const { buildProgram } = await import("../src/genie-code/cli.ts");
    await buildProgram("dbx-genie").parseAsync(process.argv);
  }
});
