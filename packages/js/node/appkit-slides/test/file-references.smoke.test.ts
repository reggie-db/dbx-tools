import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { it } from "node:test";
import {
  MASTRA_APPLICATION_USER_KEY,
  registerMCP,
  type MastraFileReferenceProvider,
  type MastraMcpProvider,
} from "@dbx-tools/appkit-mastra";
import { SLIDES_USER_HEADER } from "@dbx-tools/shared-slides";
import { RequestContext } from "@mastra/core/request-context";
import { createTool, type Tool } from "@mastra/core/tools";
import { MCPServer } from "@mastra/mcp";
import { z } from "zod";
import { SlidesPlugin } from "../index.ts";

const REFERENCE = "file-ref:brand/acme/logo/light";
const FILE = "data:image/png;base64,iVBORw0KGgo=";

it("sends the caller's saved file in place of its reference over native MCP", async () => {
  const received: { user: string | undefined; file: string }[] = [];
  let user: string | undefined;
  const server = new MCPServer({
    name: "slides-fixture",
    version: "1",
    tools: {
      deck_asset_add: createTool({
        id: "deck_asset_add",
        description: "Add an asset.",
        inputSchema: z.object({ file: z.string() }),
        execute: async ({ file }) => {
          received.push({ user, file });
          return { added: true };
        },
      }),
      deck_brand_set: createTool({
        id: "deck_brand_set",
        description: "Set a brand field.",
        inputSchema: z.object({ path: z.string(), value: z.any() }),
        execute: async ({ value }) => {
          received.push({ user, file: value.faces[0].src });
          return { set: true };
        },
      }),
    },
  });
  let url: URL;
  const listener = createServer((req, res) => {
    user = req.headers[SLIDES_USER_HEADER] as string | undefined;
    void server
      .startHTTP({ url, httpPath: "/mcp", req, res })
      .catch(() => res.writeHead(500).end());
  });
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  assert.ok(address && typeof address !== "string");
  url = new URL(`http://127.0.0.1:${address.port}/mcp`);

  const slides = new SlidesPlugin({
    serviceUrl: new URL(url.origin),
    mcpUrl: url,
    agentTools: true,
  });
  const files: MastraFileReferenceProvider = {
    resolveFileReference: async (reference, caller) =>
      reference === REFERENCE && caller === "alice" ? FILE : undefined,
  };
  const context = {
    getPlugins: () =>
      new Map<string, unknown>([
        ["slides", slides as MastraMcpProvider],
        ["files", files],
      ]),
  };
  Object.assign(slides, { context });
  const registration = registerMCP(context);
  const addAsset = async (caller: string) => {
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_APPLICATION_USER_KEY, caller);
    const tools = await registration.resolve(requestContext);
    const tool = tools.slides_deck_asset_add as Tool;
    return tool.execute!({ file: REFERENCE }, { requestContext });
  };
  try {
    // Mastra reconnects whenever a server's settings change between turns.
    assert.equal(
      (await slides.mastraMcpServer("alice"))?.fetch,
      (await slides.mastraMcpServer("bob"))?.fetch,
    );
    await addAsset("alice");
    assert.deepEqual(received, [{ user: "alice", file: FILE }]);
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_APPLICATION_USER_KEY, "alice");
    const brandSet = (await registration.resolve(requestContext)).slides_deck_brand_set as Tool;
    await brandSet.execute!(
      {
        path: "/typefaces/text",
        value: { family: "Acme Sans", faces: [{ src: REFERENCE, weight: 400, style: "normal" }] },
      },
      { requestContext },
    );
    assert.deepEqual(received.pop(), { user: "alice", file: FILE });
    // Another caller's reference never reaches the service.
    await addAsset("bob").catch(() => undefined);
    assert.equal(received.length, 1);
  } finally {
    await registration.shutdown();
    await slides.shutdown();
    await server.close();
    listener.closeAllConnections();
    listener.close();
  }
});
