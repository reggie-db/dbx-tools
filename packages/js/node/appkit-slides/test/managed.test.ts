import {
  SLIDES_HOST_PATH,
  SLIDES_USER_HEADER,
  slidesServiceHealthUrl,
} from "@dbx-tools/shared-slides";
import { describe, expect, it, vi } from "vitest";
import { SlidesPlugin } from "../index.ts";

const provision = vi.hoisted(() => vi.fn());
const prepareSchema = vi.hoisted(() =>
  vi.fn<(typeof import("@dbx-tools/appkit"))["prepareLakebaseSchema"]>(async () => {}),
);
vi.mock("../src/_install.ts", () => ({ provisionSlidesRelease: provision }));
vi.mock("@dbx-tools/appkit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dbx-tools/appkit")>()),
  prepareLakebaseSchema: prepareSchema,
}));

// Exercise the published factory and native setup/route/shutdown wiring with a
// credential-consuming child, rather than replacing the lifecycle with mocks.
describe("managed slides service", () => {
  it("groups only explicit targets when native metadata identifies ordinary deck edits", () => {
    const plugin = new SlidesPlugin();
    const definition: Parameters<SlidesPlugin["mastraMcpApprovalScope"]>[1] = {
      name: "native-edit",
      inputSchema: { type: "object" },
      server: { name: "slides" },
      _meta: { "turboslide.dev/approval-scope": "deck-edit" },
    };
    const call = { toolName: definition.name, args: { targetDeck: "deck-one" } };
    expect(plugin.mastraMcpApprovalScope(call, definition)).toBe("deck-one");
    expect(plugin.mastraMcpApprovalScope({ ...call, args: {} }, definition)).toBeUndefined();
    expect(plugin.mastraMcpApprovalScope(call, { ...definition, _meta: {} })).toBeUndefined();
    expect(
      plugin.mastraMcpApprovalScope(call, {
        ...definition,
        _meta: { "turboslide.dev/approval-scope": "account" },
      }),
    ).toBeUndefined();
  });

  it("runs a local checkout's Bun script lazily without provisioning or packaging a release", async () => {
    const { createTestApp } = await import("@databricks/appkit/testing");
    const { slides } = await import("../index.ts");
    const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const cwd = await mkdtemp(join(tmpdir(), "slides local checkout "));
    const fixture = fileURLToPath(new URL("./fixtures/managed-slides.ts", import.meta.url));
    await writeFile(
      join(cwd, "package.json"),
      JSON.stringify({ scripts: { server: `bun ${JSON.stringify(fixture)}` } }),
    );
    const published = vi.spyOn(SlidesPlugin.prototype, "clientConfig");
    provision.mockClear();
    const app = await createTestApp({ plugins: [slides({ sidecar: { cwd } })] });
    try {
      const plugin = published.mock.contexts[0];
      if (!(plugin instanceof SlidesPlugin)) throw new Error("Missing native slides instance.");
      expect(provision).not.toHaveBeenCalled();
      const [first, second, mcp] = await Promise.all([
        app.get(`${SLIDES_HOST_PATH}/editor`),
        app.get(`${SLIDES_HOST_PATH}/editor`),
        plugin.mastraMcpServer("authenticated-user"),
      ]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      const pid = Number(first.headers.get("x-fixture-pid"));
      expect(pid).toBeGreaterThan(0);
      expect(second.headers.get("x-fixture-pid")).toBe(String(pid));
      expect(mcp?.url?.hostname).toBe("127.0.0.1");
      expect((await app.get(`${SLIDES_HOST_PATH}/editor`)).headers.get("x-fixture-pid")).toBe(
        String(pid),
      );
      expect(provision).not.toHaveBeenCalled();
    } finally {
      await app.close();
      published.mockRestore();
      await rm(cwd, { recursive: true, force: true });
    }
  });

  it("lazily provisions one released service for zero-configuration concurrent requests", async () => {
    const { createTestApp } = await import("@databricks/appkit/testing");
    const { slides } = await import("../index.ts");
    const { fileURLToPath } = await import("node:url");
    provision.mockResolvedValue({
      cwd: process.cwd(),
      task: fileURLToPath(new URL("./fixtures/managed-slides.ts", import.meta.url)),
      deck: "/released/default-deck",
    });
    const published = vi.spyOn(SlidesPlugin.prototype, "clientConfig");
    const app = await createTestApp({ plugins: [slides()] });
    try {
      expect(provision).not.toHaveBeenCalled();
      const responses = await Promise.all([
        app.post("/api/slides/decks", { body: {} }),
        app.post("/api/slides/decks", { body: {} }),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual([{ id: "file-deck", title: "File storage" }]);
      }
      expect(provision).toHaveBeenCalledTimes(1);
      const plugin = published.mock.contexts[0];
      expect(plugin).toBeInstanceOf(SlidesPlugin);
      if (!(plugin instanceof SlidesPlugin)) throw new Error("Missing native slides instance.");
      const mcp = await plugin!.mastraMcpServer("authenticated-user");
      expect(mcp?.url?.hostname).toBe("127.0.0.1");
      expect(Number(mcp?.url?.port)).toBeGreaterThan(0);
      expect(mcp?.url?.pathname).toBe(`${SLIDES_HOST_PATH}/mcp`);
      expect(mcp?.protocolVersion).toBeUndefined();
      expect(new Headers(mcp?.requestInit?.headers).get(SLIDES_USER_HEADER)).toBe(
        "authenticated-user",
      );
      expect(provision).toHaveBeenCalledTimes(1);
      const frame = await app.get(`${SLIDES_HOST_PATH}/editor?user=untrusted`, {
        headers: {
          "x-forwarded-user": "authenticated-user",
          [SLIDES_USER_HEADER]: "untrusted",
          authorization: "Bearer platform-credential",
          cookie: "host-session=private",
          "x-forwarded-access-token": "platform-obo",
          "x-forwarded-host": "app.example",
        },
      });
      expect(frame.status).toBe(200);
      expect(await frame.json()).toEqual({
        path: `${SLIDES_HOST_PATH}/editor`,
        user: "authenticated-user",
        oauthPresent: false,
        cookiePresent: false,
        forwardedPresent: false,
        hostPresent: false,
      });
      const refused = await app.post(`${SLIDES_HOST_PATH}/api/actions/deck.list`, {
        headers: { origin: "https://attacker.invalid" },
        body: {},
      });
      expect(refused.status).toBe(403);
    } finally {
      await app.close();
      provision.mockReset();
      published.mockRestore();
    }
  });
  it("rejects managed mode without a server to register its routes", async () => {
    const { createTestApp } = await import("@databricks/appkit/testing");
    const { slides } = await import("../index.ts");
    await expect(
      createTestApp({
        server: false,
        plugins: [slides({ sidecar: { cwd: process.cwd() } })],
      }),
    ).rejects.toThrow("Managed slides require a native server plugin.");
  });
  it("uses file storage without a native Lakebase plugin", async () => {
    const { createTestApp } = await import("@databricks/appkit/testing");
    const { slides } = await import("../index.ts");
    const { fileURLToPath } = await import("node:url");
    const app = await createTestApp({
      plugins: [
        slides({
          sidecar: {
            cwd: process.cwd(),
            task: fileURLToPath(new URL("./fixtures/managed-slides.ts", import.meta.url)),
          },
        }),
      ],
    });
    try {
      const response = await app.post("/api/slides/decks", { body: {} });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual([{ id: "file-deck", title: "File storage" }]);
      expect((await app.post("/api/lakebase/connection", { body: {} })).status).toBe(404);
    } finally {
      await app.close();
    }
  });
  it("starts lazily after the broker listens and stops with the native app", async () => {
    const { createTestApp } = await import("@databricks/appkit/testing");
    const { getCallerContext, lakebase, runInCallerContext } = await import("@databricks/appkit");
    const { slides } = await import("../index.ts");
    const { fileURLToPath } = await import("node:url");
    let providerCalls = 0;
    let brokerRequested!: () => void;
    const brokerStarted = new Promise<void>((resolve) => {
      brokerRequested = resolve;
    });
    let releasePassword!: () => void;
    const passwordReady = new Promise<void>((resolve) => {
      releasePassword = resolve;
    });
    const published = vi.spyOn(SlidesPlugin.prototype, "clientConfig");
    const preparing = Promise.withResolvers<void>();
    const prepared = Promise.withResolvers<void>();
    prepareSchema.mockImplementationOnce(async () => {
      preparing.resolve();
      await prepared.promise;
    });
    const app = await createTestApp({
      env: {
        DATABRICKS_HOST: "https://workspace.invalid",
        DATABRICKS_WORKSPACE_ID: "test-workspace",
        PGHOST: "lakebase.invalid",
        PGDATABASE: "app-database",
        LAKEBASE_ENDPOINT: "projects/test/branches/main/endpoints/test",
        PGPORT: "5432",
        PGSSLMODE: "require",
      },
      plugins: [
        lakebase({
          pool: {
            host: "lakebase.invalid",
            database: "app-database",
            user: "app-identity",
            port: 5432,
            password: async () => {
              providerCalls++;
              brokerRequested();
              await passwordReady;
              return "app-only-password";
            },
          },
        }),
        slides({
          sidecar: {
            cwd: process.cwd(),
            task: fileURLToPath(new URL("./fixtures/managed-slides.ts", import.meta.url)),
            postgresSchema: "presentation_storage",
          },
        }),
      ],
    });
    let serviceUrl: string | undefined;
    let childPid: number | undefined;
    try {
      expect(providerCalls).toBe(0);
      const plugin = published.mock.contexts[0];
      if (!(plugin instanceof SlidesPlugin)) throw new Error("Missing native slides instance.");
      let mcpReady = false;
      const connection = runInCallerContext(
        {
          client: app.client,
          principal: { type: "user", userId: "authenticated-user" },
          workspaceId: Promise.resolve("test-workspace"),
        },
        async () => {
          const config = await plugin.mastraMcpServer("authenticated-user");
          expect(getCallerContext()?.principal.userId).toBe("authenticated-user");
          mcpReady = true;
          return config;
        },
      );
      await preparing.promise;
      expect(providerCalls).toBe(0);
      expect(mcpReady).toBe(false);
      expect((await app.post("/api/lakebase/connection", { body: {} })).status).toBe(401);
      expect(prepareSchema.mock.calls.at(-1)?.[1]).toEqual({ schema: "presentation_storage" });
      prepared.resolve();
      await Promise.race([brokerStarted, connection]);
      // Discovery itself starts the service. It cannot return an endpoint
      // while the child's credential acquisition and HTTP startup are blocked.
      expect(mcpReady).toBe(false);
      expect(providerCalls).toBe(1);
      releasePassword();
      const mcp = await connection;
      expect(mcp?.url).toBeInstanceOf(URL);
      expect((await fetch(slidesServiceHealthUrl(new URL(".", mcp!.url)))).status).toBe(204);
      const responses = await Promise.all([
        app.post("/api/slides/decks", { body: {} }),
        app.post("/api/slides/decks", { body: {} }),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual([
          { id: "app-deck", title: "lakebase.invalid/app-database/app-identity" },
        ]);
      }
      expect(providerCalls).toBe(1);
      serviceUrl = published.mock.results.find((result) => result.type === "return")?.value
        .serviceUrl;
      expect(serviceUrl).toBe(`${SLIDES_HOST_PATH}/`);
      const serialized = JSON.stringify(published.mock.results.map((result) => result.value));
      expect(serialized).not.toContain("app-only-password");
      expect(serialized).not.toContain("bearerToken");
      expect((await app.get("/api/slides/mcp")).status).toBe(200);
      const frame = await app.get(`${SLIDES_HOST_PATH}/editor`);
      childPid = Number(frame.headers.get("x-fixture-pid"));
      expect(childPid).toBeGreaterThan(0);
      expect(() => process.kill(childPid!, 0)).not.toThrow();
    } finally {
      prepared.resolve();
      releasePassword();
      await app.close();
      published.mockRestore();
    }
    expect(() => process.kill(childPid!, 0)).toThrow();
  });
  it("does not mint a broker or start the child on failed schema preparation, and retries", async () => {
    const { createTestApp } = await import("@databricks/appkit/testing");
    const { lakebase } = await import("@databricks/appkit");
    const { slides } = await import("../index.ts");
    const { fileURLToPath } = await import("node:url");
    const password = vi.fn(async () => "retry-password");
    prepareSchema.mockRejectedValueOnce(new Error("permission denied"));
    const app = await createTestApp({
      env: {
        DATABRICKS_HOST: "https://workspace.invalid",
        PGHOST: "lakebase.invalid",
        PGDATABASE: "app-database",
        LAKEBASE_ENDPOINT: "projects/test/branches/main/endpoints/test",
        PGPORT: "5432",
        PGSSLMODE: "require",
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
        slides({
          sidecar: {
            cwd: process.cwd(),
            task: fileURLToPath(new URL("./fixtures/managed-slides.ts", import.meta.url)),
          },
        }),
      ],
    });
    try {
      expect((await app.post("/api/slides/decks", { body: {} })).status).toBe(503);
      expect(password).not.toHaveBeenCalled();
      expect((await app.post("/api/lakebase/connection", { body: {} })).status).toBe(401);
      const retry = await app.post("/api/slides/decks", { body: {} });
      expect(retry.status).toBe(200);
      expect(password).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });
});
