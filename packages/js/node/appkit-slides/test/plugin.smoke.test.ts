import { afterEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { IAppRouter } from "@databricks/appkit";
import { SLIDES_DECK_ACTIONS, SlidesClientConfigSchema } from "@dbx-tools/shared-slides";
import { SlidesPlugin } from "../src/plugin.ts";

type Handler = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

const servers: Array<ReturnType<typeof createServer>> = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
});

async function listen(server: ReturnType<typeof createServer>): Promise<URL> {
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing server address.");
  return new URL(`http://127.0.0.1:${address.port}/`);
}

function registeredRoutes(plugin: SlidesPlugin) {
  const routes = new Map<string, Handler>();
  const router = Object.fromEntries(
    ["get", "post", "delete"].map((method) => [
      method,
      (path: string, handler: Handler) => routes.set(`${method.toUpperCase()} ${path}`, handler),
    ]),
  ) as unknown as IAppRouter;
  plugin.injectRoutes(router);
  return routes;
}

describe("slides plugin", () => {
  it("accepts zero-configuration managed mode without starting a process", () => {
    expect(() => new SlidesPlugin()).not.toThrow();
  });

  it("publishes only iframe configuration", () => {
    const plugin = new SlidesPlugin({
      serviceUrl: new URL("http://127.0.0.1:4321/?user=reggie.pierce"),
      defaultDeckId: "company-brief",
    });
    expect(SlidesClientConfigSchema.parse(plugin.clientConfig())).toEqual({
      serviceUrl: "http://127.0.0.1:4321/?user=reggie.pierce",
      basePath: "/api/slides",
      defaultDeckId: "company-brief",
      fileActions: "native",
      covers: false,
    });
  });

  it("publishes who owns file actions", () => {
    const serviceUrl = new URL("http://127.0.0.1:4321/");
    expect(new SlidesPlugin().clientConfig().fileActions).toBe("host");
    expect(
      new SlidesPlugin({ runtime: { options: { disableFileActions: false } } }).clientConfig()
        .fileActions,
    ).toBe("native");
    expect(new SlidesPlugin({ serviceUrl }).clientConfig().fileActions).toBe("native");
    expect(new SlidesPlugin({ serviceUrl, fileActions: "host" }).clientConfig().fileActions).toBe(
      "host",
    );
    expect(new SlidesPlugin({ fileActions: "native" }).clientConfig().fileActions).toBe("native");
  });

  it("forwards the native deck-list action and raw MCP request bodies", async () => {
    const received: Array<{
      method?: string;
      url?: string;
      origin?: string;
      session?: string;
      accept?: string;
      body: string;
    }> = [];
    const upstreamUrl = await listen(
      createServer(async (request, response) => {
        let body = "";
        for await (const chunk of request) body += chunk;
        received.push({
          method: request.method,
          url: request.url,
          origin: request.headers.origin,
          session:
            typeof request.headers["mcp-session-id"] === "string"
              ? request.headers["mcp-session-id"]
              : undefined,
          accept: request.headers.accept,
          body,
        });
        response.statusCode = 200;
        response.setHeader("content-type", "application/json");
        response.setHeader("mcp-session-id", "session-from-host");
        response.end(body || "[]");
      }),
    );
    upstreamUrl.searchParams.set("user", "reggie.pierce");
    const plugin = new SlidesPlugin({
      serviceUrl: upstreamUrl,
      mcpUrl: new URL(`mcp${upstreamUrl.search}&deck=company-brief`, upstreamUrl),
      defaultDeckId: "company-brief",
    });
    const routes = registeredRoutes(plugin);
    expect([...routes.keys()]).toEqual([
      ...SLIDES_DECK_ACTIONS.map((action) => `POST /actions/${action}`),
      "GET /mcp",
      "POST /mcp",
      "DELETE /mcp",
    ]);

    const app = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const route = routes.get(`${request.method} ${url.pathname}`);
      if (!route) {
        response.statusCode = 404;
        response.end();
        return;
      }
      route(request, response, (error) => {
        response.statusCode = 500;
        response.end(String(error));
      });
    });
    const appUrl = await listen(app);

    const decks = await fetch(new URL("/actions/deck.list", appUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(await decks.text()).toBe("{}");
    const renamed = await fetch(new URL("/actions/deck.rename?deck=other-deck&force=1", appUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "New", baseRevision: 3 }),
    });
    expect(await renamed.json()).toEqual({ name: "New", baseRevision: 3 });
    expect(routes.has("POST /actions/deck.set")).toBe(false);

    const requestBody = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "prompts/list",
    });
    const mcp = await fetch(new URL("/mcp?deck=selected-deck", appUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-session-id": "session-to-host",
      },
      body: requestBody,
    });
    expect(await mcp.text()).toBe(requestBody);
    expect(mcp.headers.get("mcp-session-id")).toBe("session-from-host");

    const events = await fetch(new URL("/mcp?deck=selected-deck", appUrl), {
      headers: {
        accept: "text/event-stream",
        "mcp-session-id": "session-to-host",
      },
    });
    expect(await events.text()).toBe("[]");

    const close = await fetch(new URL("/mcp?deck=selected-deck", appUrl), {
      method: "DELETE",
      headers: { "mcp-session-id": "session-to-host" },
    });
    expect(await close.text()).toBe("[]");

    expect(received).toEqual([
      {
        method: "POST",
        url: "/api/actions/deck.list?user=reggie.pierce",
        origin: upstreamUrl.origin,
        session: undefined,
        accept: "*/*",
        body: "{}",
      },
      {
        method: "POST",
        url: "/api/actions/deck.rename?user=reggie.pierce&deck=other-deck",
        origin: upstreamUrl.origin,
        session: undefined,
        accept: "*/*",
        body: JSON.stringify({ name: "New", baseRevision: 3 }),
      },
      {
        method: "POST",
        url: "/mcp?user=reggie.pierce&deck=selected-deck",
        origin: undefined,
        session: "session-to-host",
        accept: "*/*",
        body: requestBody,
      },
      {
        method: "GET",
        url: "/mcp?user=reggie.pierce&deck=selected-deck",
        origin: undefined,
        session: "session-to-host",
        accept: "text/event-stream",
        body: "",
      },
      {
        method: "DELETE",
        url: "/mcp?user=reggie.pierce&deck=selected-deck",
        origin: undefined,
        session: "session-to-host",
        accept: "*/*",
        body: "",
      },
    ]);
    await plugin.shutdown();
  });

  it("can disable MCP without changing the iframe and deck-list boundary", () => {
    const plugin = new SlidesPlugin({
      serviceUrl: new URL("http://127.0.0.1:4321/"),
      mcpUrl: false,
    });
    expect([...registeredRoutes(plugin).keys()]).toEqual(
      SLIDES_DECK_ACTIONS.map((action) => `POST /actions/${action}`),
    );
  });
});
