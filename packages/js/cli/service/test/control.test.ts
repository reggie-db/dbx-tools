import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, writeFile } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  closeServiceControl,
  listenForServiceControl,
  requestServiceControl,
} from "../src/_control.ts";

describe("CLI service control socket", () => {
  it("preserves an active owner and rejects a second listener", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    const first = await listenForServiceControl(
      address,
      () => ({ running: true, pid: 101 }),
      () => {},
    );

    assert.deepEqual(await requestServiceControl(address, "status"), {
      running: true,
      pid: 101,
    });
    await assert.rejects(
      () =>
        listenForServiceControl(
          address,
          () => ({ running: true, pid: 202 }),
          () => {},
        ),
      /already active/,
    );

    await closeServiceControl(first, address);
  });

  it("replaces a stale Unix socket path", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    await writeFile(address, "stale", "utf8");

    const server = await listenForServiceControl(
      address,
      () => ({ running: true, pid: 303 }),
      () => {},
    );

    assert.equal((await requestServiceControl(address, "status"))?.pid, 303);
    await closeServiceControl(server, address);
  });

  it("flushes the stop response before invoking shutdown", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    let stopped = false;
    const server = await listenForServiceControl(
      address,
      () => ({ running: true, pid: 404 }),
      () => {
        stopped = true;
      },
    );

    assert.equal((await requestServiceControl(address, "stop"))?.pid, 404);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(stopped, true);
    await closeServiceControl(server, address);
  });

  it("closes idle and incomplete requests during shutdown", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    const server = await listenForServiceControl(
      address,
      () => ({ running: true, pid: 505 }),
      () => {},
    );
    const idle = connect(address);
    const incomplete = connect(address);
    try {
      await Promise.all([once(idle, "connect"), once(incomplete, "connect")]);
      incomplete.write('{"command":');
      const clientsClosed = Promise.all([once(idle, "close"), once(incomplete, "close")]);
      await closeServiceControl(server, address);
      await clientsClosed;
      assert.equal(idle.destroyed, true);
      assert.equal(incomplete.destroyed, true);
    } finally {
      idle.destroy();
      incomplete.destroy();
      if (server.listening) await closeServiceControl(server, address);
    }
  });

  it("flushes a stop response while shutdown closes another idle peer", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    let shutdown: Promise<void> | undefined;
    const server = await listenForServiceControl(
      address,
      () => ({ running: true, pid: 606, servicePid: 607 }),
      () => {
        shutdown = closeServiceControl(server, address);
      },
    );
    const idle = connect(address);
    try {
      await once(idle, "connect");
      const idleClosed = once(idle, "close");
      assert.deepEqual(await requestServiceControl(address, "stop"), {
        running: true,
        pid: 606,
        servicePid: 607,
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.ok(shutdown);
      await shutdown;
      await idleClosed;
    } finally {
      idle.destroy();
      if (server.listening) await closeServiceControl(server, address);
    }
  });

  it("rejects invalid commands at the socket boundary", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    let stopped = false;
    const server = await listenForServiceControl(
      address,
      () => ({ running: true, pid: 707 }),
      () => {
        stopped = true;
      },
    );
    try {
      for (const value of [{ command: "restart" }, { command: 1 }, {}, null]) {
        const client = connect(address);
        client.setEncoding("utf8");
        let response = "";
        client.on("data", (chunk: string) => {
          response += chunk;
        });
        await once(client, "connect");
        const closed = once(client, "close");
        client.end(`${JSON.stringify(value)}\n`);
        await closed;
        assert.equal(response, "");
      }
      assert.equal(stopped, false);
    } finally {
      await closeServiceControl(server, address);
    }
  });

  it("validates process IDs and strips unknown response fields", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    let response: unknown;
    const server = createServer((socket) => {
      socket.once("data", () => socket.end(`${JSON.stringify(response)}\n`));
    });
    await new Promise<void>((resolve) => server.listen(address, resolve));
    try {
      for (const value of [
        { running: true, pid: -1 },
        { running: true, pid: 1.5 },
        { running: true, pid: "808" },
        { running: false, pid: 808 },
        { running: true, pid: 808, servicePid: 0 },
      ]) {
        response = value;
        assert.equal(await requestServiceControl(address, "status"), undefined);
      }
      response = { running: true, pid: 808, servicePid: 809, ignored: "extra" };
      assert.deepEqual(await requestServiceControl(address, "status"), {
        running: true,
        pid: 808,
        servicePid: 809,
      });
    } finally {
      await closeServiceControl(server, address);
    }
  });

  it("keeps unknown-key stripping for valid control requests", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-control-"));
    const address = join(root, "service.sock");
    const server = await listenForServiceControl(
      address,
      () => ({ running: true, pid: 909 }),
      () => {},
    );
    const client = connect(address);
    client.setEncoding("utf8");
    let response = "";
    client.on("data", (chunk: string) => {
      response += chunk;
    });
    try {
      await once(client, "connect");
      const closed = once(client, "close");
      client.end(`${JSON.stringify({ command: "status", ignored: "extra" })}\n`);
      await closed;
      assert.deepEqual(JSON.parse(response), { running: true, pid: 909 });
    } finally {
      client.destroy();
      await closeServiceControl(server, address);
    }
  });
});
