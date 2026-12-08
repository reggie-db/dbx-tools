import { afterEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { IAppRouter } from "@databricks/appkit";
import { PresentationClientConfigSchema } from "@dbx-tools/shared-presentation";
import { PresentationPlugin } from "../src/plugin.ts";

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

function registeredRoutes(plugin: PresentationPlugin) {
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

describe("presentation plugin", () => {
  it("requires an external service URL", () => {
    expect(() => new PresentationPlugin()).toThrow("presentation requires serviceUrl");
  });

  it("publishes only iframe configuration", () => {
    const plugin = new PresentationPlugin({
      serviceUrl: new URL("http://127.0.0.1:4321/?user=reggie.pierce"),
      defaultPresentationId: "company-brief",
    });
    expect(PresentationClientConfigSchema.parse(plugin.clientConfig())).toEqual({
      serviceUrl: "http://127.0.0.1:4321/?user=reggie.pierce",
      basePath: "/api/presentation",
      defaultPresentationId: "company-brief",
    });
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
    const plugin = new PresentationPlugin({
      serviceUrl: upstreamUrl,
      defaultPresentationId: "company-brief",
    });
    const routes = registeredRoutes(plugin);
    expect([...routes.keys()]).toEqual(["POST /decks", "GET /mcp", "POST /mcp", "DELETE /mcp"]);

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

    const decks = await fetch(new URL("/decks", appUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(await decks.text()).toBe("{}");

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
        url: "/api/actions/deck.list?user=reggie.pierce&deck=company-brief",
        origin: upstreamUrl.origin,
        session: undefined,
        accept: "*/*",
        body: "{}",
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
    const plugin = new PresentationPlugin({
      serviceUrl: new URL("http://127.0.0.1:4321/"),
      mcpUrl: false,
    });
    expect([...registeredRoutes(plugin).keys()]).toEqual(["POST /decks"]);
  });
});
