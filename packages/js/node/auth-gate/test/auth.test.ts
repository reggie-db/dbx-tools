import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createKyselyAdapter } from "@better-auth/kysely-adapter";
import { getMigrations } from "better-auth/db/migration";

import { createAuthStorage, resolveAuthStorageConfig } from "../src/auth-storage.ts";
import { createPasswordlessAuth } from "../src/auth.ts";

describe("auth storage", () => {
  it("uses a platform data path unless explicitly configured", () => {
    const automatic = resolveAuthStorageConfig({});
    assert.equal(automatic.mode, "auto");
    assert.match(automatic.sqlitePath, /dbx-tools.*auth.*auth\.sqlite/);
    assert.deepEqual(
      resolveAuthStorageConfig({ storage: "sqlite", sqlitePath: "/tmp/auth.sqlite" }),
      { mode: "sqlite", sqlitePath: "/tmp/auth.sqlite" },
    );
  });

  it("prefers a supplied Lakebase pool in auto mode", async () => {
    const pool = {
      connect: async () => {
        throw new Error("not used");
      },
      end: async () => undefined,
      options: {},
      query: async () => ({ rows: [], rowCount: 0 }),
    };
    const storage = await createAuthStorage({ storage: "auto" }, pool);
    assert.equal(storage.kind, "lakebase");
    assert.equal(storage.database, pool);
  });

  it("qualifies native PostgreSQL queries and migrations without changing the shared pool", async () => {
    const pool = {
      connect: async () => {
        throw new Error("must not open a connection while configuring storage");
      },
      end: async () => undefined,
      options: {},
    };
    const storage = await createAuthStorage({ storage: "lakebase", schemaName: "app_auth" }, pool);
    assert.equal(storage.kind, "lakebase");
    assert.equal(storage.pool, pool);
    const adapter = await createKyselyAdapter({ database: storage.database });
    assert.equal(adapter.schemaName, "app_auth");
    assert.equal(adapter.transaction, true);
    assert.ok(adapter.kysely);
    assert.equal(
      adapter.kysely.selectFrom("passkey").selectAll().compile().sql,
      'select * from "app_auth"."passkey"',
    );
    await storage.close();
  });

  it("requires a Lakebase pool for explicit durable authentication storage", async () => {
    await assert.rejects(
      createAuthStorage({ storage: "lakebase", schemaName: "app_auth" }),
      /no Lakebase pool was supplied/,
    );
  });

  it("does not silently discard credentials in memory when SQLite cannot open", async () => {
    await assert.rejects(
      createAuthStorage({ storage: "auto", sqlitePath: "/dev/null/auth.sqlite" }),
    );
  });

  it("still throws for explicit sqlite mode when sqlite cannot open", async () => {
    await assert.rejects(
      createAuthStorage({ storage: "sqlite", sqlitePath: "/dev/null/auth.sqlite" }),
    );
  });
});

describe("Better Auth runtime", () => {
  let directory: string;
  const rateLimitedRuntime = async (sqlitePath: string) =>
    createPasswordlessAuth({
      storage: await createAuthStorage({ storage: "sqlite", sqlitePath }),
      baseURL: "http://localhost",
      basePath: "/api/email/auth",
      appName: "Rate limit fixture",
      passkeys: false,
      secret: "test-secret-at-least-thirty-two-characters",
      sessionTtlSeconds: 3600,
      codeTtlSeconds: 600,
      maxAttempts: 5,
      authorizeIdentity: () => true,
      sendCode: async () => undefined,
    });

  before(async () => {
    directory = await mkdtemp(join(tmpdir(), "dbx-tools-auth-"));
  });

  after(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("isolates request limits between distinct authentication databases", async () => {
    const first = await rateLimitedRuntime(join(directory, "rate-limit-first.sqlite"));
    const second = await rateLimitedRuntime(join(directory, "rate-limit-second.sqlite"));
    const request = () => rateLimitRequest("198.51.100.91");

    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        assert.equal((await first.handler(request())).status, 200);
      }
      const limited = await first.handler(request());
      assert.equal(limited.status, 429);
      assert.ok(Number(limited.headers.get("x-retry-after")) > 0);
      assert.equal((await second.handler(request())).status, 200);
      assert.equal((await first.handler(request())).status, 429);
    } finally {
      await first.close();
      await second.close();
    }
  });

  it("shares concurrent request limits across runtimes and preserves them after restart", async () => {
    const sqlitePath = join(directory, "rate-limit-shared.sqlite");
    const first = await rateLimitedRuntime(sqlitePath);
    const second = await rateLimitedRuntime(sqlitePath);
    const request = () => rateLimitRequest("198.51.100.92");

    try {
      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, index) => (index % 2 ? first : second).handler(request())),
      );
      assert.equal(responses.filter(({ status }) => status === 200).length, 5);
      assert.equal(responses.filter(({ status }) => status === 429).length, 3);
    } finally {
      await first.close();
      await second.close();
    }

    const restarted = await rateLimitedRuntime(sqlitePath);
    try {
      assert.equal((await restarted.handler(request())).status, 429);
      const otherClient = rateLimitRequest("198.51.100.93");
      assert.equal((await restarted.handler(otherClient)).status, 200);
    } finally {
      await restarted.close();
    }
  });

  it("migrates database-backed limits into an existing authentication database", async () => {
    const sqlitePath = join(directory, "rate-limit-migrated.sqlite");
    const storage = await createAuthStorage({ storage: "sqlite", sqlitePath });
    try {
      const migrations = await getMigrations({ database: storage.database });
      await migrations.runMigrations();
    } finally {
      await storage.close();
    }

    const runtime = await rateLimitedRuntime(sqlitePath);
    const request = () => rateLimitRequest("198.51.100.94");
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        assert.equal((await runtime.handler(request())).status, 200);
      }
      assert.equal((await runtime.handler(request())).status, 429);
    } finally {
      await runtime.close();
    }
  });

  it("uses a persistent SQLite fallback after PostgreSQL startup fails", async () => {
    const path = join(directory, "postgres-fallback.sqlite");
    const pool = {
      connect: async () => {
        throw new Error("PostgreSQL unavailable");
      },
      end: async () => undefined,
      options: {},
    };
    let code = "";
    const createRuntime = async () =>
      createPasswordlessAuth({
        storage: await createAuthStorage(
          { storage: "auto", schemaName: "app_auth", sqlitePath: path },
          pool,
        ),
        baseURL: "http://localhost",
        basePath: "/api/email/auth",
        appName: "Test app",
        secret: "stable-test-secret-at-least-thirty-two-characters",
        sessionTtlSeconds: 3600,
        codeTtlSeconds: 600,
        maxAttempts: 5,
        authorizeIdentity: () => true,
        sendCode: async (_email, value) => {
          code = value;
        },
      });
    const first = await createRuntime();
    let cookie: string | undefined;
    try {
      const sendRequest = jsonRequest("/email-otp/send-verification-otp", {
        email: "fallback@example.com",
        type: "sign-in",
      });
      sendRequest.headers.set("x-real-ip", "192.0.2.77");
      const send = await first.handler(sendRequest);
      assert.equal(send.status, 200);
      const verifyRequest = jsonRequest("/sign-in/email-otp", {
        email: "fallback@example.com",
        otp: code,
      });
      verifyRequest.headers.set("x-real-ip", "192.0.2.77");
      const verify = await first.handler(verifyRequest);
      assert.equal(verify.status, 200);
      cookie = verify.headers.getSetCookie()[0]?.split(";")[0];
      assert.ok(cookie);
    } finally {
      await first.close();
    }
    const second = await createRuntime();
    try {
      assert.equal(await second.session(new Headers({ cookie })), "fallback@example.com");
    } finally {
      await second.close();
    }
  });

  it("does not fall back from an explicitly required PostgreSQL database", async () => {
    const storage = await createAuthStorage(
      { storage: "lakebase", schemaName: "app_auth" },
      {
        connect: async () => {
          throw new Error("PostgreSQL unavailable");
        },
        end: async () => undefined,
        options: {},
      },
    );
    await assert.rejects(
      createPasswordlessAuth({
        storage,
        baseURL: "http://localhost",
        appName: "Test app",
        secret: "stable-test-secret-at-least-thirty-two-characters",
        sessionTtlSeconds: 3600,
        codeTtlSeconds: 600,
        maxAttempts: 5,
        authorizeIdentity: () => true,
        sendCode: async () => undefined,
      }),
      /PostgreSQL unavailable/,
    );
  });

  it("bootstraps an authorized user by OTP and exposes passkey APIs", async () => {
    let sentCode = "";
    let resolveSent!: () => void;
    const sent = new Promise<void>((resolve) => {
      resolveSent = resolve;
    });
    const runtime = await createPasswordlessAuth({
      storage: await createAuthStorage({
        storage: "sqlite",
        sqlitePath: join(directory, "auth.sqlite"),
      }),
      baseURL: "http://localhost",
      basePath: "/api/email/auth",
      logoutRedirectPath: "/login",
      appName: "Test app",
      passkeyNamePrefix: "DBX Tools",
      secret: "test-secret-at-least-thirty-two-characters",
      sessionTtlSeconds: 3600,
      codeTtlSeconds: 600,
      maxAttempts: 5,
      authorizeIdentity: (email) => email.endsWith("@example.com"),
      sendCode: async (_email, code) => {
        sentCode = code;
        resolveSent();
      },
    });

    // OTP send + verify go through better-auth's native emailOTP endpoints
    // (there is no compatibility wrapper).
    const request = await runtime.handler(
      jsonRequest("/email-otp/send-verification-otp", {
        email: "Ada@Example.com",
        type: "sign-in",
      }),
    );
    assert.equal(request.status, 200);
    await sent;
    assert.match(sentCode, /^\d{6}$/);

    const verify = await runtime.handler(
      jsonRequest("/sign-in/email-otp", {
        email: "ada@example.com",
        otp: sentCode,
        name: "ada",
      }),
    );
    assert.equal(verify.status, 200);
    const cookie = verify.headers.getSetCookie()[0]?.split(";")[0];
    assert.ok(cookie);

    const status = await runtime.handler(authRequest("/status", { cookie }));
    assert.deepEqual(await status.json(), {
      authenticated: true,
      email: "ada@example.com",
      enabled: true,
      passkeysEnabled: true,
      passkeyNamePrefix: "DBX Tools",
    });

    const passkeys = await runtime.handler(authRequest("/passkey/list-user-passkeys", { cookie }));
    assert.equal(passkeys.status, 200);

    const registration = await runtime.handler(
      authRequest("/passkey/generate-register-options", { cookie }),
    );
    assert.equal(registration.status, 200);
    const registrationOptions = (await registration.json()) as {
      rp?: { id?: string; name?: string };
    };
    assert.equal(registrationOptions.rp?.id, "localhost");
    assert.equal(registrationOptions.rp?.name, "DBX Tools Localhost");

    const foreignLogout = await runtime.handler(
      authRequest("/logout", { cookie, origin: "https://untrusted.example" }, "POST"),
    );
    assert.equal(foreignLogout.status, 403);
    const foreignRefererLogout = await runtime.handler(
      new Request("http://localhost/api/email/auth/logout", {
        method: "POST",
        headers: { cookie, referer: "https://untrusted.example/account" },
      }),
    );
    assert.equal(foreignRefererLogout.status, 403);

    const logout = await runtime.handler(authRequest("/logout", { cookie }, "POST"));
    assert.deepEqual(await logout.json(), { ok: true, redirectTo: "/login" });
    const loggedOutStatus = await runtime.handler(authRequest("/status", { cookie }));
    assert.deepEqual(await loggedOutStatus.json(), {
      authenticated: false,
      enabled: true,
      passkeysEnabled: true,
      passkeyNamePrefix: "DBX Tools",
    });
    await runtime.close();
  });

  it("scopes passkey challenges to each full tunnel hostname", async () => {
    const runtimes = await Promise.all(
      ["alpha.tunnels.example.com", "beta.tunnels.example.com"].map(async (hostname) => {
        const origin = `https://${hostname}`;
        return {
          hostname,
          origin,
          runtime: await createPasswordlessAuth({
            storage: await createAuthStorage({
              storage: "sqlite",
              sqlitePath: join(directory, `${hostname}.sqlite`),
            }),
            baseURL: origin,
            appName: "Test app",
            secret: "test-secret-at-least-thirty-two-characters",
            sessionTtlSeconds: 3600,
            codeTtlSeconds: 600,
            maxAttempts: 5,
            authorizeIdentity: () => true,
            sendCode: async () => undefined,
          }),
        };
      }),
    );

    try {
      for (const { hostname, origin, runtime } of runtimes) {
        const response = await runtime.handler(
          new Request(`${origin}/api/auth/passkey/generate-authenticate-options`, {
            headers: { origin },
          }),
        );
        assert.equal(response.status, 200);
        const options = (await response.json()) as { rpId?: string };
        assert.equal(options.rpId, hostname);
        assert.notEqual(options.rpId, "example.com");
      }
    } finally {
      await Promise.all(runtimes.map(({ runtime }) => runtime.close()));
    }
  });

  it("can disable passkey APIs while keeping email OTP available", async () => {
    const runtime = await createPasswordlessAuth({
      storage: await createAuthStorage({
        storage: "sqlite",
        sqlitePath: join(directory, "passkeys-disabled.sqlite"),
      }),
      baseURL: "http://localhost",
      basePath: "/api/email/auth",
      appName: "Test app",
      passkeys: false,
      secret: "test-secret-at-least-thirty-two-characters",
      sessionTtlSeconds: 3600,
      codeTtlSeconds: 600,
      maxAttempts: 5,
      authorizeIdentity: () => true,
      sendCode: async () => undefined,
    });

    try {
      assert.deepEqual(await runtime.status(new Headers()), {
        authenticated: false,
        enabled: true,
        passkeysEnabled: false,
      });
      const passkeyRoute = await runtime.handler(
        authRequest("/passkey/generate-authenticate-options"),
      );
      assert.equal(passkeyRoute.status, 404);
      const otpRoute = await runtime.handler(
        jsonRequest("/email-otp/send-verification-otp", {
          email: "ada@example.com",
          type: "sign-in",
        }),
      );
      assert.equal(otpRoute.status, 200);
    } finally {
      await runtime.close();
    }
  });

  it("does not deliver an OTP for an unauthorized identity", async () => {
    let sends = 0;
    const runtime = await createPasswordlessAuth({
      storage: await createAuthStorage({
        storage: "sqlite",
        sqlitePath: join(directory, "unauthorized.sqlite"),
      }),
      baseURL: "http://localhost",
      basePath: "/api/email/auth",
      appName: "Test app",
      secret: "test-secret-at-least-thirty-two-characters",
      sessionTtlSeconds: 3600,
      codeTtlSeconds: 600,
      maxAttempts: 5,
      authorizeIdentity: () => false,
      sendCode: async () => {
        sends++;
      },
    });

    const response = await runtime.handler(
      jsonRequest("/email-otp/send-verification-otp", {
        email: "person@outside.example",
        type: "sign-in",
      }),
    );
    // better-auth still answers 200 (it must not reveal whether an address is
    // allowed), but the unauthorized identity means no code is sent.
    assert.equal(response.status, 200);
    assert.equal(sends, 0);
    await runtime.close();
  });

  it("accepts configured overlay origins and rejects arbitrary origins", async () => {
    let sends = 0;
    const runtime = await createPasswordlessAuth({
      storage: await createAuthStorage({
        storage: "sqlite",
        sqlitePath: join(directory, "origin.sqlite"),
      }),
      baseURL: "http://localhost",
      trustedOrigins: ["http://172.30.212.215:6969"],
      basePath: "/api/email/auth",
      appName: "Test app",
      secret: "test-secret-at-least-thirty-two-characters",
      sessionTtlSeconds: 3600,
      codeTtlSeconds: 600,
      maxAttempts: 5,
      authorizeIdentity: () => true,
      sendCode: async () => {
        sends++;
      },
    });

    const response = await runtime.handler(
      jsonRequest(
        "/email-otp/send-verification-otp",
        { email: "user@example.com", type: "sign-in" },
        "http://172.30.212.215:6969",
      ),
    );
    assert.equal(response.status, 200);
    assert.equal(sends, 1);
    const untrusted = await runtime.handler(
      jsonRequest(
        "/email-otp/send-verification-otp",
        { email: "user@example.com", type: "sign-in" },
        "https://untrusted.example",
      ),
    );
    assert.equal(untrusted.status, 403);
    assert.equal(sends, 1);
    await runtime.close();
  });

  it("automatically accepts Databricks Apps origins only inside an App", async () => {
    const previous = process.env.DBX_TOOLS_DATABRICKS_APP_ENV;
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    let sends = 0;
    const runtime = await createPasswordlessAuth({
      storage: await createAuthStorage({
        storage: "sqlite",
        sqlitePath: join(directory, "databricks-app-origin.sqlite"),
      }),
      baseURL: "https://demo.apps.dbx.tools",
      basePath: "/api/email/auth",
      appName: "Test app",
      secret: "test-secret-at-least-thirty-two-characters",
      sessionTtlSeconds: 3600,
      codeTtlSeconds: 600,
      maxAttempts: 5,
      authorizeIdentity: () => true,
      sendCode: async () => {
        sends++;
      },
    });
    try {
      const platform = await runtime.handler(
        jsonRequest(
          "/email-otp/send-verification-otp",
          { email: "user@example.com", type: "sign-in" },
          "https://dbx-tools-demo-123.aws.databricksapps.com",
        ),
      );
      assert.equal(platform.status, 200);
      assert.equal(sends, 1);
      for (const [index, origin] of [
        "https://gtm-analytics-2548836972759138.18.azure.databricksapps.com",
        "https://cod-coach-8259564384396493.gcp.databricksapps.com",
      ].entries()) {
        const request = jsonRequest(
          "/email-otp/send-verification-otp",
          { email: `cloud-${index}@example.com`, type: "sign-in" },
          origin,
        );
        request.headers.set("x-real-ip", `198.51.100.${index + 10}`);
        const accepted = await runtime.handler(request);
        assert.equal(accepted.status, 200, origin);
      }
      sends = 1;
      for (const origin of [
        "https://evil-databricksapps.com",
        "http://dbx-tools-demo-123.aws.databricksapps.com",
      ]) {
        const rejected = await runtime.handler(
          jsonRequest(
            "/email-otp/send-verification-otp",
            { email: "user@example.com", type: "sign-in" },
            origin,
          ),
        );
        assert.equal(rejected.status, 403, origin);
      }
      assert.equal(sends, 1);
      const arbitrary = await runtime.handler(
        jsonRequest(
          "/email-otp/send-verification-otp",
          { email: "user@example.com", type: "sign-in" },
          "https://untrusted.example",
        ),
      );
      assert.equal(arbitrary.status, 403);
      assert.equal(sends, 1);
    } finally {
      await runtime.close();
      if (previous === undefined) delete process.env.DBX_TOOLS_DATABRICKS_APP_ENV;
      else process.env.DBX_TOOLS_DATABRICKS_APP_ENV = previous;
    }
  });

  it("serializes concurrent startup migrations for one SQLite file", async () => {
    const path = join(directory, "concurrent.sqlite");
    const options = (storage: Awaited<ReturnType<typeof createAuthStorage>>) => ({
      storage,
      baseURL: "http://localhost",
      appName: "Test app",
      secret: "test-secret-at-least-thirty-two-characters",
      sessionTtlSeconds: 3600,
      codeTtlSeconds: 600,
      maxAttempts: 5,
      authorizeIdentity: () => true,
      sendCode: async () => undefined,
    });
    const firstStorage = await createAuthStorage({ storage: "sqlite", sqlitePath: path });
    const secondStorage = await createAuthStorage({ storage: "sqlite", sqlitePath: path });

    const [first, second] = await Promise.all([
      createPasswordlessAuth(options(firstStorage)),
      createPasswordlessAuth(options(secondStorage)),
    ]);

    await first.close();
    await second.close();
  });
});

function rateLimitRequest(clientIp: string): Request {
  const request = jsonRequest("/email-otp/send-verification-otp", {
    email: "rate-limited@example.com",
    type: "sign-in",
  });
  request.headers.set("x-real-ip", clientIp);
  return request;
}

function authRequest(path: string, headers: Record<string, string> = {}, method = "GET"): Request {
  return new Request(`http://localhost/api/email/auth${path}`, {
    method,
    headers: { origin: "http://localhost", ...headers },
  });
}

function jsonRequest(path: string, body: unknown, origin = "http://localhost"): Request {
  return new Request(`http://localhost/api/email/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}
