import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { describe, it } from "node:test";

import { createMastraLakebasePool } from "../src/memory.ts";

/** Accepts any startup message and reports the connection ready for queries. */
async function postgresServer() {
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.once("data", () =>
      socket.write(Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0, 0x5a, 0, 0, 0, 5, 0x49])),
    );
    socket.on("error", () => undefined);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return { port: address.port, server, sockets };
}

describe("durable storage connection loss", () => {
  for (const state of ["idle", "checked out"] as const) {
    it(`survives losing a connection that is ${state}`, async () => {
      const { port, server, sockets } = await postgresServer();
      const pool = createMastraLakebasePool({
        host: "127.0.0.1",
        port,
        user: "test",
        password: "test",
        database: "test",
      });
      try {
        const client = await pool.connect();
        if (state === "idle") client.release();
        // `once()` from node:events would reject on the error this test provokes.
        const ended = new Promise<void>((resolve) => client.once("end", () => resolve()));
        sockets[0]!.destroy();
        await ended;
        if (state === "checked out") client.release(true);
        (await pool.connect()).release();
        assert.equal(sockets.length, 2);
      } finally {
        await pool.end();
        server.close();
      }
    });
  }
});
