import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { openTunnelStore, tunnelStoreConfig } from "../src/tunnel/store.ts";

describe("tunnel route storage", () => {
  it("selects SQLite or PostgreSQL without changing the caller contract", () => {
    assert.equal(tunnelStoreConfig("postgresql://localhost/db").kind, "postgres");
    assert.equal(tunnelStoreConfig("routes.sqlite").kind, "sqlite");
    assert.throws(() => tunnelStoreConfig("http://localhost/db"), /Unsupported/);
  });

  it("persists routes and nonsecret settings privately across handles", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-store-"));
    const file = join(directory, "private", "routes.sqlite");
    const config = tunnelStoreConfig(file);
    try {
      const first = await openTunnelStore(config);
      await first.setSettings({
        portrServer: "apps.example.com",
        authAllow: "example.com",
      });
      await first.put({ subdomain: "test", appPort: 8000, projectDir: directory });
      await first.close();
      assert.equal(statSync(join(directory, "private")).mode & 0o077, 0);
      assert.equal(statSync(file).mode & 0o077, 0);
      const second = await openTunnelStore(config);
      assert.equal((await second.settings()).portrServer, "apps.example.com");
      assert.equal((await second.route("test"))?.appPort, 8000);
      await second.delete("test");
      assert.deepEqual(await second.routes(), []);
      await second.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
