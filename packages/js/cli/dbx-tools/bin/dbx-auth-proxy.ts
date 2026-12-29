#!/usr/bin/env bun

import { runFeatureCli } from "../src/_cli-main.ts";

await runFeatureCli("auth-proxy", () => import("../src/auth-proxy/cli.ts"));
