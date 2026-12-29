#!/usr/bin/env bun

import { runFeatureCli } from "../src/_cli-main.ts";

await runFeatureCli("graphiti", () => import("../src/graphiti/cli.ts"));
