#!/usr/bin/env node

import { runCliMain } from "../src/_cli-main.ts";
import { prepareFeature } from "../src/_install.ts";

await runCliMain(async () => {
  await prepareFeature("lakebase-proxy");
  const { buildProgram } = await import("../src/lakebase-proxy/cli.ts");
  await buildProgram("dbx-lakebase-proxy").parseAsync(process.argv);
});
