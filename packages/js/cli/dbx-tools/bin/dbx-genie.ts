#!/usr/bin/env bun

import { configUtils } from "@dbx-tools/core";
import { runFeatureCli } from "../src/_cli-main.ts";

await runFeatureCli("genie", async () => {
  const { RUNNER_OPTIONS_KEY, runGenieCodeChild } = await import("../src/genie-code/runner.ts");
  if (configUtils.resolveValue(RUNNER_OPTIONS_KEY, { sources: "env" })) {
    return { buildProgram: () => ({ parseAsync: () => runGenieCodeChild() }) };
  }
  return import("../src/genie-code/cli.ts");
});
