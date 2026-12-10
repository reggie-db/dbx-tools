import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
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
import { describe, it, vi } from "vitest";
import { authGate } from "../index.ts";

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
