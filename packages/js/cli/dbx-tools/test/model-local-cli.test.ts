import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import type {
  EnsureLocalModelRequest,
  LocalModelOptions,
  LocalModels,
} from "@dbx-tools/model-local";

import { buildProgram } from "../src/model-local/cli.ts";

async function run(args: string[], status: "ready" | "unavailable" = "ready") {
  const requests: EnsureLocalModelRequest[] = [];
  const settings: LocalModelOptions[] = [];
  const results: unknown[] = [];
  let closed = 0;
  const calls: string[] = [];
  await buildProgram("dbx model-local", {
    createLocalModels: (options = {}) => {
      settings.push(options);
      return {
        ensure: async (request: EnsureLocalModelRequest) => {
          requests.push(request);
          return { status };
        },
        inspect: async (model: string) => (calls.push(`inspect:${model}`), { model }),
        status: async () => (calls.push("status"), {}),
        unload: async (model?: string) => (calls.push(`unload:${model ?? "all"}`), []),
        close: async () => {
          closed += 1;
        },
      } as unknown as LocalModels;
    },
    waitForSignal: async () => undefined,
    writeProgress: () => undefined,
    writeResult: (value) => results.push(value),
  }).parseAsync(args, { from: "user" });
  return { requests, settings, results, closed, calls };
}

describe("model-local CLI", () => {
  afterEach(() => {
    process.exitCode = 0;
  });

  it("binds settings and download flags from the package schemas", async () => {
    const { requests, settings, closed } = await run([
      "ensure",
      "chat",
      "embed",
      "--listen",
      "127.0.0.1:11500",
      "--no-install",
      "--force",
    ]);
    assert.deepEqual(
      requests.map((request) => [request.model, request.install, request.defaultChecks?.length]),
      [
        ["chat", false, 2],
        ["embed", false, 2],
      ],
    );
    assert.deepEqual(settings[0]?.listen, { scheme: "tcp", host: "127.0.0.1", port: 11500 });
    assert.equal(closed, 1);
  });

  it("serves ready models until signalled and prints one result", async () => {
    const { results, closed } = await run(["serve", "chat"]);
    assert.deepEqual(results, [[{ requested: "chat", status: "ready" }]]);
    assert.equal(closed, 1);
  });

  it("routes status, check and unload to the connection", async () => {
    const calls: string[] = [];
    for (const args of [["status"], ["check", "chat"], ["unload"], ["unload", "chat"]]) {
      calls.push(...(await run(args)).calls);
    }
    assert.deepEqual(calls, ["status", "inspect:chat", "unload:all", "unload:chat"]);
  });

  it("keeps the package defaults and fails when a model is unavailable", async () => {
    const { requests, results } = await run(["serve", "chat"], "unavailable");
    assert.equal(requests[0]?.install, undefined);
    assert.equal(requests[0]?.defaultChecks, undefined);
    assert.equal(process.exitCode, 1);
    assert.deepEqual(results, [[{ requested: "chat", status: "unavailable" }]]);
  });
});
