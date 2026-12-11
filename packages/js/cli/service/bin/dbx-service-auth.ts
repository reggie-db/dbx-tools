#!/usr/bin/env bun

import { runDatabricksServiceAuthCli } from "../src/databricks/service-auth.ts";

await runDatabricksServiceAuthCli(process.argv.slice(2));
