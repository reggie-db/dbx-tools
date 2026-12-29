#!/usr/bin/env bun

import { runFeatureCli } from "../src/_cli-main.ts";

await runFeatureCli("model-gateway", () => import("../src/model-gateway/cli.ts"));
