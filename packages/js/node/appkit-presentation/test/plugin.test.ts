import { describe, expect, it, mock } from "bun:test";
import { once } from "node:events";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IAppRouter } from "@databricks/appkit";
import { STREAMING_TOOL_META_KEY } from "@dbx-tools/appkit";
import {
  PRESENTATION_PLUGIN_NAME,
  PresentationClientConfigSchema,
  type PresentationNativeDeck,
} from "@dbx-tools/shared-presentation";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { standardSchemaToJSONSchema } from "@mastra/core/schema";
import { createTool, type Tool } from "@mastra/core/tools";
import { MCPServer } from "@mastra/mcp";
import { z } from "zod";
import { presentation, PresentationPlugin } from "../src/plugin.ts";

const UPDATE_INPUT_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  definitions: {
    mutation: {
      oneOf: [
        {
          type: "object",
          properties: {
            op: { const: "slide.set" },
            slideId: { type: "string" },
            path: { type: "string" },
            value: {},
          },
          required: ["op", "slideId", "path", "value"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: {
            op: { const: "block.set" },
            slideId: { type: "string" },
            blockId: { type: "string" },
            path: { type: "string" },
            value: {},
          },
          required: ["op", "slideId", "blockId", "path", "value"],
          additionalProperties: false,
        },
      ],
    },
  },
  properties: {
    slideId: { type: "string" },
    baseRevision: { type: "integer", minimum: 0 },
    mutations: {
      type: "array",
      minItems: 1,
      items: { $ref: "#/definitions/mutation" },
    },
  },
  required: ["slideId", "baseRevision", "mutations"],
  additionalProperties: false,
} as const;

const INSERT_INPUT_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  definitions: {
    slide: {
      type: "object",
      properties: {
        schemaVersion: { const: 1 },
        id: { type: "string" },
        kind: { enum: ["statement", "content", "canvas"] },
        heading: { type: "string" },
        blocks: { type: "array", items: { type: "object" } },
      },
      required: ["schemaVersion", "id", "kind"],
      additionalProperties: true,
    },
  },
  properties: {
    sectionId: { type: "string" },
    after: { type: "string" },
    baseRevision: { type: "integer", minimum: 0 },
    slide: { $ref: "#/definitions/slide" },
  },
  required: ["sectionId", "baseRevision", "slide"],
  additionalProperties: false,
} as const;

const TOOL_NAMES = [
  "deck_insert_slide",
  "deck_update_slide",
  ...Array.from({ length: 49 }, (_, index) => `deck_fixture_${String(index).padStart(2, "0")}`),
] as const;

function deck(id: string, title: string): PresentationNativeDeck {
  return {
    id,
    revision: 202,
    title,
    slides: 48,
    updatedAt: "2026-12-08T00:00:00.000Z",
    urls: {
      edit: `/decks/${id}/?mode=edit`,
      view: `/decks/${id}/?mode=view`,
      present: `/decks/${id}/?mode=present`,
      mcp: `/decks/${id}/mcp`,
      html: `/decks/${id}/export/html`,
      pdf: `/decks/${id}/export/pdf`,
    },
  };
}

async function listen(server: Server): Promise<URL> {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address.");
  return new URL(`http://127.0.0.1:${address.port}/api/presentation/native/`);
}

async function close(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function nativeFixture() {
  const calls: Array<{ method: string; path: string; identity?: string }> = [];
  const toolDefinitions = TOOL_NAMES.map((name) => ({
    name,
    description: `Native ${name}`,
    inputSchema:
      name === "deck_update_slide"
        ? UPDATE_INPUT_SCHEMA
        : name === "deck_insert_slide"
          ? INSERT_INPUT_SCHEMA
          : {
              $schema: "http://json-schema.org/draft-07/schema#",
              type: "object",
              properties: {},
              additionalProperties: false,
            },
    outputSchema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object",
      properties: { revision: { type: "integer" } },
      required: ["revision"],
      additionalProperties: true,
    },
    annotations: { readOnlyHint: name.startsWith("deck_fixture_") },
  }));
  const tools: Record<string, Tool> = {};
  for (const name of TOOL_NAMES) {
    tools[name] = createTool({
      id: name,
      description: `Native ${name}`,
      inputSchema:
        name === "deck_update_slide"
          ? z.object({
              slideId: z.string(),
              baseRevision: z.number().int().nonnegative(),
              mutations: z.array(z.record(z.string(), z.unknown())).min(1),
            })
          : name === "deck_insert_slide"
            ? z.object({
                sectionId: z.string(),
                after: z.string().optional(),
                baseRevision: z.number().int().nonnegative(),
                slide: z.record(z.string(), z.unknown()),
              })
            : z.object({}),
      outputSchema: z.object({ revision: z.number().int(), deckId: z.string() }),
      mcp: { annotations: { readOnlyHint: name.startsWith("deck_fixture_") } },
      execute: async () => ({ revision: 203, deckId: "selected" }),
    });
  }
  const mcp = new MCPServer({ id: "native-fixture", name: "Native fixture", version: "1", tools });
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const identity = request.headers["x-forwarded-user"];
    calls.push({
      method: request.method ?? "",
      path: url.pathname,
      ...(typeof identity === "string" ? { identity } : {}),
    });
    const base = "/api/presentation/native/";
    const relative = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : "";
    if (relative === "health") {
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          name: "dbx-slides-editor",
          protocolVersion: 1,
          identityMode: "proxy",
        }),
      );
      return;
    }
    if (relative === "api/mcp/tools") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ protocolVersion: 1, tools: toolDefinitions }));
      return;
    }
    if (relative === "api/decks") {
      if (typeof identity !== "string") {
        response.statusCode = 401;
        response.end();
        return;
      }
      const decks =
        identity === "alice"
          ? [deck("default", "Default"), deck("selected", "Selected")]
          : identity === "bob"
            ? [deck("default", "Default"), deck("bob-only", "Bob only")]
            : [deck("default", "Default")];
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ protocolVersion: 1, decks }));
      return;
    }
    const exportMatch = /^decks\/([^/]+)\/export\/(html|pdf)$/.exec(relative);
    if (exportMatch) {
      if (typeof identity !== "string") {
        response.statusCode = 401;
        response.end();
        return;
      }
      response.setHeader(
        "content-type",
        exportMatch[2] === "html" ? "text/html" : "application/pdf",
      );
      response.setHeader("x-dbx-slides-revision", "202");
      response.end(`${identity}:${exportMatch[1]}:${exportMatch[2]}`);
      return;
    }
    const mcpMatch = /^decks\/([^/]+)\/mcp$/.exec(relative);
    if (mcpMatch) {
      if (typeof identity !== "string") {
        response.statusCode = 401;
        response.end();
        return;
      }
      void mcp.startHTTP({ url, httpPath: url.pathname, req: request, res: response });
      return;
    }
    response.statusCode = 404;
    response.end();
  });
  const url = await listen(server);
  return { calls, server, toolDefinitions, url };
}

describe("presentation plugin", () => {
  it("registers only saved-presentation endpoints without a native passthrough or body-parser bypass", async () => {
    const plugin = new PresentationPlugin({});
    const router = {
      get: mock<IAppRouter["get"]>(),
      use: mock<IAppRouter["use"]>(),
    } as unknown as IAppRouter;
    try {
      plugin.injectRoutes(router);
      expect(router.use).not.toHaveBeenCalled();
      expect(router.get).toHaveBeenCalledTimes(2);
      expect(plugin.getEndpoints()).toEqual({
        "saved-presentations": "/api/presentation/saved",
        "saved-presentation-file": "/api/presentation/saved/:id/:format",
      });
      expect(plugin.getSkipBodyParsingPaths().size).toBe(0);
      expect(plugin.getSkipBodyParsingPrefixes().size).toBe(0);
    } finally {
      await plugin.shutdown();
    }
  });

  it("uses the native AppKit factory and fails closed without a configured collection", async () => {
    const configured = presentation({});
    expect(configured.name).toBe(PRESENTATION_PLUGIN_NAME);
    const plugin = new configured.plugin(configured.config);
    await expect(plugin.setup()).rejects.toThrow("configured native collection");
  });

  it("hydrates the exact native tool catalog and keeps deck selection isolated by user and thread", async () => {
    const directory = await mkdtemp(join(tmpdir(), "presentation-plugin-"));
    const deckDirectory = join(directory, "default");
    await mkdir(deckDirectory, { recursive: true });
    const fixture = await nativeFixture();
    const plugin = new PresentationPlugin({
      source: { deckDirectory, cwd: directory, editorExecutable: join(directory, "must-not-run") },
      nativeServerUrl: fixture.url.href,
      storageRoot: join(directory, "users"),
      pagePath: "/workspace/slides",
    });
    try {
      await plugin.setup();
      expect(PresentationClientConfigSchema.parse(plugin.clientConfig())).toEqual({
        basePath: "/api/presentation",
        defaultPresentationId: "default",
      });
      const tools = plugin.getAgentTools();
      expect(tools).toHaveLength(52);
      expect(
        tools.filter(({ name }) => name !== "presentation_open").map(({ name }) => name),
      ).toEqual(TOOL_NAMES);
      expect(
        tools.every(({ mcp, name }) =>
          name === "presentation_open" ? true : mcp?._meta?.[STREAMING_TOOL_META_KEY] === true,
        ),
      ).toBe(true);

      const update = plugin.exports().tools().deck_update_slide;
      const insert = plugin.exports().tools().deck_insert_slide;
      expect(standardSchemaToJSONSchema(update!.inputSchema!, { io: "input" })).toEqual(
        UPDATE_INPUT_SCHEMA,
      );
      expect(standardSchemaToJSONSchema(insert!.inputSchema!, { io: "input" })).toEqual(
        INSERT_INPUT_SCHEMA,
      );
      expect(JSON.stringify(UPDATE_INPUT_SCHEMA)).toContain("#/definitions/mutation");
      const batchedUpdate = {
        slideId: "title",
        baseRevision: 202,
        mutations: [
          { op: "slide.set", slideId: "title", path: "/heading", value: "Updated" },
          { op: "slide.set", slideId: "title", path: "/lead", value: "Together" },
        ],
      };
      expect(await update!.inputSchema!["~standard"].validate(batchedUpdate)).toEqual({
        value: batchedUpdate,
      });
      expect(
        await insert!.inputSchema!["~standard"].validate({
          sectionId: "deck",
          baseRevision: 202,
          slide: { schemaVersion: 1, id: "summary", kind: "statement", heading: "Complete" },
        }),
      ).toHaveProperty("value");

      const alice = { resourceId: "alice", threadId: "shared-thread" };
      const bob = { resourceId: "bob", threadId: "shared-thread" };
      await expect(
        plugin.executeAgentTool("presentation_open", { id: "selected" }, undefined, alice),
      ).resolves.toMatchObject({
        structuredContent: {
          presentation: { id: "selected", revision: 202 },
          href: "/workspace/slides?id=selected&mode=edit",
        },
      });
      await expect(
        plugin.executeAgentTool("presentation_open", { id: "selected" }, undefined, bob),
      ).rejects.toThrow("not found");
      await expect(
        plugin.executeAgentTool("presentation_open", { id: "bob-only" }, undefined, bob),
      ).resolves.toMatchObject({ structuredContent: { presentation: { id: "bob-only" } } });
      await expect(
        plugin.executeAgentTool("deck_update_slide", batchedUpdate, undefined, alice),
      ).resolves.toMatchObject({ revision: 203 });
      await expect(
        plugin.executeAgentTool("deck_update_slide", batchedUpdate, undefined, bob),
      ).resolves.toMatchObject({ revision: 203 });
      await expect(
        plugin.executeAgentTool("deck_update_slide", batchedUpdate, undefined, {
          resourceId: "alice",
          threadId: "another-thread",
        }),
      ).resolves.toMatchObject({ revision: 203 });
      expect(
        fixture.calls.some(
          ({ path, identity }) => path.endsWith("/decks/selected/mcp") && identity === "alice",
        ),
      ).toBe(true);
      expect(
        fixture.calls.some(
          ({ path, identity }) => path.endsWith("/decks/bob-only/mcp") && identity === "bob",
        ),
      ).toBe(true);
      expect(
        fixture.calls.some(
          ({ path, identity }) => path.endsWith("/decks/default/mcp") && identity === "alice",
        ),
      ).toBe(true);

      const requestContext = new RequestContext([[MASTRA_RESOURCE_ID_KEY, "alice"]]);
      await expect(
        plugin
          .exports()
          .tools()
          .presentation_open?.execute?.({ id: "selected", mode: "present" }, { requestContext }),
      ).resolves.toMatchObject({ structuredContent: { presentation: { id: "selected" } } });
    } finally {
      await plugin.shutdown();
      await close(fixture.server);
      await rm(directory, { recursive: true, force: true });
    }
    expect(plugin.getAgentTools()).toEqual([]);
  });
});
