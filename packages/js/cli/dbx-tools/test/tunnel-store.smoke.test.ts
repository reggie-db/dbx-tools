import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import getPort from "get-port";
import { z } from "zod";

import { buildProgram } from "../src/tunnel/cli.ts";
import { RouteCoordinator, serveRoutes, startManagedRoutes } from "../src/tunnel/routes.ts";
import {
  openTunnelStore,
  tunnelStoreConfig,
  TunnelStoreConfigSchema,
} from "../src/tunnel/store.ts";

describe("tunnel route storage", () => {
  it("rejects unsupported saved-route transports before starting a service", async () => {
    await assert.rejects(
      serveRoutes("unused.sqlite", undefined, { transport: "frp" }),
      /Saved routes require Portr/,
    );
  });

  it("supervises routes independently without requiring SMTP or AppKit setup", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-managed-"));
    const variables = [
      "PORTR_TOKEN",
      "PORTR_SSH_URL",
      "TUNNEL_PUBLIC_DOMAIN",
      "DBX_TOOLS_CONFIG_DOTENV",
      "DBX_TOOLS_CONFIG_BUNDLE",
    ];
    const previous = variables.map((name) => [name, process.env[name]] as const);
    const binary = join(directory, ".portr", "bin", "portr");
    mkdirSync(join(directory, ".portr", "bin"), { recursive: true });
    writeFileSync(
      binary,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "portr version 1.0.15-sse.2"; exit 0; fi\nexec sleep 60\n',
      { mode: 0o700 },
    );
    process.env.PORTR_TOKEN = "test-token";
    process.env.PORTR_SSH_URL = "ssh.example.com:443";
    delete process.env.TUNNEL_PUBLIC_DOMAIN;
    process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
    process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
    const appPort = await getPort({ host: "127.0.0.1" });
    const otherPort = await getPort({ host: "127.0.0.1" });
    let supervisor: Awaited<ReturnType<typeof startManagedRoutes>> | undefined;
    const upstream = createServer((_incoming, response) => response.end("ready"));
    try {
      supervisor = await startManagedRoutes(
        [
          { subdomain: "alpha", appPort },
          { subdomain: "beta", appPort: otherPort },
        ],
        { portrServer: "tunnels.example.com" },
        undefined,
        { insecure: true, transport: "portr", portrServer: "override.example.com" },
        { homeDir: directory },
      );
      const configDirectory = join(directory, ".portr", "tunnels");
      const configSchema = z.object({
        server_url: z.string(),
        ssh_url: z.string(),
        tunnels: z.array(z.object({ subdomain: z.string(), port: z.number() })),
      });
      const configs = readdirSync(configDirectory)
        .map((file) =>
          configSchema.parse(Bun.YAML.parse(readFileSync(join(configDirectory, file), "utf8"))),
        )
        .sort((left, right) => left.tunnels[0].subdomain.localeCompare(right.tunnels[0].subdomain));
      assert.equal(configs.length, 2);
      assert.ok(configs.every((config) => config.server_url === "override.example.com"));
      assert.ok(configs.every((config) => config.ssh_url === "ssh.example.com:443"));
      assert.deepEqual(
        configs.map((config) => config.tunnels[0].subdomain),
        ["alpha", "beta"],
      );
      const alpha = configs[0].tunnels[0] as { port: number };
      const beta = configs[1].tunnels[0] as { port: number };
      assert.ok(alpha && beta);
      const alphaUrl = `http://127.0.0.1:${alpha.port}`;
      const betaUrl = `http://127.0.0.1:${beta.port}`;
      const offline = await fetch(alphaUrl);
      assert.equal(offline.status, 502);
      await offline.text();
      await new Promise<void>((resolve) => upstream.listen(appPort, "127.0.0.1", resolve));
      assert.equal(await (await fetch(alphaUrl)).text(), "ready");
      const otherOffline = await fetch(betaUrl);
      assert.equal(otherOffline.status, 502);
      await otherOffline.text();
      await supervisor.stop();
      await supervisor.stop();
      assert.deepEqual(readdirSync(configDirectory), []);
    } finally {
      await supervisor?.stop();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
      for (const [name, value] of previous) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it("selects SQLite or PostgreSQL without changing the caller contract", () => {
    assert.equal(tunnelStoreConfig("postgresql://localhost/db").kind, "postgres");
    assert.equal(tunnelStoreConfig("routes.sqlite").kind, "sqlite");
    assert.throws(() => tunnelStoreConfig("http://localhost/db"), /Unsupported/);
    assert.equal(TunnelStoreConfigSchema.safeParse({ kind: "sqlite", path: "" }).success, false);
    assert.equal(
      TunnelStoreConfigSchema.safeParse({ kind: "postgres", path: "routes.sqlite" }).success,
      false,
    );
    assert.equal(
      TunnelStoreConfigSchema.safeParse({ kind: "other", path: "routes.sqlite" }).success,
      false,
    );
  });

  it("validates persisted route and settings payloads on every read", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-store-validation-"));
    const file = join(directory, "routes.sqlite");
    const store = await openTunnelStore(tunnelStoreConfig(file));
    const database = new DatabaseSync(file);
    try {
      await assert.rejects(store.put({ subdomain: "invalid", appPort: 0 }));
      await assert.rejects(store.put({ subdomain: "invalid", appPort: 65536 }));
      await assert.rejects(store.put({ subdomain: "invalid", appPort: 8000, publicDomain: "" }));
      await store.put({ subdomain: "preview", appPort: 8000 });
      database
        .prepare("UPDATE tunnel_routes SET value = ? WHERE subdomain = ?")
        .run(JSON.stringify({ subdomain: "preview", appPort: 0 }), "preview");
      await assert.rejects(store.route("preview"));
      await assert.rejects(store.routes());
      database
        .prepare("INSERT INTO tunnel_settings (id, value) VALUES (1, ?)")
        .run(JSON.stringify({ authAllow: 123 }));
      await assert.rejects(store.settings());
    } finally {
      database.close();
      await store.close();
      rmSync(directory, { recursive: true, force: true });
    }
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
      await first.put({ subdomain: "test", appPort: 8000 });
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

  it("strips the retired project directory from legacy route rows", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-store-legacy-project-"));
    const file = join(directory, "routes.sqlite");
    const store = await openTunnelStore(tunnelStoreConfig(file));
    const database = new DatabaseSync(file);
    try {
      database.prepare("INSERT INTO tunnel_routes (subdomain, value) VALUES (?, ?)").run(
        "legacy",
        JSON.stringify({
          subdomain: "legacy",
          appPort: 8000,
          projectDir: "/tmp/unused-project",
        }),
      );

      assert.deepEqual(await store.route("legacy"), {
        subdomain: "legacy",
        appPort: 8000,
      });
    } finally {
      database.close();
      await store.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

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

  it("serializes concurrent refreshes and stops a client whose start is pending", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-route-concurrent-"));
    const store = await openTunnelStore(tunnelStoreConfig(join(directory, "routes.sqlite")));
    let markStarted!: () => void;
    let releaseStart!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const pendingStart = new Promise<void>((resolve) => {
      releaseStart = resolve;
    });
    let starts = 0;
    let stops = 0;
    const coordinator = new RouteCoordinator(store, async () => {
      starts++;
      markStarted();
      await pendingStart;
      return {
        stop: async () => {
          stops++;
        },
      };
    });
    try {
      await store.put({ subdomain: "pending", appPort: 9123 });
      const first = coordinator.refresh();
      await started;
      const second = coordinator.refresh();
      const stop = coordinator.stop();
      releaseStart();
      await Promise.all([first, second, stop]);
      assert.equal(starts, 1);
      assert.equal(stops, 1);
      await coordinator.stop();
      assert.equal(stops, 1);
    } finally {
      releaseStart();
      await coordinator.stop();
      await store.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("independently reconciles multiple routes, updates, removals, and failed starts", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tunnel-route-reconcile-"));
    const file = join(directory, "private", "routes.sqlite");
    const store = await openTunnelStore(tunnelStoreConfig(file));
    const started: string[][] = [];
    let stopped = 0;
    let failOnce = true;
    const coordinator = new RouteCoordinator(store, async (routes) => {
      if (routes.some(({ subdomain }) => subdomain === "later") && failOnce) {
        failOnce = false;
        throw new Error("temporary failure");
      }
      started.push(routes.map((route) => `${route.subdomain}:${route.appPort}`));
      return {
        stop: async () => {
          stopped++;
        },
      };
    });
    try {
      await store.put({ subdomain: "first", appPort: 8686 });
      await store.put({ subdomain: "second", appPort: 65500 });
      await coordinator.refresh();
      await coordinator.refresh();
      assert.deepEqual(started, [["first:8686", "second:65500"]]);
      await store.put({ subdomain: "second", appPort: 65501 });
      await store.delete("first");
      await store.put({ subdomain: "later", appPort: 9000 });
      await coordinator.refresh();
      assert.equal(stopped, 1);
      await coordinator.refresh();
      assert.deepEqual(started, [
        ["first:8686", "second:65500"],
        ["later:9000", "second:65501"],
      ]);
    } finally {
      await coordinator.stop();
      await store.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
