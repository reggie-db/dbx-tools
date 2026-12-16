#!/usr/bin/env bun

import { runCliMain } from "../src/_cli-main.ts";
import { prepareFeature } from "../src/_install.ts";

await runCliMain(async () => {
  await prepareFeature("auth-proxy");
  const { buildProgram } = await import("../src/auth-proxy/cli.ts");
  await buildProgram("dbx-auth-proxy").parseAsync(process.argv);
});
