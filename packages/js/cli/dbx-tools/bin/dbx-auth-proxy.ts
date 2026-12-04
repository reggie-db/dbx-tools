#!/usr/bin/env bun

import { runCliMain } from "../src/_cli-main.ts";
import { buildProgram } from "../src/auth-proxy/cli.ts";

await runCliMain(() => buildProgram("dbx-auth-proxy").parseAsync(process.argv));
