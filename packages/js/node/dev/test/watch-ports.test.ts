/** Coverage for development port selection across loopback and wildcard listeners. */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import { describe, it } from "node:test";
import { freePort, portFree, waitForPortFree } from "../src/watch/ports.ts";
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

describe("development port selection", () => {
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

  it("skips a port a wildcard listener holds even though loopback could bind it", async () => {
    const wildcard = await hold(BASE + 1, "0.0.0.0");
    try {
      // The specific-address bind succeeds on BSD stacks, which is how two dev
      // servers ended up sharing a port before.
      const loopback = await hold(BASE + 1, "127.0.0.1").catch(() => undefined);
      if (loopback) await release(loopback);
      assert.equal(await freePort(BASE + 1, 5), BASE + 2);
    } finally {
      await release(wildcard);
    }
  });

  it("keeps preferred ports once the previous backend releases them", async () => {
    const preferred = { app: BASE + 3, hmr: BASE + 4 };
    const app = await hold(preferred.app, "127.0.0.1");
    const waiting = waitForPortFree(preferred.app, Number.POSITIVE_INFINITY);
    await release(app);
    assert.equal(await waiting, true);
    assert.deepEqual(await reserveDevAppKitPorts(preferred, {}), preferred);
  });
});
