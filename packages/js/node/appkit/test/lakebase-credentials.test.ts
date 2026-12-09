import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as native from "@databricks/appkit";
import { createMockWorkspaceClient } from "@databricks/appkit/testing";
import * as authFetch from "@dbx-tools/auth-fetch";
import { LAKEBASE_CONNECTION_ROUTE } from "@dbx-tools/shared-appkit";
import { ACCESS_TOKEN_HEADER, USER_EMAIL_HEADER, USER_ID_HEADER } from "@dbx-tools/shared-core";
import { afterEach, describe, it, vi } from "vitest";

import { appkit } from "../index.ts";
import {
  createConnectionEndpoint,
  prepareConnectionEndpoint,
  registerLakebaseCredentials,
  registerLakebaseCredentialToken,
} from "../src/lakebase-credentials.ts";

vi.mock("@databricks/appkit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@databricks/appkit")>();
  return { ...actual, createApp: vi.fn(actual.createApp) };
});

vi.mock("@dbx-tools/auth-fetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dbx-tools/auth-fetch")>();
  return { ...actual, loadOrCreateBearerTokenFile: vi.fn(actual.loadOrCreateBearerTokenFile) };
});

vi.mock("../src/telemetry.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/telemetry.ts")>();
  return { ...actual, bindNativeTelemetryProvider: vi.fn(async () => false) };
});

type CredentialApp = Parameters<typeof registerLakebaseCredentials>[0];

function readyApp(password: NonNullable<Parameters<typeof native.lakebase>[0]>["pool"] = {}) {
  const server = native.server();
  const lakebase = native.lakebase();
  return {
    server: new server.plugin({}).exports(),
    lakebase: {
      ...new lakebase.plugin({
        pool: {
          host: "lakebase.invalid",
          user: "app-identity",
          database: "app-database",
          password: "app-password",
          port: 5432,
          sslMode: "require",
          ...password,
        },
      }).exports(),
      // Fake boot does not run native plugin setup. A distinct object provides
      // the stable public Lakebase handle without opening a database pool.
      pool: {} as CredentialApp["lakebase"]["pool"],
    },
    asUser: vi.fn(),
  };
}

function mockBoot(app = readyApp()) {
  const listened = vi.fn();
  const create = vi.mocked(native.createApp);
  create.mockImplementation(async (config) => {
    // The fake boot exposes real native plugin exports, but does not implement
    // the full generic request-scoped API that this test never uses.
    const exports = app as unknown as Awaited<ReturnType<typeof native.createApp>>;
    await config?.onPluginsReady?.(exports);
    listened();
    return exports;
  });
  const extend = vi.spyOn(app.server, "extend");
  return { create, extend, listened, app };
}

function configuration() {
  return {
    plugins: [native.server(), native.lakebase()],
    client: createMockWorkspaceClient(),
    autoConfigure: false,
    debug: false,
    cache: { enabled: false },
  } satisfies appkit.CreateAppConfig;
}

afterEach(() => {
  vi.mocked(native.createApp).mockRestore();
  vi.mocked(authFetch.loadOrCreateBearerTokenFile).mockRestore();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("published createApp credential wiring", () => {
  it("does not register a route or read a token file when omitted", async () => {
    const boot = mockBoot();
    const token = vi.mocked(authFetch.loadOrCreateBearerTokenFile);
    await appkit.createApp(configuration());
    assert.equal(boot.extend.mock.calls.length, 0);
    assert.equal(token.mock.calls.length, 0);
    assert.equal(boot.listened.mock.calls.length, 1);
  });

  it("rejects missing, renamed, substituted, or duplicate native plugins before boot", async () => {
    const boot = mockBoot();
    const token = vi.mocked(authFetch.loadOrCreateBearerTokenFile);
    for (const plugins of [
      [],
      [native.server()],
      [native.lakebase()],
      [{ ...native.server(), name: "renamed" }, native.lakebase()],
      [native.server(), { ...native.server(), name: "lakebase" }],
      [native.server(), native.lakebase(), native.lakebase()],
    ]) {
      await assert.rejects(
        appkit.createApp({
          ...configuration(),
          plugins,
          lakebaseCredentials: { bearerTokenFile: "/not-read" },
        }),
        /requires native server\(\) and lakebase\(\)/,
      );
    }
    assert.equal(boot.create.mock.calls.length, 0);
    assert.equal(token.mock.calls.length, 0);
  });

  it("rejects unusable options without disclosing their input", async () => {
    const boot = mockBoot();
    for (const lakebaseCredentials of [
      null,
      {},
      { bearerTokenFile: " " },
      { bearerTokenFile: 1 },
    ]) {
      await assert.rejects(
        appkit.createApp({
          ...configuration(),
          lakebaseCredentials: lakebaseCredentials as never,
        }),
        /requires a nonempty bearerTokenFile/,
      );
    }
    assert.equal(boot.create.mock.calls.length, 0);
  });

  it("sanitizes provider configuration and token-file failures before listening", async () => {
    const boot = mockBoot();
    const token = vi.mocked(authFetch.loadOrCreateBearerTokenFile);
    const provider = vi.spyOn(boot.app.lakebase, "getPgConfig");
    provider.mockImplementation(() => {
      throw new Error("private-provider-details");
    });
    const options = {
      ...configuration(),
      lakebaseCredentials: { bearerTokenFile: "/private/broker.token" },
    };
    await assert.rejects(appkit.createApp(options), (error: Error) => {
      assert.equal(error.message.includes("private-provider-details"), false);
      return /usable native Lakebase connection and password provider/.test(error.message);
    });
    assert.equal(token.mock.calls.length, 0);
    provider.mockReturnValue({
      host: "lakebase.invalid",
      port: 5432,
      user: "app-identity",
      database: "app-database",
      ssl: { rejectUnauthorized: true },
      password: undefined,
    });
    await assert.rejects(
      appkit.createApp(options),
      /usable native Lakebase connection and password provider/,
    );
    provider.mockReturnValue({
      host: "lakebase.invalid",
      port: 5432,
      user: "app-identity",
      database: "app-database",
      ssl: { rejectUnauthorized: true },
      password: "app-password",
    });
    token.mockRejectedValue(new Error("EACCES /private/broker.token"));
    await assert.rejects(appkit.createApp(options), (error: Error) => {
      assert.equal(error.message.includes(options.lakebaseCredentials.bearerTokenFile), false);
      assert.equal(error.cause, undefined);
      return /could not be initialized/.test(error.message);
    });
    assert.equal(boot.extend.mock.calls.length, 0);
    assert.equal(boot.listened.mock.calls.length, 0);
  });

  it("awaits the caller hook, removes private options upstream, and preserves hook errors", async () => {
    const boot = mockBoot();
    vi.mocked(authFetch.loadOrCreateBearerTokenFile).mockResolvedValue("broker-token");
    let enter!: () => void;
    let release!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const failure = new Error("caller hook failed");
    const pending = appkit.createApp({
      ...configuration(),
      lakebaseCredentials: { bearerTokenFile: "/private/broker.token" },
      onPluginsReady: async (app) => {
        // Native plugin types must survive the wrapper's additional option.
        assert.equal(typeof app.lakebase.getPgConfig, "function");
        assert.equal(typeof app.server.extend, "function");
        enter();
        await gate;
        throw failure;
      },
    });
    const rejected = assert.rejects(pending, (error) => error === failure);
    await entered;
    assert.equal(boot.extend.mock.calls.length, 1);
    assert.equal(boot.listened.mock.calls.length, 0);
    assert.equal(Object.hasOwn(boot.create.mock.calls[0]?.[0] ?? {}, "lakebaseCredentials"), false);
    release();
    await rejected;
    assert.equal(boot.listened.mock.calls.length, 0);
  });

  it("rejects blank process-scoped tokens without file I/O or route registration", () => {
    const boot = mockBoot();
    const token = vi.mocked(authFetch.loadOrCreateBearerTokenFile);
    for (const value of ["", " "]) {
      assert.throws(
        () => registerLakebaseCredentialToken(boot.app, value),
        /nonempty Lakebase credential broker token/,
      );
    }
    assert.equal(boot.extend.mock.calls.length, 0);
    assert.equal(token.mock.calls.length, 0);
  });
});

describe("consumer Lakebase connection endpoint", () => {
  it("can prepare the route before listening without authorizing a consumer", () => {
    const app = readyApp();
    const extend = vi.spyOn(app.server, "extend");
    const config = vi.spyOn(app.lakebase, "getPgConfig");
    const mint = vi.spyOn(authFetch, "createBearerToken");
    prepareConnectionEndpoint(app);
    prepareConnectionEndpoint(app);
    assert.equal(extend.mock.calls.length, 1);
    assert.equal(config.mock.calls.length, 1);
    assert.equal(mint.mock.calls.length, 0);
    const consumer = createConnectionEndpoint(app);
    assert.equal(extend.mock.calls.length, 1);
    assert.equal(config.mock.calls.length, 1);
    assert.equal(mint.mock.calls.length, 1);
    consumer.revoke();
  });

  it("mints one bearer per handle, reuses the native broker, and validates diagnostics", () => {
    const app = readyApp();
    const extend = vi.spyOn(app.server, "extend");
    const config = vi.spyOn(app.lakebase, "getPgConfig");
    const mint = vi.spyOn(authFetch, "createBearerToken");
    assert.throws(
      () => createConnectionEndpoint(app, { consumerId: "secret / invalid" }),
      /consumerId/,
    );
    assert.equal(config.mock.calls.length, 0);
    assert.equal(mint.mock.calls.length, 0);
    const first = createConnectionEndpoint(app, { consumerId: "slides" });
    assert.equal(mint.mock.calls.length, 1);
    const second = createConnectionEndpoint(app);
    assert.equal(mint.mock.calls.length, 2);
    assert.match(first.bearerToken, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(first.bearerToken, second.bearerToken);
    assert.equal(config.mock.calls.length, 1);
    assert.equal(extend.mock.calls.length, 1);
    assert.throws(() => first.getUrl(), /not.*start/i);
    first.revoke();
    first.revoke();
    second.revoke();
  });
});

describe("native AppKit credential HTTP route", () => {
  it("uses one app-owned native provider with fail-closed authentication and sanitized responses", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-appkit-credentials-"));
    const tokenFile = join(directory, "private", "broker.token");
    const brokerToken = "broker-token";
    const passwordSecret = "app-password";
    const expectedConnection = (password: string) => {
      const uri = `postgresql://app-identity:${encodeURIComponent(password)}@lakebase.invalid:5432/app-database?sslmode=verify-full`;
      return {
        host: "lakebase.invalid",
        port: 5432,
        database: "app-database",
        user: "app-identity",
        password,
        sslmode: "verify-full",
        uri,
      };
    };
    const providerError = "private password, token, and endpoint details";
    const notices: string[] = [];
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      notices.push(String(chunk));
      return true;
    });
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DATABRICKS_WORKSPACE_ID", "test-workspace");
    vi.stubEnv("DATABRICKS_HOST", "https://workspace.invalid");
    vi.stubEnv("PGHOST", "lakebase.invalid");
    vi.stubEnv("PGDATABASE", "app-database");
    vi.stubEnv("LAKEBASE_ENDPOINT", "projects/test/branches/main/endpoints/test");
    vi.stubEnv("PGPORT", "5432");
    vi.stubEnv("PGSSLMODE", "require");
    let calls = 0;
    let value: unknown = passwordSecret;
    let reject = false;
    let gate: Promise<string> | undefined;
    let providerEntered: (() => void) | undefined;
    const provider = async () => {
      calls++;
      assert.equal(native.getCallerContext(), undefined);
      providerEntered?.();
      if (reject) throw new Error(providerError);
      if (gate) return gate;
      return value as string;
    };
    const descriptor = native.lakebase({
      pool: {
        host: "lakebase.invalid",
        database: "app-database",
        user: "app-identity",
        password: provider,
        workspaceClient: createMockWorkspaceClient(),
      },
    });
    const originalExports = descriptor.plugin.prototype.exports;
    let pgConfigCalls = 0;
    let capturedConfig: ReturnType<CredentialApp["lakebase"]["getPgConfig"]> | undefined;
    vi.spyOn(descriptor.plugin.prototype, "exports").mockImplementation(function (
      this: InstanceType<typeof descriptor.plugin>,
    ) {
      const exports = originalExports.call(this);
      const original = exports.getPgConfig;
      exports.getPgConfig = () => {
        pgConfigCalls++;
        capturedConfig = original();
        return capturedConfig;
      };
      return exports;
    });
    const signals = {
      SIGINT: new Set(process.listeners("SIGINT")),
      SIGTERM: new Set(process.listeners("SIGTERM")),
    };
    let app: CredentialApp | undefined;
    const firstScopedToken = "first-scoped-token";
    const secondScopedToken = "second-scoped-token";
    let revokeFirst!: () => void;
    let revokeSecond!: () => void;
    let routeRegistrations = 0;
    try {
      // Initialize through the real helper, then use its persisted value.
      // Missing parents also exercise the path-free AppKit startup notice.
      let hookEntered!: () => void;
      let releaseHook!: () => void;
      const entered = new Promise<void>((resolve) => {
        hookEntered = resolve;
      });
      const hookGate = new Promise<void>((resolve) => {
        releaseHook = resolve;
      });
      const boot = appkit.createApp({
        ...configuration(),
        plugins: [native.server({ host: "127.0.0.1", port: 0, staticPath: directory }), descriptor],
        disableInternalTelemetry: true,
        lakebaseCredentials: { bearerTokenFile: tokenFile },
        onPluginsReady: async (ready) => {
          assert.throws(() => ready.server.getServer(), /not.*start/i);
          const extend = vi.spyOn(ready.server, "extend");
          revokeFirst = registerLakebaseCredentialToken(ready, firstScopedToken);
          // Native exports may be presented through different API wrappers.
          // Their stable pool identity must still reuse the captured provider.
          revokeSecond = registerLakebaseCredentialToken(
            { server: ready.server, lakebase: { ...ready.lakebase } },
            secondScopedToken,
          );
          routeRegistrations = extend.mock.calls.length;
          hookEntered();
          await hookGate;
        },
      });
      await entered;
      assert.equal(pgConfigCalls, 1);
      assert.equal(routeRegistrations, 0);
      assert.equal(calls, 0);
      assert.ok(notices.includes("bearer token file created\n"));
      assert.equal(notices.join("").includes(tokenFile), false);
      const storedToken = (await readFile(tokenFile, "utf8")).trim();
      assert.equal(notices.join("").includes(storedToken), false);
      releaseHook();
      app = await boot;
      const server = app.server.getServer();
      if (!server.listening) await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address === "object");
      const base = `http://127.0.0.1:${address.port}`;
      const request = (
        headers: Record<string, string> = {},
        body?: string,
        path = LAKEBASE_CONNECTION_ROUTE,
        method = "POST",
      ) => fetch(`${base}${path}`, { method, headers, body });
      const auth = { Authorization: `Bearer ${storedToken}` };
      const firstAuth = { Authorization: `Bearer ${firstScopedToken}` };
      const secondAuth = { Authorization: `Bearer ${secondScopedToken}` };
      const assertResponse = async (response: Response, status: number, expected: unknown) => {
        assert.equal(response.status, status);
        assert.equal(response.headers.get("cache-control"), "no-store");
        const body: unknown = await response.json();
        assert.deepEqual(body, expected);
      };

      const unauthorizedHeaders: Record<string, string>[] = [
        {},
        { Authorization: `Bearer ${brokerToken}` },
        { [ACCESS_TOKEN_HEADER]: "forwarded-token", [USER_ID_HEADER]: "caller" },
        { Authorization: "Bearer platform-oauth" },
        { "X-Dbx-Tools-Lakebase-Authorization": `Bearer ${storedToken}` },
      ];
      for (const headers of unauthorizedHeaders) {
        const response = await request(headers);
        assert.equal(response.headers.get("www-authenticate"), "Bearer");
        await assertResponse(response, 401, { error: "Unauthorized." });
      }
      assert.equal(calls, 0);
      await assertResponse(await request(auth), 200, expectedConnection(passwordSecret));
      await assertResponse(
        await request({
          ...auth,
          [ACCESS_TOKEN_HEADER]: "caller-obo-token",
          [USER_ID_HEADER]: "another-user",
          [USER_EMAIL_HEADER]: "another-user@example.com",
        }),
        200,
        expectedConnection(passwordSecret),
      );
      await assertResponse(
        await request({ ...auth, "Content-Type": "application/json" }, "{}"),
        200,
        expectedConnection(passwordSecret),
      );
      const beforeInvalid = calls;
      for (const selector of ["endpoint", "profile", "host", "user", "role", "database"]) {
        await assertResponse(
          await request(
            { ...auth, "Content-Type": "application/json" },
            JSON.stringify({ [selector]: "other" }),
          ),
          400,
          { error: "Invalid credential request." },
        );
        await assertResponse(
          await request(auth, undefined, `${LAKEBASE_CONNECTION_ROUTE}?${selector}=other`),
          400,
          { error: "Invalid credential request." },
        );
      }
      await assertResponse(await request({ ...auth, "Content-Type": "text/plain" }, "other"), 400, {
        error: "Invalid credential request.",
      });
      await assertResponse(
        await request({ ...auth, "Content-Type": "application/json" }, "[]"),
        400,
        { error: "Invalid credential request." },
      );
      const wrongMethod = await request(auth, undefined, LAKEBASE_CONNECTION_ROUTE, "GET");
      assert.equal(wrongMethod.headers.get("allow"), "POST");
      await assertResponse(wrongMethod, 405, { error: "Use POST." });
      assert.equal(calls, beforeInvalid);

      reject = true;
      await assertResponse(await request(auth), 503, { error: "Lakebase credential unavailable." });
      reject = false;
      for (value of [undefined, null, "", " ", 1, {}]) {
        await assertResponse(await request(auth), 503, {
          error: "Lakebase credential unavailable.",
        });
      }
      value = passwordSecret;
      await assertResponse(await request(auth), 200, expectedConnection(passwordSecret));

      // Controlled promises establish concurrent requests, without sleep-based
      // ordering or a second implementation of native refresh deduplication.
      let release!: (password: string) => void;
      gate = new Promise<string>((resolve) => {
        release = resolve;
      });
      let enteredProvider!: () => void;
      const providerReady = new Promise<void>((resolve) => {
        enteredProvider = resolve;
      });
      const expectedCalls = calls + 2;
      providerEntered = () => {
        if (calls === expectedCalls) enteredProvider();
      };
      const pending = [request(auth), request(auth)];
      await providerReady;
      release(passwordSecret);
      for (const response of await Promise.all(pending)) {
        await assertResponse(response, 200, expectedConnection(passwordSecret));
      }
      gate = undefined;
      assert.equal(pgConfigCalls, 1);
      assert.equal(notices.join("").includes(providerError), false);
      assert.equal(notices.join("").includes(passwordSecret), false);

      assert.ok(capturedConfig);
      capturedConfig.host = "mutated.invalid";
      capturedConfig.database = "other-database";
      capturedConfig.user = "other-user";
      capturedConfig.password = "other-password";
      await assertResponse(await request(firstAuth), 200, expectedConnection(passwordSecret));
      await assertResponse(await request(secondAuth), 200, expectedConnection(passwordSecret));
      revokeFirst();
      revokeFirst();
      const beforeRevoked = calls;
      await assertResponse(await request(firstAuth), 401, { error: "Unauthorized." });
      assert.equal(calls, beforeRevoked);
      await assertResponse(await request(secondAuth), 200, expectedConnection(passwordSecret));
      await assertResponse(await request(auth), 200, expectedConnection(passwordSecret));

      // Revocation also blocks a response that was waiting on the provider.
      let finishPassword!: (password: string) => void;
      gate = new Promise<string>((resolve) => {
        finishPassword = resolve;
      });
      let scopedProviderEntered!: () => void;
      const scopedEntered = new Promise<void>((resolve) => {
        scopedProviderEntered = resolve;
      });
      providerEntered = scopedProviderEntered;
      const revokedWhilePending = request(secondAuth);
      await scopedEntered;
      revokeSecond();
      finishPassword(passwordSecret);
      await assertResponse(await revokedWhilePending, 401, { error: "Unauthorized." });
      gate = undefined;
      const afterRevoke = calls;
      await assertResponse(await request(secondAuth), 401, { error: "Unauthorized." });
      assert.equal(calls, afterRevoke);
      await assertResponse(await request(auth), 200, expectedConnection(passwordSecret));
      assert.equal(pgConfigCalls, 1);

      // Rotation is restart-based: the in-memory broker token is unchanged.
      await writeFile(tokenFile, "rotated-token\n");
      await assertResponse(await request(auth), 200, expectedConnection(passwordSecret));
      await assertResponse(await request({ Authorization: "Bearer rotated-token" }), 401, {
        error: "Unauthorized.",
      });
    } finally {
      stderr.mockRestore();
      if (app) {
        const server = app.server.getServer();
        server.closeAllConnections();
        await new Promise<void>((resolve, rejectClose) =>
          server.close((error) => (error ? rejectClose(error) : resolve())),
        );
        await app.lakebase.pool.end();
      }
      // The native production API installs signal handlers and has no public
      // non-exiting app shutdown. This file boots only one real app.
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        for (const listener of process.listeners(signal)) {
          if (!signals[signal].has(listener)) process.removeListener(signal, listener);
        }
      }
      await rm(directory, { recursive: true, force: true });
    }
  });
});
