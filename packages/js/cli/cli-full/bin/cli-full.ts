#!/usr/bin/env bun

import { runCliMain } from "@dbx-tools/cli";
import { runCli } from "../src/cli.ts";

await runCliMain(() => runCli(process.argv));
