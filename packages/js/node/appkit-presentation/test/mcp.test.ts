import { describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { MastraPlugin } from "@dbx-tools/appkit-mastra";
import type { PresentationStore } from "@dbx-tools/presentation";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { PRESENTATION_GUEST_HTML } from "@dbx-tools/ui-presentation";
import { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { MCPClient } from "@mastra/mcp";
import {
  PRESENTATION_APP_RESOURCE_URI,
  PRESENTATION_MCP_SERVER_KEY,
  createPresentationMCPServer,
  registerPresentationMCPServer,
} from "../src/mcp.ts";

const store = {
  inspect: async () => ({
    presentation: { id: "sample", revision: 0 },
    document: {
      deck: {
        schemaVersion: 1,
        id: "sample",
        title: "Sample",
        theme: "simple",
        sections: [],
        assets: {},
        revision: 0,
        createdAt: "2026-12-07T00:00:00.000Z",
        updatedAt: "2026-12-07T00:00:00.000Z",
      },
      slides: {},
    },
  }),
  apply: async (_scope: string, input: { presentation: { id: string; revision: number } }) => ({
    status: "accepted",
    presentation: { id: input.presentation.id, revision: input.presentation.revision + 1 },
  }),
} as unknown as PresentationStore;

const services = {
  previewBrand() {
    throw new Error("not used");
  },
  applyBrand() {
    throw new Error("not used");
  },
  resolveArtifact() {
    return undefined;
  },
  startGeneration(input: { operationId: string }) {
    return { operation: { id: input.operationId }, state: "pending" as const, attempt: 0 };
  },
  generationStatus() {
    return undefined;
  },
  cancelGeneration() {
    throw new Error("not used");
  },
  startExport(input: { operationId: string }) {
    return { operation: { id: input.operationId }, state: "pending" as const, attempt: 0 };
  },
  exportStatus() {
    return undefined;
  },
  cancelExport() {
    throw new Error("not used");
  },
};

describe("presentation MCP App server", () => {
  it("links the requested native saved file without opening the placeholder document", async () => {
    const server = createPresentationMCPServer({
      version: "0.0.0-test",
      html: PRESENTATION_GUEST_HTML,
      store,
      services,
      resolveOpenLink: async (input, scope) => {
        expect(scope).toBe("alice");
        return {
          presentation: { id: input.id, revision: 42 },
          mode: input.mode,
          title: "Another saved file",
          href: `/presentations?id=${input.id}`,
        };
      },
    });
    const requestContext = new RequestContext([[MASTRA_RESOURCE_ID_KEY, "alice"]]);
    const opened = await server.executeTool(
      "presentation_open",
      { id: "other-file" },
      {
        requestContext: requestContext as never,
      },
    );
    expect(opened.status === "completed" ? opened.output : undefined).toMatchObject({
      structuredContent: { presentation: { id: "other-file", revision: 42 } },
      content: [{ text: expect.stringContaining("/presentations?id=other-file") }],
    });
  });

  it("registers through Mastra and publishes the linked tool and app resource", async () => {
    const plugin = new MastraPlugin({});
    const server = registerPresentationMCPServer(plugin.exports(), {
      version: "0.0.0-test",
      html: PRESENTATION_GUEST_HTML,
      store,
      services,
    });
    expect(server.id).toBe(PRESENTATION_MCP_SERVER_KEY);
    expect(plugin.exports().listMCPServers()).toEqual([PRESENTATION_MCP_SERVER_KEY]);
    expect((await server.getToolListInfo()).tools[0]?._meta).toMatchObject({
      ui: { resourceUri: PRESENTATION_APP_RESOURCE_URI },
    });
    expect((await server.listResources()).resources.map(({ uri }) => uri)).toContain(
      PRESENTATION_APP_RESOURCE_URI,
    );
    expect((await server.readResource(PRESENTATION_APP_RESOURCE_URI)).contents[0]?.text).toContain(
      "Presentation",
    );
    const mastra = new Mastra({
      mcpServers: { [PRESENTATION_MCP_SERVER_KEY]: server },
      logger: false,
    });
    expect(mastra.listMCPServers()?.[PRESENTATION_MCP_SERVER_KEY]).toBe(server);
    await mastra.shutdown();
  });

  it("keeps caller files and unrelated admin behavior outside the server", () => {
    const server = createPresentationMCPServer({
      version: "0.0.0-test",
      html: PRESENTATION_GUEST_HTML,
      store,
      services,
    });
    expect(server.getToolInfo("presentation_open")).toBeDefined();
    expect(server.getToolInfo("presentation_apply")).toBeUndefined();
    expect(new MemoryFileSystem().backend).toBe("memory");
  });

  it("prepares an authorized deck and returns the host-owned open link", async () => {
    const prepared: Array<{ scope: string; id: string }> = [];
    const server = createPresentationMCPServer({
      version: "0.0.0-test",
      html: PRESENTATION_GUEST_HTML,
      store,
      services,
      prepareOpen: async (scope, id) => {
        prepared.push({ scope, id });
      },
      openHref: ({ id, mode }) => `/presentations?id=${id}&mode=${mode}`,
    });
    const requestContext = new RequestContext([[MASTRA_RESOURCE_ID_KEY, "alice"]]);
    const opened = await server.executeTool(
      "presentation_open",
      { id: "sample", mode: "edit" },
      { requestContext: requestContext as never },
    );
    expect(prepared).toEqual([{ scope: "alice", id: "sample" }]);
    expect(opened.status === "completed" ? opened.output : undefined).toMatchObject({
      content: [
        {
          text: expect.stringContaining("[Open presentation](/presentations?id=sample&mode=edit)"),
        },
      ],
    });
  });

  it("exposes only explicitly selected presentation writes with structured results", async () => {
    const server = createPresentationMCPServer({
      version: "0.0.0-test",
      html: PRESENTATION_GUEST_HTML,
      store,
      services,
      writeTools: ["apply", "generate", "export"],
    });
    expect((await server.getToolListInfo()).tools.map(({ id }) => id).sort()).toEqual([
      "presentation_apply",
      "presentation_export",
      "presentation_generate",
      "presentation_open",
    ]);
    const requestContext = new RequestContext([[MASTRA_RESOURCE_ID_KEY, "alice"]]);
    const applied = await server.executeTool(
      "presentation_apply",
      {
        presentation: { id: "sample", revision: 0 },
        requestId: "d7dc361a-927c-4992-9afe-492303b84bcc",
        mutations: [{ op: "deck.set", path: "/title", value: "Updated" }],
      },
      { requestContext: requestContext as never },
    );
    expect(applied.status).toBe("completed");
    const output =
      applied.status === "completed" ? (applied.output as { structuredContent?: unknown }) : {};
    expect(output.structuredContent).toEqual({
      status: "accepted",
      presentation: { id: "sample", revision: 1 },
    });
    const opened = await server.executeTool(
      "presentation_open",
      { id: "sample", mode: "edit" },
      { requestContext: requestContext as never },
    );
    expect(opened.status === "completed" ? opened.output : undefined).toMatchObject({
      structuredContent: {
        mode: "edit",
        revision: { presentation: { id: "sample", revision: 0 } },
      },
    });
    const generated = await server.executeTool(
      "presentation_generate",
      {
        operationId: "e2f32429-b1b4-4c18-b5ce-0ca34d546467",
        requestId: "d7dc361a-927c-4992-9afe-492303b84bcc",
        brief: "Create a presentation.",
        brand: { name: "Fixture" },
      },
      { requestContext: requestContext as never },
    );
    expect(generated.status === "completed" ? generated.output : undefined).toMatchObject({
      structuredContent: { state: "pending" },
    });
    const exported = await server.executeTool(
      "presentation_export",
      {
        operationId: "710f3ad5-116b-42d2-a2f1-29b75fc1f14f",
        requestId: "83694e9e-a306-49d7-824f-dc8831ca1096",
        presentation: { id: "sample", revision: 0 },
        format: "native",
      },
      { requestContext: requestContext as never },
    );
    expect(exported.status === "completed" ? exported.output : undefined).toMatchObject({
      structuredContent: { state: "pending" },
    });
    expect(server.getToolInfo("admin_delete")).toBeUndefined();
  });

  it("serves the bundled guest to an external capable MCP client", async () => {
    const server = createPresentationMCPServer({
      version: "0.0.0-test",
      html: PRESENTATION_GUEST_HTML,
      store,
      services,
    });
    const http = createServer((req, res) => {
      void server.startHTTP({
        url: new URL(req.url ?? "/", "http://127.0.0.1"),
        httpPath: "/mcp",
        req,
        res,
      });
    });
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const address = http.address();
    if (!address || typeof address === "string") throw new Error("MCP test server has no address.");
    const client = new MCPClient({
      id: "presentation-external-test",
      servers: {
        presentation: { url: new URL(`http://127.0.0.1:${address.port}/mcp`) },
      },
    });
    try {
      const resources = await client.resources.list();
      expect(resources.presentation?.map(({ uri }) => uri)).toContain(
        PRESENTATION_APP_RESOURCE_URI,
      );
      const resource = await client.resources.read("presentation", PRESENTATION_APP_RESOURCE_URI);
      const content = resource.contents[0];
      expect(content && "text" in content ? content.text : "").toContain("<!doctype html>");
    } finally {
      await client.disconnect();
      await new Promise<void>((resolve, reject) =>
        http.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
