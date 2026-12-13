/** Coverage for development port selection across loopback and wildcard listeners. */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import { describe, it } from "node:test";
import { DEV_PORT_RELEASE_TIMEOUT_MS } from "../src/watch/constants.ts";
import { portFree } from "../src/watch/ports.ts";
import { reserveDevAppKitPorts } from "../src/watch/supervisor.ts";

const BASE = 19_910;

async function hold(port: number, host: string): Promise<Server> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  return server;
}

async function release(server: Server): Promise<void> {
  await new Promise((resolve) => server.close(resolve));
}

describe("development port availability", () => {
  it("treats a port held on any address as busy", async () => {
    for (const host of ["0.0.0.0", "127.0.0.1", "::"]) {
      const server = await hold(BASE, host);
      try {
        assert.equal(await portFree(BASE), false, `held on ${host}`);
      } finally {
        await release(server);
      }
    }
    assert.equal(await portFree(BASE), true);
  });

  it("rejects a configured port held by a wildcard listener", async () => {
    const wildcard = await hold(BASE + 1, "0.0.0.0");
    try {
      // The specific-address bind succeeds on BSD stacks, which is how two dev
      // servers ended up sharing a port before.
      const loopback = await hold(BASE + 1, "127.0.0.1").catch(() => undefined);
      if (loopback) await release(loopback);
      await assert.rejects(
        reserveDevAppKitPorts(undefined, { DATABRICKS_APP_PORT: String(BASE + 1) }),
        new RegExp(`AppKit port ${BASE + 1} is already in use`),
      );
    } finally {
      await release(wildcard);
    }
  });

  it("keeps preferred ports after a restart", async () => {
    const preferred = { app: BASE + 3, hmr: BASE + 4 };
    const checks: Array<[number, number]> = [];
    assert.deepEqual(
      await reserveDevAppKitPorts(preferred, {}, async (port, timeout) => {
        checks.push([port, timeout]);
        return true;
      }),
      preferred,
    );
    assert.deepEqual(checks, [
      [preferred.app, DEV_PORT_RELEASE_TIMEOUT_MS],
      [preferred.hmr, DEV_PORT_RELEASE_TIMEOUT_MS],
    ]);
  });

  it("rejects a preferred port that the previous backend did not release", async () => {
    const preferred = { app: BASE + 5, hmr: BASE + 6 };
    await assert.rejects(
      reserveDevAppKitPorts(preferred, {}, async () => false),
      new RegExp(
        `AppKit port ${preferred.app} is already in use after ${DEV_PORT_RELEASE_TIMEOUT_MS}ms`,
      ),
    );
  });
});
