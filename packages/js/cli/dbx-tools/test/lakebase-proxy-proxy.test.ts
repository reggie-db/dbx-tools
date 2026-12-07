import { expect, test } from "bun:test";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import { LakebaseProxy } from "../src/lakebase-proxy/proxy.ts";

test("binds to loopback and closes", async () => {
  const proxy = new LakebaseProxy({ listen: "127.0.0.1:0" });
  const address = await proxy.listen();
  expect(address.host).toBe("127.0.0.1");
  expect(address.port).toBeGreaterThan(0);
  await proxy.close();
});

test("rejects non-loopback listeners", () => {
  expect(() => new LakebaseProxy({ listen: "0.0.0.0:5432" })).toThrow("loopback");
});

test("closes accepted idle connections before awaiting listener shutdown", async () => {
  const proxy = new LakebaseProxy({ listen: "127.0.0.1:0" });
  const address = await proxy.listen();
  const socket = connect(address.port, address.host);
  try {
    await once(socket, "connect");
    socket.on("error", (error) => expect(error).toMatchObject({ code: "ECONNRESET" }));
    const disconnected = new Promise<void>((resolve) => socket.once("close", () => resolve()));
    await proxy.close();
    await disconnected;
    expect(socket.destroyed).toBe(true);
    await proxy.close();
  } finally {
    socket.destroy();
    await proxy.close();
  }
});

test("releases failed listener state so the same proxy can listen again", async () => {
  const occupied = createServer();
  occupied.listen(0, "127.0.0.1");
  await once(occupied, "listening");
  const address = occupied.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture listener");
  const proxy = new LakebaseProxy({ listen: `127.0.0.1:${address.port}` });
  try {
    await expect(proxy.listen()).rejects.toMatchObject({ code: "EADDRINUSE" });
    await new Promise<void>((resolve, reject) =>
      occupied.close((error) => (error ? reject(error) : resolve())),
    );
    expect((await proxy.listen()).port).toBe(address.port);
  } finally {
    if (occupied.listening) occupied.close();
    await proxy.close();
  }
});
