import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { exec } from "@dbx-tools/core";
import { predicate } from "@dbx-tools/shared-core";

import { enoughDisk, ollamaInstalled, type ModelCheck } from "../src/checks.ts";
import { createLocalModels, type LocalModelProgress } from "../src/local-models.ts";
import type { LocalModelOptions } from "../src/options.ts";
import { fakeOllama, GIB, uniqueListen, type FakeState } from "./fake-ollama.ts";

function setup(initial: Partial<FakeState> = {}, options: LocalModelOptions = {}) {
  const fake = fakeOllama(initial);
  const listen = uniqueListen();
  return {
    ...fake,
    listen,
    models: createLocalModels({ listen, ...options }, fake.host),
  };
}

const failing: ModelCheck = () => {
  throw new Error("checks must not run");
};

describe("ensure", () => {
  test("leaves Ollama untouched when the caller already has the capability", async () => {
    const { models, state } = setup();
    const result = await models.ensure({ model: "qwen", available: async () => true });
    expect(result).toEqual({ status: "external" });
    expect(state.requests).toEqual([]);
    expect(state.installs + state.starts).toBe(0);
  });

  test("reuses a running server and a downloaded model without checks", async () => {
    const { models, state } = setup({ running: true, downloaded: new Set(["qwen:latest"]) });
    const result = await models.ensure({ model: "qwen", defaultChecks: [failing] });
    expect(result).toMatchObject({
      status: "ready",
      model: "qwen:latest",
      installed: { runtime: false, model: false },
    });
    expect(state.pulls).toEqual([]);
    expect(state.starts).toBe(0);
  });

  test("installs the runtime, starts the server and pulls the model", async () => {
    const { models, state, listen, environments } = setup();
    const progress: LocalModelProgress["step"][] = [];
    const result = await models.ensure({
      model: "qwen:4b",
      onProgress: (update) => progress.push(update.step),
    });
    expect(result).toMatchObject({
      status: "ready",
      baseUrl: `http://${listen}`,
      openaiBaseUrl: `http://${listen}/v1`,
      installed: { runtime: true, model: true },
    });
    expect([state.installs, state.starts, state.pulls]).toEqual([1, 1, ["qwen:4b"]]);
    expect(new Set(progress)).toEqual(new Set(["runtime", "model"]));
    expect(environments[0]).toMatchObject({ OLLAMA_HOST: listen, OLLAMA_NO_CLOUD: "1" });
  });

  test("install: false downloads nothing", async () => {
    const missing = setup();
    expect(await missing.models.ensure({ model: "qwen", install: false })).toMatchObject({
      status: "unavailable",
      reason: "runtime_missing",
    });
    const installed = setup({ runtime: true });
    expect(await installed.models.ensure({ model: "qwen", install: false })).toMatchObject({
      status: "unavailable",
      reason: "model_missing",
    });
    expect(installed.state.starts).toBe(1);
    expect(installed.state.pulls).toEqual([]);
  });

  test("returns custom reasons and does not install Ollama for a declined model", async () => {
    const { models, state } = setup();
    const onPower: ModelCheck = async ({ reject }) => reject("on battery");
    const result = await models.ensure({
      model: "qwen",
      when: predicate.createAsync<Parameters<ModelCheck>[0]>(onPower).and(failing),
    });
    expect(result).toEqual({ status: "unavailable", reason: "declined", reasons: ["on battery"] });
    expect(state.installs + state.starts + state.pulls.length).toBe(0);
  });

  test("runs the built-in checks unless they are replaced", async () => {
    const full = setup({ running: true, freeDiskBytes: GIB });
    expect(await full.models.ensure("qwen")).toMatchObject({
      status: "unavailable",
      reasons: [expect.stringContaining("GiB free")],
    });
    expect(await full.models.ensure({ model: "qwen", defaultChecks: [] })).toMatchObject({
      status: "ready",
    });
  });

  test("ollamaInstalled pulls a model but never installs Ollama", async () => {
    const missing = setup();
    expect(
      await missing.models.ensure({
        model: "qwen",
        when: ollamaInstalled,
        defaultChecks: [failing],
      }),
    ).toEqual({ status: "unavailable", reason: "declined", reasons: ["Ollama is not installed"] });
    expect(missing.state.installs + missing.state.pulls.length).toBe(0);

    for (const present of [{ runtime: true }, { running: true }]) {
      const { models, state } = setup(present);
      expect(await models.ensure({ model: "qwen", when: ollamaInstalled })).toMatchObject({
        status: "ready",
        installed: { runtime: false, model: true },
      });
      expect(state.installs).toBe(0);
    }
  });

  test("or applies a condition only when Ollama must be installed", async () => {
    const when = ollamaInstalled.or(enoughDisk(100 * GIB));
    const tight = setup({ freeDiskBytes: 50 * GIB });
    expect(await tight.models.ensure({ model: "qwen", when })).toMatchObject({
      reasons: ["Ollama is not installed", expect.stringContaining("GiB free")],
    });
    tight.state.runtime = true;
    expect(await tight.models.ensure({ model: "qwen", when })).toMatchObject({ status: "ready" });

    const roomy = setup();
    expect(await roomy.models.ensure({ model: "qwen", when })).toMatchObject({
      installed: { runtime: true, model: true },
    });
  });

  test("falls through a model list and prefers a downloaded model", async () => {
    const { models, state } = setup({
      running: true,
      memory: new Map([["big:latest", 64 * GIB]]),
    });
    expect(await models.ensure({ model: ["big", "small"] })).toMatchObject({
      model: "small:latest",
    });
    state.downloaded.add("big:latest");
    expect(await models.ensure({ model: ["big", "small"] })).toMatchObject({ model: "big:latest" });
    expect(state.pulls).toEqual(["small:latest"]);
  });

  test("does not install, start or pull on a remote host", async () => {
    const fake = fakeOllama();
    const models = createLocalModels({ listen: "ollama.example.com:11434" }, fake.host);
    expect(await models.ensure("qwen")).toMatchObject({
      status: "unavailable",
      reason: "runtime_missing",
    });
    fake.state.running = true;
    expect(await models.ensure("qwen")).toMatchObject({ reason: "model_missing" });
    expect(fake.state.installs + fake.state.starts + fake.state.pulls.length).toBe(0);
  });

  test("rejects cloud models and throws pull failures", async () => {
    const { models } = setup({ running: true, pullError: "registry unavailable" });
    await expect(models.ensure("gpt-oss:120b-cloud")).rejects.toThrow("cloud models");
    await expect(models.ensure("qwen")).rejects.toThrow("registry unavailable");
  });

  test("pulls once for concurrent callers", async () => {
    const { models, state } = setup({ runtime: true });
    const results = await Promise.all([models.ensure("qwen"), models.ensure("qwen")]);
    expect(results.map((result) => result.status)).toEqual(["ready", "ready"]);
    expect([state.starts, state.pulls.length]).toEqual([1, 1]);
  });

  test("installs the runtime once and reports it to one caller", async () => {
    const { models, state } = setup();
    const results = await Promise.all([models.ensure("qwen"), models.ensure("qwen")]);
    const reported = results.filter(
      (result) => result.status === "ready" && result.installed.runtime,
    );
    expect([state.installs, reported.length, state.starts, state.pulls.length]).toEqual([
      1, 1, 1, 1,
    ]);
  });

  test("starts and pulls once across processes", async () => {
    const fake = fakeOllama();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: (request) => {
        if (new URL(request.url).pathname !== "/__start") return fake.handle(request);
        fake.state.starts += 1;
        fake.state.running = true;
        return Response.json({});
      },
    });
    try {
      const run = async () =>
        JSON.parse(
          (
            await exec.spawn(
              process.execPath,
              [
                join(import.meta.dir, "fixtures", "ensure-child.ts"),
                `127.0.0.1:${server.port}`,
                "q",
              ],
              {
                stdin: "ignore",
                stdout: "capture",
                stderr: "inherit",
                check: true,
                // Stdout carries only the JSON result.
                env: { ...process.env, LOG_LEVEL: "warn" },
              },
            )
          ).stdout ?? "",
        ) as { model: boolean };
      const results = await Promise.all([run(), run()]);
      expect(results.filter((result) => result.model)).toHaveLength(1);
      expect([fake.state.starts, fake.state.pulls]).toEqual([1, ["q:latest"]]);
    } finally {
      await server.stop(true);
    }
  });
});

describe("spin down", () => {
  test("stops an idle server this process started, after leases and models are gone", async () => {
    const { models, state, timers, fireIdleTimer } = setup(
      { runtime: true },
      { idleTimeout: "10m" },
    );
    const result = await models.ensure("qwen");
    expect(timers.filter((timer) => !timer.cancelled)).toEqual([]);
    if (result.status !== "ready") throw new Error(result.status);
    state.loaded.add("qwen:latest");
    result.release();
    result.release();
    expect(timers.at(-1)?.delayMs).toBe(600_000);
    await fireIdleTimer();
    expect(state.stops).toBe(0);
    state.loaded.clear();
    await fireIdleTimer();
    expect(state.stops).toBe(1);
  });

  test("close stops only a server this process started", async () => {
    const adopted = setup({ running: true, downloaded: new Set(["qwen:latest"]) });
    await adopted.models.ensure("qwen");
    await adopted.models.close();
    expect([adopted.state.stops, adopted.state.running]).toEqual([0, true]);

    const started = setup({ runtime: true });
    await started.models.ensure("qwen");
    await started.models.close();
    expect([started.state.stops, started.state.running]).toEqual([1, false]);
  });

  test("unloads chat and embedding models", async () => {
    const { models, state } = setup({
      running: true,
      loaded: new Set(["chat:latest", "embed:latest"]),
      embedding: new Set(["embed:latest"]),
    });
    expect(await models.unload("chat")).toEqual(["chat:latest"]);
    expect(await models.unload()).toEqual(["embed:latest"]);
    expect([...state.loaded]).toEqual([]);
  });
});

describe("restart", () => {
  test("reuses a runtime installed in a custom directory", async () => {
    const { models, state, host } = setup();
    const findRuntime = host.findRuntime;
    // The runtime is only visible to a lookup that names its directory.
    host.findRuntime = async (minVersion, install) =>
      install?.dir ? findRuntime(minVersion, install) : undefined;
    await models.ensure({ model: "qwen", install: { dir: "/opt/custom" } });
    await models.close();
    expect(await models.ensure({ model: "qwen", install: false })).toMatchObject({
      status: "ready",
    });
    expect([state.installs, state.starts]).toEqual([1, 2]);
  });
});

describe("inspect and status", () => {
  test("reports a model without downloading it", async () => {
    const { models, state } = setup({ runtime: true, downloaded: new Set(["here:latest"]) });
    expect(await models.inspect("here")).toMatchObject({
      downloaded: true,
      loaded: false,
      capabilities: ["completion"],
      fit: { verdict: "gpu" },
    });
    expect(await models.inspect("absent")).toMatchObject({
      downloaded: false,
      downloadBytes: GIB + 100,
    });
    expect(state.pulls).toEqual([]);
    expect(state.installs).toBe(0);
  });

  test("status does not start a server", async () => {
    const { models, state, listen } = setup({ runtime: true });
    const status = await models.status();
    expect(status).toMatchObject({
      server: { baseUrl: `http://${listen}`, reachable: false, managed: false },
      executable: "/opt/fake/ollama",
    });
    expect(status).not.toHaveProperty("models");
    expect(state.starts).toBe(0);
  });
});
