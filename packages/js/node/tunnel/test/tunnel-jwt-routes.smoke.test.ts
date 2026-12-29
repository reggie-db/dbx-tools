import { spyOn } from "bun:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { configUtils } from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";
import { SignJWT } from "jose";

import * as portr from "../src/portr.ts";
import * as sendCodeModule from "../src/send-code.ts";
import { serveRoutes, startManagedRoutes } from "../src/standalone/route-coordinator.ts";

describe("saved-route JWT scopes", () => {
  for (const defaultAvailable of [true, false]) {
    it(`resolves keys once at startup and isolates routes (default key available: ${defaultAvailable})`, async () => {
      const directory = await mkdtemp(join(tmpdir(), "tunnel-route-jwt-"));
      const keys = new Map([
        ["alpha", randomBytes(32).toString("base64url")],
        ["beta", randomBytes(32).toString("base64url")],
      ]);
      if (defaultAvailable) keys.set("", randomBytes(32).toString("base64url"));
      const jwtSecretName = "MACHINE_SIGNING_KEY";
      const lookup = spyOn(configUtils, "resolveValueAsync").mockImplementation(
        async (name, options) => {
          assert.equal(name, jwtSecretName);
          assert.equal(options?.sources, "secret");
          return keys.get(options?.secretScope ?? "");
        },
      );
      const email = spyOn(sendCodeModule, "ensureEmailAvailable").mockResolvedValue(undefined);
      const install = spyOn(portr, "installPortr").mockResolvedValue({ HOME: directory });
      let stoppedClients = 0;
      const transport = spyOn(portr, "supervisePortr").mockImplementation(() => ({
        stop: async () => {
          stoppedClients++;
        },
      }));
      const upstream = createServer((request, response) => {
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify(request.headers));
      });
      const saved = { ...process.env };
      const envKeys = [
        "TUNNEL_PUBLIC_DOMAIN",
        "TUNNEL_FRP_PUBLIC_DOMAIN",
        "TUNNEL_INSECURE",
        "DBX_TOOLS_CONFIG_DOTENV",
        "DBX_TOOLS_CONFIG_BUNDLE",
        "DBX_TOOLS_CONFIG_APP",
      ] as const;
      for (const key of envKeys) delete process.env[key];
      process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
      process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
      process.env.DBX_TOOLS_CONFIG_APP = "false";
      let supervisor: Awaited<ReturnType<typeof startManagedRoutes>> | undefined;
      try {
        await assert.rejects(
          serveRoutes("http://invalid-route-store", undefined, { jwtSecretName }),
          /Unsupported/,
        );
        assert.deepEqual(lookup.mock.calls, []);
        await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
        const address = upstream.address();
        assert.ok(address && typeof address !== "string");
        const routes = ["gamma", "alpha", "beta", "review"].map((subdomain) => ({
          subdomain,
          appPort: address.port,
          ...(subdomain === "review" ? { restrictTo: ["one@example.com"] } : {}),
          ...(subdomain === "beta" ? { rewriteUpstreamHost: true } : {}),
        }));
        supervisor = await startManagedRoutes(
          routes,
          { portrServer: "tunnels.example.com" },
          join(directory, "auth.sqlite"),
          { jwtSecretName, portrToken: "test-token", transport: "portr", insecure: false },
        );
        const expectedLookups = [
          ...routes
            .filter((route) => !route.restrictTo)
            .map(({ subdomain }) => [jwtSecretName, { sources: "secret", secretScope: subdomain }]),
          [jwtSecretName, { sources: "secret" }],
        ];
        assert.deepEqual(lookup.mock.calls, expectedLookups);
        const tokens = await Promise.all(
          [...keys].map(async ([scope, secret]) => ({
            scope,
            token: await new SignJWT({ exp: 4_102_444_800 })
              .setProtectedHeader({ alg: "HS256" })
              .sign(new TextEncoder().encode(secret)),
          })),
        );
        for (const [configuration] of transport.mock.calls) {
          const route = portr.PortrConfigSchema.parse(configuration);
          const url = `http://127.0.0.1:${route.port}/private`;
          const unauthenticated = await fetch(url);
          assert.equal(unauthenticated.status, 401);
          await unauthenticated.text();
          for (const { scope, token } of tokens) {
            const response = await fetch(url, {
              headers: {
                authorization: `Bearer ${token}`,
                host: `${scope || "gamma"}.tunnels.example.com`,
                "x-forwarded-proto": "http",
                "x-forwarded-host": "attacker.example",
                "x-forwarded-port": "1234",
              },
            });
            const accepted =
              scope === route.subdomain || (route.subdomain === "gamma" && scope === "");
            assert.equal(response.status, accepted ? 200 : 401);
            if (accepted) {
              const headers = await response.json();
              assert.ok(isRecord(headers));
              const publicHost = `${route.subdomain}.${route.server}`;
              assert.equal(headers["x-forwarded-host"], publicHost);
              assert.equal(headers["x-forwarded-proto"], "https");
              assert.equal(headers["x-forwarded-port"], "443");
              assert.equal(
                headers.host,
                route.subdomain === "beta" ? `127.0.0.1:${address.port}` : publicHost,
              );
            } else {
              await response.text();
            }
          }
        }
        assert.deepEqual(lookup.mock.calls, expectedLookups);
        await supervisor.stop();
        assert.equal(stoppedClients, routes.length);
        keys.set("alpha", "too-short");
        const invalidStorage = join(directory, "invalid.sqlite");
        const emailCalls = email.mock.calls.length;
        await assert.rejects(
          startManagedRoutes(routes, { portrServer: "tunnels.example.com" }, invalidStorage, {
            jwtSecretName,
            portrToken: "test-token",
            transport: "portr",
            insecure: false,
          }),
          /at least 32/,
        );
        await assert.rejects(stat(invalidStorage), { code: "ENOENT" });
        assert.equal(email.mock.calls.length, emailCalls);
        assert.equal(install.mock.calls.length, 1);
        assert.equal(transport.mock.calls.length, routes.length);
      } finally {
        await supervisor?.stop();
        lookup.mockRestore();
        email.mockRestore();
        install.mockRestore();
        transport.mockRestore();
        for (const key of envKeys) {
          if (saved[key] === undefined) delete process.env[key];
          else process.env[key] = saved[key];
        }
        upstream.closeAllConnections();
        await new Promise<void>((resolve) => upstream.close(() => resolve()));
        await rm(directory, { recursive: true, force: true });
      }
    });
  }
});
