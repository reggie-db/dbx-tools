import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { openTunnelStore, tunnelStoreConfig } from "@dbx-tools/tunnel/standalone";

import { buildProgram } from "../src/tunnel/cli.ts";

describe("dbx tunnel route commands", () => {
  it("registers and unregisters routes through the CLI without a project directory", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-cli-routes-"));
    const file = join(directory, "private", "routes.sqlite");
    try {
      for (const rewriteUpstreamHost of [undefined, true, false]) {
        await buildProgram().parseAsync(
          [
            "register",
            "offline-app",
            "8686",
            "--route-store",
            file,
            ...(rewriteUpstreamHost === undefined
              ? []
              : [rewriteUpstreamHost ? "--rewrite-upstream-host" : "--no-rewrite-upstream-host"]),
          ],
          { from: "user" },
        );
        const store = await openTunnelStore(tunnelStoreConfig(file));
        try {
          assert.deepEqual(await store.routes(), [
            {
              subdomain: "offline-app",
              appPort: 8686,
              ...(rewriteUpstreamHost === undefined ? {} : { rewriteUpstreamHost }),
            },
          ]);
        } finally {
          await store.close();
        }
      }
      await buildProgram().parseAsync(["unregister", "offline-app", "--route-store", file], {
        from: "user",
      });
      const reopened = await openTunnelStore(tunnelStoreConfig(file));
      assert.deepEqual(await reopened.routes(), []);
      await reopened.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("resolves standalone FRP and stored Portr overrides through their owning options", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-cli-options-"));
    const database = join(directory, "private", "routes.sqlite");
    const variables = [
      "DBX_TOOLS_CONFIG_DOTENV",
      "DBX_TOOLS_CONFIG_BUNDLE",
      "DBX_TOOLS_TUNNEL_ROUTE_STORE",
      "TUNNEL_PUBLIC_DOMAIN",
      "PORTR_TOKEN",
      "FRP_PATH",
      "FRP_STRIP_PREFIX",
    ];
    const previous = variables.map((name) => [name, process.env[name]] as const);
    const originalWrite = process.stdout.write;
    let output = "";
    process.stdout.write = ((value: string) => {
      output += value;
      return true;
    }) as typeof process.stdout.write;
    try {
      process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
      process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
      process.env.DBX_TOOLS_TUNNEL_ROUTE_STORE = database;
      process.env.FRP_PATH = "/";
      delete process.env.FRP_STRIP_PREFIX;
      delete process.env.TUNNEL_PUBLIC_DOMAIN;
      process.env.PORTR_TOKEN = "test-token";
      await buildProgram().parseAsync(
        [
          "status",
          "--transport",
          "frp",
          "--frp-public-domain",
          "azure.example.com",
          "--frp-path",
          "/preview",
        ],
        { from: "user" },
      );
      const frp = JSON.parse(output).frp;
      assert.equal(frp.path, "/preview");
      assert.equal(frp.stripPrefix, true);
      assert.equal(frp.server, "azure.example.com");
      assert.equal(frp.serverPort, 443);
      assert.equal(frp.protocol, "wss");

      const store = await openTunnelStore(tunnelStoreConfig(database));
      try {
        await store.setSettings({ portrServer: "stored.example.com" });
        await store.put({ subdomain: "preview", appPort: 8123 });
      } finally {
        await store.close();
      }
      output = "";
      await buildProgram().parseAsync(
        [
          "status",
          "--subdomain",
          "preview",
          "--portr-server",
          "override.example.com",
          "--transport",
          "portr",
        ],
        { from: "user" },
      );
      assert.equal(JSON.parse(output).portr.server, "override.example.com");
      assert.equal(JSON.parse(output).appPort, 8123);

      output = "";
      await buildProgram().parseAsync(["status", "--subdomain", "unsaved", "--app-port", "9123"], {
        from: "user",
      });
      assert.equal(JSON.parse(output).appPort, 9123);
    } finally {
      process.stdout.write = originalWrite;
      for (const [name, value] of previous) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
