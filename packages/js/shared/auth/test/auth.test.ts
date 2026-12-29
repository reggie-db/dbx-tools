import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  AUTH_GATE_SERVER_TIMING_NAME,
  getAuthStatus,
  logout,
  resolveAuthGateBasePath,
} from "../index.ts";
import { AUTH_BASE_PATH, isAuthPath, passkeyDisplayName } from "../src/auth.ts";

describe("isAuthPath", () => {
  it("matches the auth route boundary only", () => {
    assert.equal(isAuthPath(AUTH_BASE_PATH), true);
    assert.equal(isAuthPath(`${AUTH_BASE_PATH}/status`), true);
    assert.equal(isAuthPath(`${AUTH_BASE_PATH}/status?fresh=true`), true);
    assert.equal(isAuthPath(`${AUTH_BASE_PATH}z/private`), false);
    assert.equal(isAuthPath(`${AUTH_BASE_PATH}-private`), false);
  });
});

describe("passkeyDisplayName", () => {
  it("combines a configurable prefix with the humanized subdomain", () => {
    assert.equal(passkeyDisplayName("DBX Tools", "demo.apps.example.com"), "DBX Tools Demo");
    assert.equal(passkeyDisplayName("Acme", "sales-demo.example.com"), "Acme Sales Demo");
    assert.equal(passkeyDisplayName(undefined, "demo.apps.example.com"), "Demo");
    assert.equal(passkeyDisplayName("Demo", "demo.apps.example.com"), "Demo");
  });
});

describe("browser auth response contracts", () => {
  it("validates status through the shared schema and strips unknown fields", async () => {
    const originalFetch = globalThis.fetch;
    const requested: unknown[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, args: Parameters<typeof fetch>) => {
        requested.push(args);
        return Response.json({
          authenticated: true,
          enabled: true,
          email: "user@example.com",
          passkeysEnabled: true,
          passkeyNamePrefix: "Workspace",
          unknown: "ignored",
        });
      },
    });
    try {
      assert.deepEqual(await getAuthStatus(), {
        authenticated: true,
        enabled: true,
        email: "user@example.com",
        passkeysEnabled: true,
        passkeyNamePrefix: "Workspace",
      });
      assert.deepEqual(requested, [[`${AUTH_BASE_PATH}/status`, { credentials: "include" }]]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("rejects invalid status fields and unsuccessful HTTP responses", async () => {
    const originalFetch = globalThis.fetch;
    try {
      for (const value of [
        null,
        {},
        { authenticated: "true", enabled: true },
        { authenticated: false, enabled: true, email: null },
        { authenticated: false, enabled: true, passkeysEnabled: 1 },
        { authenticated: false, enabled: true, passkeyNamePrefix: false },
      ]) {
        globalThis.fetch = new Proxy(originalFetch, { apply: async () => Response.json(value) });
        await assert.rejects(getAuthStatus(), /invalid response/);
      }
      globalThis.fetch = new Proxy(originalFetch, {
        apply: async () => new Response(null, { status: 503 }),
      });
      await assert.rejects(getAuthStatus(), /Auth status failed with 503/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("redirects after only a successful schema-valid logout response", async () => {
    const originalFetch = globalThis.fetch;
    const originalLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
    const destinations: string[] = [];
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { assign: (destination: string) => destinations.push(destination) },
    });
    try {
      for (const body of [
        null,
        {},
        { ok: true },
        { ok: "true", redirectTo: "/" },
        { ok: false, redirectTo: "/" },
      ]) {
        globalThis.fetch = new Proxy(originalFetch, { apply: async () => Response.json(body) });
        assert.equal(await logout(), false);
      }
      globalThis.fetch = new Proxy(originalFetch, {
        apply: async () => Response.json({ ok: true, redirectTo: "/failed" }, { status: 503 }),
      });
      assert.equal(await logout(), false);
      assert.deepEqual(destinations, []);
      globalThis.fetch = new Proxy(originalFetch, {
        apply: async () => Response.json({ ok: true, redirectTo: "/signed-out", unknown: true }),
      });
      assert.equal(await logout(), true);
      assert.deepEqual(destinations, ["/signed-out"]);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalLocation) Object.defineProperty(globalThis, "location", originalLocation);
      else Reflect.deleteProperty(globalThis, "location");
    }
  });

  it("resolves the gate base path only from published plugin config or proxy timing", () => {
    const originalPerformance = Object.getOwnPropertyDescriptor(globalThis, "performance");
    const withNavigationTiming = (names: string[]) => {
      Object.defineProperty(globalThis, "performance", {
        configurable: true,
        value: {
          getEntriesByType: (type: string) =>
            type === "navigation" ? [{ serverTiming: names.map((name) => ({ name })) }] : [],
        },
      });
    };
    try {
      withNavigationTiming([]);
      assert.equal(resolveAuthGateBasePath(), undefined);
      assert.equal(resolveAuthGateBasePath({}), undefined);
      assert.equal(resolveAuthGateBasePath({ enabled: false }), undefined);
      assert.equal(resolveAuthGateBasePath({ enabled: true }), AUTH_BASE_PATH);
      assert.equal(
        resolveAuthGateBasePath({ enabled: true, basePath: "/custom/auth" }),
        "/custom/auth",
      );

      withNavigationTiming(["other", AUTH_GATE_SERVER_TIMING_NAME]);
      assert.equal(resolveAuthGateBasePath({}), AUTH_BASE_PATH);
      assert.equal(resolveAuthGateBasePath({ enabled: false }), undefined);
    } finally {
      if (originalPerformance) {
        Object.defineProperty(globalThis, "performance", originalPerformance);
      } else {
        Reflect.deleteProperty(globalThis, "performance");
      }
    }
  });
});
