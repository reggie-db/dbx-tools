/** AppKit boundary tests; the native package owns process and installation tests. */
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lakebase, runInCallerContext, getCallerContext } from "@databricks/appkit";
import { createTestApp } from "@databricks/appkit/testing";
import { SLIDES_HOST_PATH, SLIDES_USER_HEADER } from "@dbx-tools/shared-slides";
import type { SlidesServer, StartOptions } from "@dbx-tools/slides";
import { SlidesOptionsSchema } from "@dbx-tools/slides/options";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlidesPlugin, slides } from "../index.ts";

const start = vi.hoisted(() => vi.fn<typeof import("@dbx-tools/slides").start>());
const prepareSchema = vi.hoisted(() =>
  vi.fn<(typeof import("@dbx-tools/appkit"))["prepareLakebaseSchema"]>(async () => {}),
);
vi.mock("@dbx-tools/slides", () => ({ start }));
vi.mock("@dbx-tools/appkit", async (original) => ({
  ...(await original<typeof import("@dbx-tools/appkit")>()),
  prepareLakebaseSchema: prepareSchema,
}));
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  start.mockReset();
  prepareSchema.mockReset();
});

async function runtime(options?: StartOptions, answer?: (path: string, user: unknown) => unknown) {
  if (options?.options?.postgresConnectionEndpoint) {
    const response = await fetch(options.options.postgresConnectionEndpoint, {
      method: "POST",
      headers: { authorization: `Bearer ${options.options.postgresConnectionBearerToken}` },
    });
    if (!response.ok) throw new Error("Broker unavailable.");
    await response.json();
  }
  const listener = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    const custom = answer?.(req.url ?? "", req.headers[SLIDES_USER_HEADER]);
    if (custom !== undefined) {
      res.statusCode = custom === null ? 404 : 200;
      res.end(JSON.stringify(custom));
      return;
    }
    res.end(
      JSON.stringify(
        req.url?.includes("deck.list")
          ? [{ id: "deck", title: "Presentation" }]
          : {
              path: req.url,
              user: req.headers[SLIDES_USER_HEADER],
              oauth: req.headers.authorization,
              cookie: req.headers.cookie,
              forwarded: req.headers["x-forwarded-access-token"],
            },
      ),
    );
  });
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture listener.");
  const closed = Promise.withResolvers<void>();
  const close = vi.fn(async () => {
    listener.closeAllConnections();
    await new Promise<void>((done) => listener.close(() => done()));
    closed.resolve();
  });
  cleanups.push(close);
  const handle = {
    url: new URL(`http://127.0.0.1:${address.port}${SLIDES_HOST_PATH}`),
    mcpUrl: new URL(`http://127.0.0.1:${address.port}${SLIDES_HOST_PATH}/native-mcp`),
    editorUrl: new URL(`http://127.0.0.1:${address.port}${SLIDES_HOST_PATH}/editor`),
    mcpPath: `${SLIDES_HOST_PATH}/native-mcp`,
    pid: process.pid,
    options: SlidesOptionsSchema.parse(options?.options ?? {}),
    get installation(): SlidesServer["installation"] {
      throw new Error("Boundary tests must not inspect native installation metadata.");
    },
    async skills(): ReturnType<SlidesServer["skills"]> {
      throw new Error("Boundary tests must use the native MCP provider.");
    },
    async readSkill(): ReturnType<SlidesServer["readSkill"]> {
      throw new Error("Boundary tests must use the native MCP provider.");
    },
    closed: closed.promise,
    close,
    [Symbol.asyncDispose]: close,
  } satisfies SlidesServer;
  return { handle, close, exited: closed.resolve };
}

async function appWith(
  config: Parameters<typeof slides>[0] = {},
  options: NonNullable<Parameters<typeof createTestApp>[0]> = {},
) {
  const published = vi.spyOn(SlidesPlugin.prototype, "clientConfig");
  const app = await createTestApp({
    ...options,
    plugins: [...(options.plugins ?? []), slides(config)],
  });
  cleanups.push(() => app.close());
  const plugin = published.mock.contexts[0];
  if (!(plugin instanceof SlidesPlugin)) throw new Error("Missing native slides plugin.");
  return { app, plugin };
}

async function appWithLakebase(config: Parameters<typeof slides>[0] = {}) {
  const password = vi.fn(async () => "app-only-password");
  const application = await appWith(config, {
    env: {
      DATABRICKS_HOST: "https://workspace.invalid",
      DATABRICKS_WORKSPACE_ID: "test-workspace",
      PGHOST: "lakebase.invalid",
      PGDATABASE: "app-database",
      PGPORT: "5432",
      PGSSLMODE: "require",
      LAKEBASE_ENDPOINT: "projects/test/branches/main/endpoints/test",
    },
    plugins: [
      lakebase({
        pool: {
          host: "lakebase.invalid",
          database: "app-database",
          user: "app-identity",
          port: 5432,
          password,
        },
      }),
    ],
  });
  return { ...application, password };
}

describe("native managed slides", () => {
  it("starts once on first use, routes to the returned port and strips host credentials", async () => {
    const ready = Promise.withResolvers<SlidesServer>();
    start.mockReturnValue(ready.promise);
    const { app, plugin } = await appWith();
    expect(start).not.toHaveBeenCalled();
    const first = app.post("/api/slides/actions/deck.list", { body: {} });
    const second = app.post("/api/slides/actions/deck.list", { body: {} });
    const mcp = plugin.mastraMcpServer("alice");
    const native = await runtime();
    ready.resolve(native.handle);
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0]?.[0]).toMatchObject({
      options: {
        port: 0,
        basePath: SLIDES_HOST_PATH,
        disableFileActions: true,
        fileStorageDir: join(process.cwd(), ".dbx-tools", "slides"),
      },
      signal: expect.any(AbortSignal),
    });
    expect(plugin.clientConfig().fileActions).toBe("host");
    expect((await mcp)?.url?.href).toBe(native.handle.mcpUrl.href);
    const proxiedMcp = await app.post("/api/slides/mcp?deck=one", { body: {} });
    expect(await proxiedMcp.json()).toMatchObject({
      path: `${native.handle.mcpUrl.pathname}?deck=one`,
    });
    const frame = await app.get(`${SLIDES_HOST_PATH}/editor?deck=one`, {
      headers: {
        "x-forwarded-user": "alice",
        [SLIDES_USER_HEADER]: "forged",
        authorization: "Bearer private",
        cookie: "session=private",
        "x-forwarded-access-token": "private",
      },
    });
    expect(await frame.json()).toEqual({
      path: `${SLIDES_HOST_PATH}/editor?deck=one`,
      user: "alice",
    });
    expect(
      (
        await app.post(`${SLIDES_HOST_PATH}/api/actions/deck.list`, {
          headers: { origin: "https://attacker.invalid" },
          body: {},
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.post(`${SLIDES_HOST_PATH}/api/actions/deck.list`, {
          headers: { origin: new URL(app.baseUrl).origin },
          body: {},
        })
      ).status,
    ).toBe(200);
    const forwardedOrigin = new URL("https://slides.invalid");
    const forwardedHeaders = {
      host: "internal.invalid",
      origin: forwardedOrigin.origin,
      "x-forwarded-host": forwardedOrigin.host,
      "x-forwarded-access-token": "private",
      "x-forwarded-user": "alice",
    };
    expect(
      (
        await app.post(`${SLIDES_HOST_PATH}/api/actions/deck.list`, {
          headers: forwardedHeaders,
          body: {},
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await app.post(`${SLIDES_HOST_PATH}/api/actions/deck.list`, {
          headers: {
            ...forwardedHeaders,
            "x-forwarded-access-token": "",
          },
          body: {},
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.post(`${SLIDES_HOST_PATH}/api/actions/deck.list`, {
          headers: {
            ...forwardedHeaders,
            origin: new URL("https://attacker.invalid").origin,
          },
          body: {},
        })
      ).status,
    ).toBe(403);
    expect(JSON.stringify(plugin.clientConfig())).not.toContain(native.handle.url.origin);
    await plugin.shutdown();
    await plugin.shutdown();
    expect(native.close).toHaveBeenCalledTimes(1);
  });

  it("serves covers to callers the native service accepts and revalidates each read", async () => {
    const directory = await mkdtemp(join(tmpdir(), "slides-cover-"));
    cleanups.push(() => rm(directory, { recursive: true, force: true }));
    const file = join(directory, "cover.jpg");
    await writeFile(file, "jpeg");
    const seen: string[] = [];
    const native = await runtime(undefined, (path, user) => {
      seen.push(`${String(user)} ${path.slice(SLIDES_HOST_PATH.length)}`);
      if (user !== "alice") return null;
      return path.includes("render.slide")
        ? { records: [], images: [file] }
        : { deck: { sections: [{ slideIds: ["title"] }] }, slides: { title: {} } };
    });
    start.mockResolvedValue(native.handle);
    const { app, plugin } = await appWith();
    expect(plugin.clientConfig().covers).toBe(true);
    const url = "/api/slides/covers?deck=one";
    const alice = { "x-forwarded-user": "alice", [SLIDES_USER_HEADER]: "forged" };
    const first = await app.get(url, { headers: alice });
    expect(first.status).toBe(200);
    expect(await first.text()).toBe("jpeg");
    expect(first.headers.get("content-type")).toBe("image/jpeg");
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    const again = await app.get(url, {
      headers: { ...alice, "if-none-match": first.headers.get("etag")! },
    });
    expect(again.status).toBe(304);
    const other = await app.get(url, {
      headers: { "x-forwarded-user": "bob", "if-none-match": first.headers.get("etag")! },
    });
    expect(other.status).toBe(404);
    expect((await app.get("/api/slides/covers", { headers: alice })).status).toBe(404);
    expect(
      (await app.get(url, { headers: { ...alice, origin: "https://attacker.invalid" } })).status,
    ).toBe(403);
    expect(seen).toEqual([
      "alice /api/document?deck=one",
      "alice /api/actions/render.slide?deck=one",
      "alice /api/document?deck=one",
      "alice /api/document?deck=one",
      "bob /api/document?deck=one",
    ]);
  });

  it("sanitizes failed startup and retries after native exit", async () => {
    const first = await runtime();
    const next = await runtime();
    start.mockRejectedValueOnce(new Error("private install path and credential"));
    start.mockResolvedValueOnce(first.handle).mockResolvedValueOnce(next.handle);
    const { app, plugin } = await appWith();
    const failed = await app.post("/api/slides/actions/deck.list", { body: {} });
    expect(failed.status).toBe(503);
    expect(await failed.text()).toBe("Slides service unavailable.");
    expect((await app.post("/api/slides/actions/deck.list", { body: {} })).status).toBe(200);
    first.exited();
    await first.handle.closed;
    expect((await plugin.mastraMcpServer("alice"))?.url?.port).toBe(next.handle.url.port);
    expect(start).toHaveBeenCalledTimes(3);
  });

  it("cancels native startup and closes a handle returned during shutdown", async () => {
    const pending = Promise.withResolvers<SlidesServer>();
    const entered = Promise.withResolvers<void>();
    start.mockImplementation(async () => {
      entered.resolve();
      return pending.promise;
    });
    const { plugin } = await appWith();
    const loading = plugin.mastraMcpServer(null);
    const rejected = expect(loading).rejects.toThrow("unavailable");
    await entered.promise;
    const stopping = plugin.shutdown();
    expect(start.mock.calls[0]?.[0]?.signal?.aborted).toBe(true);
    const native = await runtime();
    pending.resolve(native.handle);
    await rejected;
    await stopping;
    expect(native.close).toHaveBeenCalledTimes(1);
  });

  it("ignores untyped overrides of host-controlled transport and credentials", async () => {
    const native = await runtime();
    start.mockResolvedValue(native.handle);
    const { plugin } = await appWith({
      runtime: {
        options: {
          port: 1234,
          basePath: "/untrusted",
          postgresConnectionUri: "postgresql://private",
          postgresConnectionBearerToken: "private",
          postgresConnectionBearerTokenFile: "/private/token",
        } as never,
      },
    });
    await plugin.mastraMcpServer(null);
    expect(start.mock.calls[0]?.[0]?.options).toMatchObject({
      port: 0,
      basePath: SLIDES_HOST_PATH,
      postgresConnectionUri: undefined,
      postgresConnectionEndpoint: undefined,
      postgresConnectionBearerToken: undefined,
      postgresConnectionBearerTokenFile: undefined,
    });
  });

  it("prepares the stable schema before broker authorization and native startup", async () => {
    const prepared = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    prepareSchema.mockImplementationOnce(async () => {
      entered.resolve();
      await prepared.promise;
    });
    start.mockImplementation(async (options) => (await runtime(options)).handle);
    const { app, plugin, password } = await appWithLakebase({
      runtime: { options: { postgresSchema: "presentation_storage" } },
    });
    cleanups.push(async () => prepared.resolve());
    expect(start).not.toHaveBeenCalled();
    const connection = runInCallerContext(
      {
        client: app.client,
        principal: { type: "user", userId: "alice" },
        workspaceId: Promise.resolve("test-workspace"),
      },
      async () => {
        const result = await plugin.mastraMcpServer("alice");
        expect(getCallerContext()?.principal.userId).toBe("alice");
        return result;
      },
    );
    await Promise.race([entered.promise, connection]);
    expect(start).not.toHaveBeenCalled();
    expect(password).not.toHaveBeenCalled();
    expect((await app.post("/api/lakebase/connection", { body: {} })).status).toBe(401);
    expect(prepareSchema.mock.calls[0]?.[1]).toEqual({ schema: "presentation_storage" });
    prepared.resolve();
    expect((await connection)?.url).toBeInstanceOf(URL);
    expect(password).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(plugin.clientConfig())).not.toMatch(/password|bearerToken/);
  });

  it("fails closed on schema preparation errors and retries without a credential fallback", async () => {
    prepareSchema.mockRejectedValueOnce(new Error("private database detail"));
    prepareSchema.mockResolvedValue(undefined);
    start.mockImplementation(async (options) => (await runtime(options)).handle);
    const { app, password } = await appWithLakebase();
    const failed = await app.post("/api/slides/actions/deck.list", { body: {} });
    expect(failed.status).toBe(503);
    expect(await failed.text()).toBe("Slides service unavailable.");
    expect(prepareSchema).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(password).not.toHaveBeenCalled();
    expect((await app.post("/api/lakebase/connection", { body: {} })).status).toBe(401);
    expect((await app.post("/api/slides/actions/deck.list", { body: {} })).status).toBe(200);
    expect(prepareSchema).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(1);
    expect(password).toHaveBeenCalledTimes(1);
  });

  it("requires an AppKit server without starting the runtime", async () => {
    await expect(createTestApp({ server: false, plugins: [slides()] })).rejects.toThrow(
      "native server plugin",
    );
    expect(start).not.toHaveBeenCalled();
  });
});
