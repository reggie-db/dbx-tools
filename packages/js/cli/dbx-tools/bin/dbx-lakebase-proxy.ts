#!/usr/bin/env node

import { runFeatureCli } from "../src/_cli-main.ts";

await runFeatureCli("lakebase-proxy", () => import("../src/lakebase-proxy/cli.ts"));
