import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { InterceptorContext } from "@dbx-tools/appkit";
import { tunnelDevService } from "../src/dev-service.ts";
import { TUNNEL_CLIENT_EXTERNAL_ENV, tunnelInterceptor } from "../src/interceptor.ts";

const ENV = [
  "PORTR_TOKEN",
  "PORTR_SERVER",
  "PORTR_SSH_URL",
  "TUNNEL_PUBLIC_DOMAIN",
  "TUNNEL_TRANSPORT",
  TUNNEL_CLIENT_EXTERNAL_ENV,
] as const;
const saved = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of ENV) {
    saved.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV) {
    const prior = saved.get(key);
    if (prior === undefined) delete process.env[key];
    else process.env[key] = prior;
  }
});

function recordingRuntime() {
  const started: number[] = [];
  let stops = 0;
  return {
    started,
    stops: () => stops,
    runtime: {
      async startPortr(config: { port: number }) {
        started.push(config.port);
        return { stop: () => void stops++ };
      },
      async startFrp() {
        throw new Error("frp is not used in these tests");
      },
    },
  };
}

function context(appPort?: number, signal = new AbortController().signal) {
  return { cwd: process.cwd(), appPort, signal };
}

describe("tunnelDevService", () => {
  it("resolves to no handle when no tunnel is configured", async () => {
    const { runtime, started } = recordingRuntime();
    const handle = await tunnelDevService({}, runtime).start(context(8123));
    assert.equal(handle, undefined);
    assert.deepEqual(started, []);
  });

  it("starts portr on the supervisor's pinned port and exports the handoff flag", async () => {
    process.env.PORTR_TOKEN = "token";
    process.env.TUNNEL_PUBLIC_DOMAIN = "demo.apps.example.com";
    const recording = recordingRuntime();
    const handle = await tunnelDevService({}, recording.runtime).start(context(8123));
    assert.ok(handle);
    assert.deepEqual(recording.started, [8123]);
    assert.deepEqual(handle.env, { [TUNNEL_CLIENT_EXTERNAL_ENV]: "true" });
    await handle.stop();
    await handle.stop();
    assert.equal(recording.stops(), 1);
  });

  it("starts no clients when startup was already cancelled", async () => {
    process.env.PORTR_TOKEN = "token";
    process.env.TUNNEL_PUBLIC_DOMAIN = "demo.apps.example.com";
    const recording = recordingRuntime();
    const controller = new AbortController();
    controller.abort();
    const handle = await tunnelDevService({}, recording.runtime).start(
      context(8123, controller.signal),
    );
    assert.equal(handle, undefined);
    assert.equal(recording.stops(), 0);
    assert.deepEqual(recording.started, []);
  });

  it("stops clients that finish starting after the supervisor began shutting down", async () => {
    process.env.PORTR_TOKEN = "token";
    process.env.TUNNEL_PUBLIC_DOMAIN = "demo.apps.example.com";
    const recording = recordingRuntime();
    const controller = new AbortController();
    const starting = tunnelDevService({}, recording.runtime).start(
      context(8123, controller.signal),
    );
    controller.abort();
    assert.equal(await starting, undefined);
    assert.equal(recording.stops(), 1);
  });
});

describe("tunnelInterceptor with an external tunnel client", () => {
  it("starts no client when the development supervisor owns the tunnel", async () => {
    process.env.PORTR_TOKEN = "token";
    process.env.TUNNEL_PUBLIC_DOMAIN = "demo.apps.example.com";
    process.env[TUNNEL_CLIENT_EXTERNAL_ENV] = "true";
    const recording = recordingRuntime();
    const lifecycle: string[] = [];
    const ctx: InterceptorContext = {
      env: {},
      onLifecycle: (event) => void lifecycle.push(event),
    };
    await tunnelInterceptor({}, recording.runtime)(ctx);
    assert.deepEqual(recording.started, []);
    assert.deepEqual(lifecycle, []);
  });
});
