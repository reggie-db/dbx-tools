import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { getRequestTags } from "@dbx-tools/appkit";
import {
  AUTH_BASE_PATH,
  AUTH_GATE_PLUGIN_NAME,
  resolveAuthGateBasePath,
  SESSION_COOKIE_NAME,
} from "@dbx-tools/shared-auth";
import {
  isTunnelHost,
  loginPageHtml,
  normalizeReturnTo,
  webHeaders,
  type AuthGateApi,
  type GateOptions,
} from "@dbx-tools/tunnel";
import type { Request, RequestHandler, Response } from "express";
import { mountGate } from "../src/gate.ts";
import { AuthGatePlugin, mountGateOnContext } from "../src/plugin.ts";

const PUBLIC_DOMAIN = "demo.apps.dbx.tools";

describe("isTunnelHost", () => {
  it("accepts any configured public tunnel domain", () => {
    const request = makeReq("demo.frp.example.com:443", "/");
    assert.equal(isTunnelHost(request, ["demo.apps.dbx.tools", "demo.frp.example.com"]), true);
    assert.equal(isTunnelHost(request, ["demo.apps.dbx.tools"]), false);
  });
});

/** A gate API double: every session is valid iff a cookie value is present. */
function fakeGate(overrides: Partial<AuthGateApi> = {}): AuthGateApi {
  return {
    basePath: AUTH_BASE_PATH,
    passkeysEnabled: true,
    isProtectedHost: (headers) => headers.get("host") === PUBLIC_DOMAIN,
    handler: async () => new globalThis.Response("{}", { status: 200 }),
    session: async (headers) =>
      headers.get("cookie")?.includes(`${SESSION_COOKIE_NAME}=tok`)
        ? "user@example.com"
        : undefined,
    status: async (headers) => ({
      authenticated: Boolean(headers.get("cookie")),
      email: headers.get("cookie") ? "user@example.com" : undefined,
      enabled: true,
      passkeysEnabled: true,
    }),
    close: async () => undefined,
    ...overrides,
  };
}

/** Capture what `mountGate` registers so tests can drive handlers directly. */
function mount(opts: Partial<GateOptions> = {}): {
  authMiddleware: RequestHandler;
  middleware: RequestHandler;
} {
  let authMiddleware: RequestHandler | undefined;
  let middleware: RequestHandler | undefined;
  mountGate({ gate: fakeGate(), publicDomain: PUBLIC_DOMAIN, ...opts }, (path, handler) => {
    if (path === AUTH_BASE_PATH) authMiddleware = handler;
    else middleware = handler;
  });
  assert.ok(authMiddleware, "auth middleware was registered");
  assert.ok(middleware, "gate middleware was registered");
  return { authMiddleware, middleware };
}

/** Minimal Express req/res doubles. */
function makeReq(host: string, url: string, cookie?: string): Request {
  return {
    url,
    originalUrl: url,
    headers: { host, ...(cookie ? { cookie } : {}) },
    socket: { remoteAddress: "127.0.0.1" },
    on: () => {},
  } as unknown as Request;
}

function makeRes(): Response & { statusCode?: number; jsonBody?: unknown; sentBody?: unknown } {
  const res = {
    statusCode: undefined as number | undefined,
    jsonBody: undefined as unknown,
    sentBody: undefined as unknown,
    setHeader() {},
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.jsonBody = body;
      return res;
    },
    type() {
      return res;
    },
    send(body: unknown) {
      res.sentBody = body;
      return res;
    },
  };
  return res as unknown as Response & {
    statusCode?: number;
    jsonBody?: unknown;
    sentBody?: unknown;
  };
}

describe("isTunnelHost", () => {
  it("matches the public domain (case-insensitive, port-stripped)", () => {
    assert.equal(isTunnelHost(makeReq("demo.apps.dbx.tools", "/"), PUBLIC_DOMAIN), true);
    assert.equal(isTunnelHost(makeReq("DEMO.APPS.DBX.TOOLS:443", "/"), PUBLIC_DOMAIN), true);
  });
  it("does not match localhost or the platform host", () => {
    assert.equal(isTunnelHost(makeReq("127.0.0.1:8000", "/"), PUBLIC_DOMAIN), false);
    assert.equal(isTunnelHost(makeReq("app.databricksapps.com", "/"), PUBLIC_DOMAIN), false);
  });
  it("matches nothing when no public domain is configured", () => {
    assert.equal(isTunnelHost(makeReq("demo.apps.dbx.tools", "/"), undefined), false);
  });
});

describe("Better Auth request headers", () => {
  it("supplies the nearest trusted client IP instead of an inbound claim", () => {
    const request = makeReq(PUBLIC_DOMAIN, "/");
    request.headers["x-forwarded-for"] = "spoofed, 203.0.113.8";
    assert.equal(webHeaders(request).get("x-real-ip"), "203.0.113.8");
  });
});

describe("gate middleware", () => {
  it("passes NON-tunnel traffic through untouched (platform / other local caller)", async () => {
    const { middleware } = mount();
    let nexted = false;
    const res = makeRes();
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      makeReq("127.0.0.1:8000", "/api/data"),
      res,
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, true);
    assert.equal(res.statusCode, undefined); // never short-circuited
  });

  it("401s tunnel /api/* without a session", async () => {
    const { middleware } = mount();
    let nexted = false;
    const res = makeRes();
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      makeReq(PUBLIC_DOMAIN, "/api/data"),
      res,
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, false);
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.jsonBody, {
      error: "authentication required",
      loginPath: `${AUTH_BASE_PATH}?returnTo=%2F`,
    });
  });

  it("preserves the same-origin referring page for an API login", async () => {
    const { middleware } = mount();
    const res = makeRes();
    const req = makeReq(PUBLIC_DOMAIN, "/api/data");
    req.headers.referer = `https://${PUBLIC_DOMAIN}/reports/weekly?team=data`;

    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      req,
      res,
      () => {},
    );

    assert.deepEqual(res.jsonBody, {
      error: "authentication required",
      loginPath: `${AUTH_BASE_PATH}?returnTo=${encodeURIComponent("/reports/weekly?team=data")}`,
    });
  });

  it("lets a tunnel /api/* with a valid session through, injecting identity", async () => {
    const originalTransport = process.env.TUNNEL_TRANSPORT;
    const originalToken = process.env.PORTR_TOKEN;
    const originalDomain = process.env.TUNNEL_PUBLIC_DOMAIN;
    process.env.TUNNEL_TRANSPORT = "portr";
    process.env.PORTR_TOKEN = "secret";
    process.env.TUNNEL_PUBLIC_DOMAIN = PUBLIC_DOMAIN;
    const { middleware } = mount();
    let nexted = false;
    const req = makeReq(PUBLIC_DOMAIN, "/api/data", `${SESSION_COOKIE_NAME}=tok`);
    try {
      await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
        req,
        makeRes(),
        () => {
          nexted = true;
        },
      );
      assert.equal(nexted, true);
      // Identity and request context are injected for downstream AppKit plugins.
      assert.equal(req.headers["x-forwarded-user"], "user@example.com");
      assert.equal(req.headers.cookie, undefined);
      assert.deepEqual(getRequestTags(req), { tunnel: "portr", tunnel_subdomain: "demo" });
    } finally {
      if (originalTransport === undefined) delete process.env.TUNNEL_TRANSPORT;
      else process.env.TUNNEL_TRANSPORT = originalTransport;
      if (originalToken === undefined) delete process.env.PORTR_TOKEN;
      else process.env.PORTR_TOKEN = originalToken;
      if (originalDomain === undefined) delete process.env.TUNNEL_PUBLIC_DOMAIN;
      else process.env.TUNNEL_PUBLIC_DOMAIN = originalDomain;
    }
  });

  it("lets the login routes through on tunnel traffic (open)", async () => {
    const { middleware } = mount();
    let nexted = false;
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      makeReq(PUBLIC_DOMAIN, `${AUTH_BASE_PATH}/status`),
      makeRes(),
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, true);
  });

  it("does not treat auth lookalike application routes as open", async () => {
    const { middleware } = mount();
    for (const path of [`${AUTH_BASE_PATH}z/private`, `${AUTH_BASE_PATH}-private`]) {
      const req = makeReq(PUBLIC_DOMAIN, path);
      req.headers["x-forwarded-user"] = "spoofed@example.com";
      const res = makeRes();
      let nexted = false;

      await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
        req,
        res,
        () => {
          nexted = true;
        },
      );

      assert.equal(nexted, false, path);
      assert.equal(res.statusCode, 401, path);
      assert.equal(req.headers["x-forwarded-user"], undefined, path);
    }
  });

  it("lets tunnel STATIC (non-api) through so the SPA can render", async () => {
    const { middleware } = mount();
    let nexted = false;
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      makeReq(PUBLIC_DOMAIN, "/index.html"),
      makeRes(),
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, true);
  });

  it("gates a `gatePaths` prefix (e.g. /ws) without a session", async () => {
    const { middleware } = mount({ gatePaths: ["/ws"] });
    let nexted = false;
    const res = makeRes();
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      makeReq(PUBLIC_DOMAIN, "/ws"),
      res,
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, false);
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.jsonBody, {
      error: "authentication required",
      loginPath: `${AUTH_BASE_PATH}?returnTo=%2F`,
    });
  });

  it("gates every application path when the root is protected", async () => {
    const { middleware } = mount({ gatePaths: ["/"] });
    for (const path of ["/", "/assets/app.js", "/ws"]) {
      const response = makeRes();
      await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
        makeReq(PUBLIC_DOMAIN, path),
        response,
        () => assert.fail(`${path} passed without a session`),
      );
      assert.equal(response.statusCode, 401);
    }
  });

  it("lets a `gatePaths` prefix through with a valid session", async () => {
    const { middleware } = mount({ gatePaths: ["/ws"] });
    let nexted = false;
    const req = makeReq(PUBLIC_DOMAIN, "/ws", `${SESSION_COOKIE_NAME}=tok`);
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      req,
      makeRes(),
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, true);
    assert.equal(req.headers["x-forwarded-user"], "user@example.com");
    assert.equal(req.headers["x-forwarded-email"], "user@example.com");
  });

  it("in app-gating mode, denies an unauthenticated browser navigation (for the login page)", async () => {
    const { middleware } = mount({
      gatePaths: ["/ws"],
      passkeyNamePrefix: "DBX Tools",
    });
    let nexted = false;
    const res = makeRes();
    const req = makeReq(PUBLIC_DOMAIN, "/");
    req.headers.accept = "text/html";
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      req,
      res,
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, false);
    assert.equal(res.statusCode, 401);
    assert.match(String(res.sentBody), /Sign in — Databricks App/);
    assert.match(String(res.sentBody), /data-return-to="\/"/);
    assert.match(String(res.sentBody), /data-passkey-name-prefix="DBX Tools"/);
    assert.match(String(res.sentBody), /autocomplete="email webauthn"/);
    assert.match(String(res.sentBody), /id="passkey-submit"[^>]*>Passkey<\/button>/);
    assert.match(String(res.sentBody), /id="create-passkey"[^>]+checked/);
    assert.match(String(res.sentBody), /aria-label="Create a passkey after sign-in"/);
  });

  it("preserves a deep navigation path through hosted login", async () => {
    const { middleware } = mount({ gatePaths: ["/ws"] });
    const res = makeRes();
    const req = makeReq(PUBLIC_DOMAIN, "/reports/weekly?team=data");
    req.headers.accept = "text/html";

    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      req,
      res,
      () => {},
    );

    assert.equal(res.statusCode, 401);
    assert.match(String(res.sentBody), /data-return-to="\/reports\/weekly\?team=data"/);
  });

  it("serves a dedicated login URL with a validated return path", async () => {
    const { authMiddleware } = mount();
    const res = makeRes();
    const req = makeReq(
      PUBLIC_DOMAIN,
      `${AUTH_BASE_PATH}?returnTo=${encodeURIComponent("/reports/weekly?team=data")}`,
    );
    req.headers.accept = "text/html";

    await Promise.resolve(authMiddleware(req, res, () => {}));

    assert.equal(res.statusCode, 200);
    assert.match(String(res.sentBody), /data-return-to="\/reports\/weekly\?team=data"/);
  });

  it("serves hosted login after Express strips the mounted auth path", async () => {
    const { authMiddleware } = mount();
    const res = makeRes();
    const req = makeReq(PUBLIC_DOMAIN, `${AUTH_BASE_PATH}?returnTo=%2Fbrand`);
    req.url = "/?returnTo=%2Fbrand";
    req.headers.accept = "text/html";

    await Promise.resolve(authMiddleware(req, res, () => {}));

    assert.equal(res.statusCode, 200);
    assert.match(String(res.sentBody), /<title>Sign in/);
    assert.match(String(res.sentBody), /data-return-to="\/brand"/);
  });

  it("escapes a return path before embedding it in the login script", async () => {
    const { authMiddleware } = mount();
    const res = makeRes();
    const req = makeReq(
      PUBLIC_DOMAIN,
      `${AUTH_BASE_PATH}?returnTo=${encodeURIComponent("/</script><script>alert(1)</script>")}`,
    );
    req.headers.accept = "text/html";

    await Promise.resolve(authMiddleware(req, res, () => {}));

    assert.doesNotMatch(String(res.sentBody), /data-return-to="\/<\/script>/);
    assert.match(String(res.sentBody), /data-return-to="\/%3C/);
  });

  it("without gatePaths, static still passes (self-protecting SPA model)", async () => {
    const { middleware } = mount();
    let nexted = false;
    const req = makeReq(PUBLIC_DOMAIN, "/");
    req.headers.accept = "text/html";
    await (middleware as (r: Request, s: Response, n: () => void) => Promise<void>)(
      req,
      makeRes(),
      () => {
        nexted = true;
      },
    );
    assert.equal(nexted, true);
  });

  it("registers one Better Auth middleware for every auth route", () => {
    const { authMiddleware } = mount();
    assert.ok(authMiddleware);
  });

  it("reports the gate disabled on non-tunnel hosts", async () => {
    const { authMiddleware } = mount();
    const res = makeRes();
    await (authMiddleware as (req: Request, res: Response) => Promise<void>)(
      makeReq("127.0.0.1:6868", `${AUTH_BASE_PATH}/status`),
      res,
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.jsonBody, {
      authenticated: false,
      enabled: false,
      passkeysEnabled: false,
    });
  });

  it("does not expose auth handlers on non-tunnel hosts", async () => {
    const { authMiddleware } = mount({
      gate: fakeGate({
        handler: async () => {
          throw new Error("gate method should not be called");
        },
      }),
    });

    for (const path of ["request", "verify", "logout"]) {
      const res = makeRes();
      await Promise.resolve(
        authMiddleware(makeReq("127.0.0.1:6868", `${AUTH_BASE_PATH}/${path}`), res, () => {}),
      );
      assert.equal(res.statusCode, 404);
    }
  });

  it("publishes browser clientConfig matching whether the gate is mounted", async () => {
    assert.equal(AuthGatePlugin.manifest.name, AUTH_GATE_PLUGIN_NAME);
    for (const insecure of [false, true]) {
      const plugin = new AuthGatePlugin({ insecure, publicDomain: PUBLIC_DOMAIN });
      await plugin.setup();
      assert.deepEqual(plugin.clientConfig(), { enabled: !insecure });
      assert.equal(
        resolveAuthGateBasePath(plugin.clientConfig()),
        insecure ? undefined : AUTH_BASE_PATH,
      );
    }
  });

  it("denies tunnel requests when the auth runtime fails to start", async () => {
    const mounted = new Map<string, RequestHandler>();
    let setupComplete: (() => Promise<void>) | undefined;
    const plugin = new AuthGatePlugin({
      publicDomain: PUBLIC_DOMAIN,
      storage: "sqlite",
      // A path below a file cannot be created, so the auth storage never opens.
      sqlitePath: join(import.meta.path, "auth.sqlite"),
      sendCode: async () => undefined,
    });
    Object.assign(plugin, {
      context: {
        getPlugins: () => new Map(),
        addMiddleware: (path: string, handler: RequestHandler) => mounted.set(path, handler),
        onLifecycle: (_event: string, fn: () => Promise<void>) => (setupComplete = fn),
      },
    });
    await plugin.setup();
    // AppKit logs this rejection and starts the server anyway.
    await assert.rejects(setupComplete!());

    const res = makeRes();
    let passed = false;
    await mounted.get("/")!(makeReq(PUBLIC_DOMAIN, "/api/private"), res, () => (passed = true));
    assert.equal(passed, false);
    assert.equal(res.statusCode, 401);
    // WebSocket upgrades skip the middleware and ask the exported gate instead.
    const headers = new Headers({ host: PUBLIC_DOMAIN });
    assert.equal(plugin.exports().isProtectedHost(headers), true);
    assert.equal(await plugin.exports().session(headers), undefined);
  });
});

describe("login return paths", () => {
  it("accepts same-origin paths and rejects external redirects", () => {
    assert.equal(normalizeReturnTo("/reports/weekly?team=data"), "/reports/weekly?team=data");
    assert.equal(normalizeReturnTo("https://example.com/reports"), "/");
    assert.equal(normalizeReturnTo("//example.com/reports"), "/");
    assert.equal(normalizeReturnTo("/\\example.com"), "/");
  });

  it("escapes direct login-page values for an inline script", () => {
    const html = loginPageHtml({
      brandName: "Example",
      passkeyNamePrefix: 'Example"><script>alert(2)</script>',
      returnTo: "/</script><script>alert(1)</script>",
    });
    assert.doesNotMatch(html, /data-return-to="\/<\/script>/);
    assert.match(html, /data-return-to="\/&lt;\/script&gt;/);
    assert.doesNotMatch(html, /data-passkey-name-prefix="Example"><script>/);
    assert.match(html, /data-passkey-name-prefix="Example&quot;&gt;&lt;script&gt;/);
  });

  it("places passkey sign-in below Send code and enrollment on the code screen", () => {
    const html = loginPageHtml({ brandName: "Example", returnTo: "/" });
    assert.match(
      html,
      /id="email-submit"[^>]*>Send code<\/button>\s*<button id="passkey-submit" class="passkey" type="button" hidden>Passkey<\/button>/,
    );
    assert.match(html, /autocomplete="email webauthn"/);
    assert.match(html, /autocomplete="one-time-code"/);
    assert.match(
      html,
      /id="code-form"[^>]*>[\s\S]*?<div class="code-row">\s*<input id="code"[^>]*>\s*<label id="create-passkey-option" class="passkey-option"[^>]*hidden>/,
    );
    assert.match(
      html,
      /id="create-passkey"[^>]*type="checkbox"[^>]*role="switch"[^>]*aria-label="Create a passkey after sign-in"[^>]*checked/,
    );
    assert.match(html, /class="passkey-icon" aria-hidden="true"><svg/);
    assert.doesNotMatch(html, />Create passkey<\/span>/);
    assert.doesNotMatch(html, /class="field"|class="passkey"[^>]*aria-label/);
  });
});

describe("gate context mounting", () => {
  it("mounts directly on the deferred server app instead of the late route buffer", () => {
    const registrations: string[] = [];
    let buffered = false;
    const register = (method: string) => (path: string, _handler: RequestHandler) => {
      registrations.push(`${method} ${path}`);
    };

    mountGateOnContext(
      {
        getPlugins: () =>
          new Map([
            [
              "server",
              {
                serverApplication: {
                  get: register("get"),
                  post: register("post"),
                  use: register("use"),
                },
              },
            ],
          ]),
        addMiddleware: () => {
          buffered = true;
        },
      },
      { gate: fakeGate(), publicDomain: PUBLIC_DOMAIN },
    );

    assert.equal(buffered, false);
    assert.deepEqual(registrations, [`use ${AUTH_BASE_PATH}`, "use /"]);
  });
});
