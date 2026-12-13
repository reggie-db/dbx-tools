import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { createServer as createHttpServer, get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createMockRequest,
  createMockResponse,
  createTestPlugin,
  createTestPluginContext,
} from "@databricks/appkit/testing";
import { configUtils } from "@dbx-tools/core";
import type { Request, Response } from "express";
import { SignJWT } from "jose";
import { createServer as createViteServer, resolveConfig } from "vite";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { authGate } from "../index.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("published authGate Vite registration", () => {
  beforeEach(() => {
    vi.stubEnv("DBX_TOOLS_CONFIG_DOTENV", "false");
    vi.stubEnv("DBX_TOOLS_CONFIG_BUNDLE", "false");
    vi.stubEnv("TUNNEL_PUBLIC_DOMAIN", undefined);
    vi.stubEnv("TUNNEL_FRP_PUBLIC_DOMAIN", undefined);
  });

  it("adds normalized configured hosts without replacing the application's hosts", async () => {
    const plugin = createTestPlugin(authGate, {
      publicDomain: "https://primary.tunnels.example.com:8443",
      publicDomains: ["extra.tunnels.example.com", "primary.tunnels.example.com"],
    });
    const config = await resolveConfig(
      {
        configFile: false,
        plugins: plugin.vitePlugins(),
        server: { allowedHosts: ["existing.example.com"] },
      },
      "serve",
    );
    assert.ok(Array.isArray(config.server.allowedHosts));
    assert.deepEqual(config.server.allowedHosts.slice(0, 3), [
      "existing.example.com",
      "primary.tunnels.example.com",
      "extra.tunnels.example.com",
    ]);
    assert.equal(
      config.server.allowedHosts.filter((host) => host === "primary.tunnels.example.com").length,
      1,
    );
  });

  it("resolves the public host from the environment when Vite starts", async () => {
    const plugin = createTestPlugin(authGate);
    const plugins = plugin.vitePlugins();
    vi.stubEnv("TUNNEL_PUBLIC_DOMAIN", "environment.tunnels.example.com");
    const config = await resolveConfig({ configFile: false, plugins }, "serve");
    assert.ok(Array.isArray(config.server.allowedHosts));
    assert.ok(config.server.allowedHosts.includes("environment.tunnels.example.com"));
  });

  it("preserves the existing allowlist when no tunnel domain is configured", async () => {
    const plugin = createTestPlugin(authGate);
    const config = await resolveConfig(
      {
        configFile: false,
        plugins: plugin.vitePlugins(),
        server: { allowedHosts: ["existing.example.com"] },
      },
      "serve",
    );
    assert.deepEqual(config.server.allowedHosts, ["existing.example.com"]);
  });

  it("adds the configured FRP public host", async () => {
    vi.stubEnv("TUNNEL_FRP_PUBLIC_DOMAIN", "frp.example.com");
    const plugin = createTestPlugin(authGate);
    const config = await resolveConfig(
      { configFile: false, plugins: plugin.vitePlugins() },
      "serve",
    );
    assert.ok(Array.isArray(config.server.allowedHosts));
    assert.ok(config.server.allowedHosts.includes("frp.example.com"));
  });

  it("preserves an application's explicitly unrestricted host policy", async () => {
    const plugin = createTestPlugin(authGate, { publicDomain: "tunnels.example.com" });
    const config = await resolveConfig(
      { configFile: false, plugins: plugin.vitePlugins(), server: { allowedHosts: true } },
      "serve",
    );
    assert.equal(config.server.allowedHosts, true);
  });

  it("does not add development tunnel hosts to standalone builds", async () => {
    const plugin = createTestPlugin(authGate, { publicDomain: "tunnels.example.com" });
    const config = await resolveConfig(
      {
        configFile: false,
        plugins: plugin.vitePlugins(),
        server: { allowedHosts: ["existing.example.com"] },
      },
      "build",
    );
    assert.ok(Array.isArray(config.server.allowedHosts));
    assert.ok(!config.server.allowedHosts.includes("tunnels.example.com"));
    assert.ok(config.server.allowedHosts.includes("existing.example.com"));
  });

  it("allows configured hosts through native Vite middleware while rejecting unknown hosts", async () => {
    const directory = await mkdtemp(join(tmpdir(), "plugin-vite-hosts-"));
    const plugin = createTestPlugin(authGate, {
      publicDomain: "primary.tunnels.example.com",
      publicDomains: ["extra.tunnels.example.com"],
    });
    const vite = await createViteServer({
      root: directory,
      configFile: false,
      appType: "custom",
      plugins: plugin.vitePlugins(),
      logLevel: "silent",
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        allowedHosts: ["existing.example.com"],
      },
    });
    const server = createHttpServer((request, response) => {
      vite.middlewares(request, response, () => {
        response.statusCode = 200;
        response.end("accepted");
      });
    });
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const request = (host: string) =>
        new Promise<number>((resolve, reject) => {
          get(
            {
              host: "127.0.0.1",
              port: address.port,
              path: "/host-check",
              headers: { host },
              agent: false,
            },
            (response) => {
              response.resume();
              response.once("end", () => resolve(response.statusCode ?? 0));
            },
          ).on("error", reject);
        });
      assert.equal(await request("primary.tunnels.example.com"), 200);
      assert.equal(await request("extra.tunnels.example.com"), 200);
      assert.equal(await request("existing.example.com"), 200);
      assert.equal(await request("unknown.example.com"), 403);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await vite.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("published authGate JWT configuration", () => {
  it("rejects a malformed key during plugin setup before creating storage", async () => {
    const directory = await mkdtemp(join(tmpdir(), "plugin-missing-jwt-"));
    const lookup = vi.spyOn(configUtils, "resolveValueAsync").mockResolvedValue("too-short");
    vi.stubEnv("DATABRICKS_CONFIG_PROFILE", undefined);
    vi.stubEnv("DATABRICKS_PROFILE", undefined);
    vi.stubEnv("DBX_TOOLS_CONFIG_DOTENV", "false");
    vi.stubEnv("DBX_TOOLS_CONFIG_BUNDLE", "false");
    try {
      const sqlitePath = join(directory, "auth.sqlite");
      const plugin = createTestPlugin(authGate, {
        jwtSecretName: `MISSING_JWT_${randomBytes(8).toString("hex")}`,
        sqlitePath,
      });
      await assert.rejects(plugin.setup(), /at least 32/);
      await assert.rejects(stat(sqlitePath), { code: "ENOENT" });
    } finally {
      lookup.mockRestore();
      vi.unstubAllEnvs();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it.each([true, false])(
    "mounts the session gate with JWT key available: %s",
    async (available) => {
      const directory = await mkdtemp(join(tmpdir(), "plugin-jwt-"));
      const jwtSecretName = `JWT_KEY_${randomBytes(8).toString("hex")}`;
      const secret = randomBytes(32).toString("base64url");
      const lookup = vi
        .spyOn(configUtils, "resolveValueAsync")
        .mockResolvedValue(available ? secret : undefined);
      const fixture = createTestPluginContext();
      const plugin = await fixture.attach(
        createTestPlugin(authGate, {
          jwtSecretName,
          brandName: "JWT App",
          publicDomain: "jwt.tunnels.example.com",
          storage: "sqlite",
          sqlitePath: join(directory, "auth.sqlite"),
          sendCode: async () => undefined,
        }),
      );
      try {
        await plugin.setup();
        assert.deepEqual(lookup.mock.calls, [
          [jwtSecretName, { sources: "secret", secretScope: "jwt" }],
          ...(available ? [] : [[jwtSecretName, { sources: "secret" }]]),
        ]);
        await fixture.ctx.emitLifecycle("setup:complete");
        const middleware = fixture.routes.find((route) => route.path === "/")?.handlers[0];
        assert.ok(middleware);
        const token = await new SignJWT({ exp: 4_102_444_800 })
          .setProtectedHeader({ alg: "HS256" })
          .sign(new TextEncoder().encode(secret));
        const request: Request = createMockRequest({
          method: "GET",
          url: "/api/private",
          headers: {
            host: "jwt.tunnels.example.com",
            authorization: `Bearer ${token}`,
            "x-forwarded-user": "spoofed",
            "x-forwarded-access-token": "spoofed",
          },
          socket: { remoteAddress: "127.0.0.1" },
        });
        let nexted = false;
        const response = createMockResponse();
        await middleware(request, response as unknown as Response, () => {
          nexted = true;
        });
        assert.equal(nexted, available);
        if (available) assert.equal(request.headers.authorization, undefined);
        else assert.deepEqual(response.status.mock.calls, [[401]]);
        assert.equal(lookup.mock.calls.length, available ? 1 : 2);
        assert.equal(request.headers["x-forwarded-user"], undefined);
        assert.equal(request.headers["x-forwarded-access-token"], undefined);
      } finally {
        lookup.mockRestore();
        await plugin.shutdown();
        await rm(directory, { recursive: true, force: true });
      }
    },
  );
});
