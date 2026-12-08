import { describe, expect, it, spyOn } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STREAMING_TOOL_META_KEY } from "@dbx-tools/appkit";
import { ensurePresentationEngine } from "@dbx-tools/presentation";
import {
  PRESENTATION_PLUGIN_NAME,
  PresentationClientConfigSchema,
} from "@dbx-tools/shared-presentation";
import { standardSchemaToJSONSchema } from "@mastra/core/schema";
import { createTool } from "@mastra/core/tools";
import { MCPClient, MCPServer } from "@mastra/mcp";
import { z } from "zod";
import { presentation, PresentationPlugin } from "../src/plugin.ts";

const liveIt = process.env.RUN_LIVE_PRESENTATION_ENGINE_TEST === "1" ? it : it.skip;

async function savedDeck(directory: string, id: string, title: string) {
  const path = join(directory, id);
  await mkdir(join(path, "slides"), { recursive: true });
  await writeFile(
    join(path, "deck.json"),
    JSON.stringify({
      schemaVersion: 1,
      id,
      title,
      theme: "simple",
      sections: [],
      assets: {},
      revision: 42,
      createdAt: "2026-12-07T00:00:00.000Z",
      updatedAt: "2026-12-07T00:00:00.000Z",
    }),
  );
  return path;
}

async function catalogExecutable(directory: string): Promise<string> {
  const executable = join(directory, "dbx-slides-catalog-fixture");
  await writeFile(
    executable,
    `#!/usr/bin/env bun
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const args = Bun.argv.slice(2);
if (args[0] !== "deck" || args[1] !== "list") process.exit(2);
const decksIndex = args.indexOf("--decks");
if (decksIndex < 0 || args[decksIndex + 1] === undefined) process.exit(2);
const decks = resolve(args[decksIndex + 1]);
const rows = [];
for (const entry of await readdir(decks, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const deck = JSON.parse(await readFile(join(decks, entry.name, "deck.json"), "utf8"));
  rows.push({
    id: deck.id,
    title: deck.title,
    slides: deck.sections.reduce((count, section) => count + section.slideIds.length, 0),
    sections: deck.sections.length,
    revision: deck.revision,
    updatedAt: deck.updatedAt,
    createdAt: deck.createdAt,
  });
}
rows.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
console.log(JSON.stringify(rows));
`,
  );
  await chmod(executable, 0o755);
  return executable;
}

async function createNativeDeck(
  directory: string,
  id = "sample",
  title = "Schema fixture",
): Promise<string> {
  const executable = (await ensurePresentationEngine()).path;
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      executable,
      ["deck", "create", title, "--from", "blank", "--id", id, "--decks", join(directory, "decks")],
      { stdio: "ignore" },
    );
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`Deck creation exited ${code}.`)),
    );
  });
  return join(directory, "decks", id);
}

describe("presentation plugin", () => {
  liveIt(
    "hydrates complete-slide and batched mutation schemas through the published native MCP boundary",
    async () => {
      const directory = await mkdtemp(join(tmpdir(), "presentation-schema-"));
      const deckDirectory = await createNativeDeck(directory);
      const executable = (await ensurePresentationEngine()).path;
      const client = new MCPClient({
        id: `presentation-schema-${crypto.randomUUID()}`,
        registerProcessHooks: false,
        servers: {
          native: {
            command: executable,
            args: ["mcp", "--deck", deckDirectory],
            cwd: directory,
            stderr: "pipe",
          },
        },
      });
      try {
        const definitions = (await client.listToolDefinitions()).native;
        const insertDefinition = definitions.deck_insert_slide;
        const updateDefinition = definitions.deck_update_slide;
        expect(insertDefinition.inputSchema.$schema).toBe(
          "http://json-schema.org/draft-07/schema#",
        );
        expect(updateDefinition.inputSchema.$schema).toBe(
          "http://json-schema.org/draft-07/schema#",
        );
        expect(updateDefinition.outputSchema?.$schema).toBe(
          "http://json-schema.org/draft-07/schema#",
        );
        expect(JSON.stringify(insertDefinition.inputSchema).length).toBeLessThan(180_000);
        expect(JSON.stringify(updateDefinition.inputSchema).length).toBeLessThan(180_000);

        const insert = await client.toolFromDefinition({
          serverName: "native",
          definition: insertDefinition,
        });
        const update = await client.toolFromDefinition({
          serverName: "native",
          definition: updateDefinition,
        });
        const completeSlide = {
          sectionId: "deck",
          after: "title",
          baseRevision: 0,
          slide: { schemaVersion: 1, id: "summary", kind: "statement", big: "Complete slide" },
        };
        expect(await insert.inputSchema["~standard"].validate(completeSlide)).toEqual({
          value: completeSlide,
        });
        const batchedUpdate = {
          slideId: "title",
          baseRevision: 0,
          mutations: [
            { op: "slide.set", slideId: "title", path: "/heading", value: "Updated heading" },
            { op: "slide.set", slideId: "title", path: "/lead", value: "Updated lead" },
          ],
        };
        expect(await update.inputSchema["~standard"].validate(batchedUpdate)).toEqual({
          value: batchedUpdate,
        });
        expect(
          await update.inputSchema["~standard"].validate({ ...batchedUpdate, unexpected: true }),
        ).toHaveProperty("issues");
        expect(standardSchemaToJSONSchema(update.inputSchema, { io: "input" })).toEqual(
          updateDefinition.inputSchema,
        );
        await expect(update.execute?.(batchedUpdate, {})).resolves.toMatchObject({ revision: 1 });
        const slide = JSON.parse(
          await readFile(join(deckDirectory, "slides", "title.json"), "utf8"),
        );
        expect(slide).toMatchObject({ heading: "Updated heading", lead: "Updated lead" });
      } finally {
        await client.disconnect();
      }
      await createNativeDeck(directory, "selected", "Selected fixture");
      const plugin = new PresentationPlugin({ source: { deckDirectory, cwd: directory } });
      try {
        await plugin.setup();
        expect(plugin.getAgentTools().map(({ name }) => name)).toContain("deck_update_slide");
        const context = { resourceId: "alice", threadId: "schema-boundary" };
        await expect(
          plugin.executeAgentTool("presentation_open", { id: "selected" }, undefined, context),
        ).resolves.toMatchObject({ structuredContent: { presentation: { id: "selected" } } });
        await expect(
          plugin.executeAgentTool("deck_get_info", {}, undefined, context),
        ).resolves.toMatchObject({ id: "selected" });
      } finally {
        await plugin.shutdown();
        await rm(directory, { recursive: true, force: true });
      }
    },
  );

  it("uses the native AppKit factory and fails closed without a configured collection", async () => {
    const configured = presentation({});
    expect(configured.name).toBe(PRESENTATION_PLUGIN_NAME);
    const plugin = new configured.plugin(configured.config);
    await expect(plugin.setup()).rejects.toThrow("configured native collection");
  });

  it("discovers the full native MCP and opens the requested saved deck without overwriting it", async () => {
    const directory = await mkdtemp(join(tmpdir(), "presentation-plugin-"));
    const deckDirectory = await savedDeck(directory, "default", "Default deck");
    const selected = await savedDeck(directory, "selected", "Another saved deck");
    const executable = await catalogExecutable(directory);
    const original = await readFile(join(deckDirectory, "deck.json"), "utf8");
    const server = new MCPServer({
      id: "native-catalog",
      name: "Native catalog",
      version: "1",
      tools: {
        deck_get_info: createTool({
          id: "deck_get_info",
          description: "Inspect the native saved deck.",
          inputSchema: z.object({}),
          mcp: { annotations: { readOnlyHint: true } },
          execute: async () => ({ id: "default", revision: 42 }),
        }),
      },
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
    if (!address || typeof address === "string") throw new Error("Missing test HTTP address.");
    const plugin = new PresentationPlugin({
      source: {
        executable,
        deckDirectory,
        cwd: directory,
      },
      mcp: {
        url: new URL(`http://127.0.0.1:${address.port}/mcp?deck=default`),
        protocolVersion: "2026-07-28",
      },
      pagePath: "/workspace/slides",
      seedDirectory: selected,
    });
    try {
      await plugin.setup();
      const tools = plugin.getAgentTools();
      expect(tools.some((tool) => tool.name === "presentation_open")).toBe(true);
      expect(tools.filter((tool) => tool.name.startsWith("deck_")).map(({ name }) => name)).toEqual(
        ["deck_get_info"],
      );
      expect(tools.every((tool) => tool.annotations?.requiresUserContext)).toBe(true);
      expect(tools.every((tool) => tool.annotations?.destructive !== true)).toBe(true);
      expect(
        Object.values(plugin.exports().tools()).every(
          (tool) => !("requireApproval" in tool) || tool.requireApproval !== true,
        ),
      ).toBe(true);
      expect(PresentationClientConfigSchema.parse(plugin.clientConfig())).toEqual({
        basePath: "/api/presentation",
        defaultPresentationId: "default",
      });
      await expect(
        plugin.executeAgentTool("presentation_open", { id: "selected" }),
      ).rejects.toThrow("authorized caller");
      const result = await plugin.executeAgentTool(
        "presentation_open",
        { id: "selected" },
        undefined,
        {
          resourceId: "alice",
        },
      );
      expect(result).toMatchObject({
        structuredContent: {
          title: "Another saved deck",
          presentation: { id: "selected", revision: 42 },
          href: "/workspace/slides?id=selected&mode=edit",
        },
      });
      await expect(
        plugin.executeAgentTool("presentation_open", { id: "absent" }, undefined, {
          resourceId: "alice",
        }),
      ).rejects.toThrow("not found");
      expect(await readFile(join(deckDirectory, "deck.json"), "utf8")).toBe(original);
    } finally {
      await plugin.shutdown();
      await new Promise<void>((resolve, reject) =>
        http.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { recursive: true, force: true });
    }
    expect(plugin.getAgentTools()).toEqual([]);
  });

  it("uses native Streamable HTTP and isolates live progress between concurrent calls without approval", async () => {
    const directory = await mkdtemp(join(tmpdir(), "presentation-streaming-"));
    let releaseLeft: () => void = () => undefined;
    let releaseRight: () => void = () => undefined;
    const leftGate = new Promise<void>((resolve) => {
      releaseLeft = resolve;
    });
    const rightGate = new Promise<void>((resolve) => {
      releaseRight = resolve;
    });
    let leftProgress: () => void = () => undefined;
    let rightProgress: () => void = () => undefined;
    const leftReceived = new Promise<void>((resolve) => {
      leftProgress = resolve;
    });
    const rightReceived = new Promise<void>((resolve) => {
      rightProgress = resolve;
    });
    const server = new MCPServer({
      id: "native-streaming",
      name: "Native streaming",
      version: "1",
      tools: {
        deck_stream: createTool({
          id: "deck_stream",
          description: "Stream one native presentation operation.",
          inputSchema: z.object({ label: z.enum(["left", "right"]) }),
          mcp: { annotations: { readOnlyHint: false, destructiveHint: true } },
          execute: async ({ label }, context) => {
            await context?.mcp?.progress?.({ progress: 1, total: 2, message: label });
            await (label === "left" ? leftGate : rightGate);
            return { label };
          },
        }),
      },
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
    if (!address || typeof address === "string") throw new Error("Missing test HTTP address.");
    const plugin = new PresentationPlugin({
      source: { deckDirectory: join(directory, "default"), cwd: directory },
      mcp: {
        url: new URL(`http://127.0.0.1:${address.port}/mcp?deck=default`),
        protocolVersion: "2026-07-28",
      },
    });
    const leftEvents: unknown[] = [];
    const rightEvents: unknown[] = [];
    try {
      await plugin.setup();
      const definition = plugin.getAgentTools().find(({ name }) => name === "deck_stream");
      expect(definition).toMatchObject({
        mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } },
      });
      expect(definition?.annotations?.destructive).not.toBe(true);
      const native = plugin.exports().tools().deck_stream;
      expect(native && "requireApproval" in native ? native.requireApproval : undefined).not.toBe(
        true,
      );
      let completed = 0;
      const left = plugin
        .executeAgentTool("deck_stream", { label: "left" }, undefined, {
          resourceId: "alice",
          writeProgress: async (event) => {
            leftEvents.push(event);
            leftProgress();
          },
        })
        .then((result) => {
          completed += 1;
          return result;
        });
      const right = plugin
        .executeAgentTool("deck_stream", { label: "right" }, undefined, {
          resourceId: "bob",
          writeProgress: async (event) => {
            rightEvents.push(event);
            rightProgress();
          },
        })
        .then((result) => {
          completed += 1;
          return result;
        });
      await Promise.all([leftReceived, rightReceived]);
      expect(completed).toBe(0);
      expect(leftEvents).toMatchObject([
        {
          type: "tool_status",
          message: "left",
          data: { progress: 1, total: 2, message: "left" },
        },
      ]);
      expect(rightEvents).toMatchObject([
        {
          type: "tool_status",
          message: "right",
          data: { progress: 1, total: 2, message: "right" },
        },
      ]);
      releaseLeft();
      releaseRight();
      await Promise.all([left, right]);
      expect(completed).toBe(2);
    } finally {
      releaseLeft();
      releaseRight();
      await plugin.shutdown();
      await new Promise<void>((resolve, reject) =>
        http.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("selects saved decks per caller and conversation while native calls keep their own target", async () => {
    const directory = await mkdtemp(join(tmpdir(), "presentation-selection-"));
    const deckDirectory = await savedDeck(directory, "default", "Default");
    await savedDeck(directory, "apple", "Apple");
    await savedDeck(directory, "pear", "Pear");
    const executable = await catalogExecutable(directory);
    const writes: string[] = [];
    const methods: Array<{ method: string; deck: string }> = [];
    const headers: unknown[] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let receiveApple: () => void = () => undefined;
    let receivePear: () => void = () => undefined;
    const appleReceived = new Promise<void>((resolve) => {
      receiveApple = resolve;
    });
    const pearReceived = new Promise<void>((resolve) => {
      receivePear = resolve;
    });
    const servers = new Map(
      ["default", "apple", "pear"].map(
        (id) =>
          [
            id,
            new MCPServer({
              id,
              name: id,
              version: "1",
              tools: {
                deck_get_info: createTool({
                  id: "deck_get_info",
                  description: "Read the deck bound to this native session.",
                  inputSchema: z.object({}),
                  outputSchema: z.object({ id: z.string() }),
                  mcp: { annotations: { readOnlyHint: true } },
                  execute: async () => ({ id }),
                }),
                deck_update: createTool({
                  id: "deck_update",
                  description: "Update the deck bound to this native session.",
                  inputSchema: z.object({}),
                  outputSchema: z.object({ id: z.string() }),
                  execute: async (_input, context) => {
                    writes.push(id);
                    await context?.mcp?.progress?.({ progress: 1, message: id });
                    await gate;
                    return { id };
                  },
                }),
                deck_fail: createTool({
                  id: "deck_fail",
                  description: "Refuse one native edit.",
                  inputSchema: z.object({}),
                  execute: async () => {
                    throw new Error("Native edit refused");
                  },
                }),
              },
            }),
          ] as const,
      ),
    );
    const http = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const deck = url.searchParams.get("deck") ?? "default";
      expect(url.searchParams.get("host-option")).toBe("retained");
      headers.push(req.headers["x-presentation-test"]);
      methods.push({ method: req.method ?? "", deck });
      const server = servers.get(deck);
      if (!server) {
        res.statusCode = 404;
        res.end();
        return;
      }
      void server.startHTTP({ url, httpPath: "/mcp", req, res });
    });
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const address = http.address();
    if (!address || typeof address === "string") throw new Error("Missing test HTTP address.");
    const plugin = new PresentationPlugin({
      source: { executable, deckDirectory, cwd: directory },
      mcp: {
        url: new URL(`http://127.0.0.1:${address.port}/mcp?deck=default&host-option=retained`),
        protocolVersion: "2026-07-28",
        requestInit: { headers: { "x-presentation-test": "retained" } },
      },
    });
    const alice = { resourceId: "alice", threadId: "shared-name" };
    const bob = { resourceId: "bob", threadId: "shared-name" };
    const disconnect = spyOn(MCPClient.prototype, "disconnect");
    const discover = spyOn(MCPClient.prototype, "listToolDefinitions");
    try {
      await plugin.setup();
      await plugin.executeAgentTool("presentation_open", { id: "apple" }, undefined, alice);
      await plugin.executeAgentTool("presentation_open", { id: "pear" }, undefined, bob);
      await expect(
        plugin.executeAgentTool("presentation_open", { id: "missing" }, undefined, alice),
      ).rejects.toThrow("not found");
      await plugin.executeAgentTool(
        "presentation_open",
        { id: "pear", mode: "present" },
        undefined,
        alice,
      );
      await plugin.executeAgentTool("presentation_open", { id: "pear" }, undefined, {
        resourceId: "alice",
      });
      const left = plugin.executeAgentTool("deck_update", {}, undefined, {
        ...alice,
        writeProgress: async (event) => {
          expect(event).toMatchObject({ type: "tool_status", message: "apple" });
          receiveApple();
        },
      });
      const right = plugin.executeAgentTool("deck_update", {}, undefined, {
        ...bob,
        writeProgress: async (event) => {
          expect(event).toMatchObject({ type: "tool_status", message: "pear" });
          receivePear();
        },
      });
      await Promise.all([appleReceived, pearReceived]);
      expect(writes.sort()).toEqual(["apple", "pear"]);
      release();
      await expect(left).resolves.toMatchObject({ id: "apple" });
      await expect(right).resolves.toMatchObject({ id: "pear" });
      await expect(
        plugin.executeAgentTool("deck_get_info", {}, undefined, {
          resourceId: "alice",
          threadId: "another-thread",
        }),
      ).resolves.toMatchObject({ id: "default" });
      await plugin.executeAgentTool("presentation_open", { id: "pear" }, undefined, {
        resourceId: "alice",
        threadId: "another-thread",
      });
      await expect(
        plugin.executeAgentTool("deck_get_info", {}, undefined, {
          resourceId: "alice",
          threadId: "another-thread",
        }),
      ).resolves.toMatchObject({ id: "pear" });
      await expect(
        plugin.executeAgentTool("deck_get_info", {}, undefined, alice),
      ).resolves.toMatchObject({ id: "apple" });
      await expect(plugin.executeAgentTool("deck_fail", {}, undefined, alice)).rejects.toThrow(
        "Native edit refused",
      );
      await expect(
        plugin.executeAgentTool("deck_get_info", {}, undefined, {
          resourceId: "charlie",
          threadId: "shared-name",
        }),
      ).resolves.toMatchObject({ id: "default" });
      await expect(
        plugin.executeAgentTool("deck_get_info", {}, undefined, {
          resourceId: "alice",
        }),
      ).resolves.toMatchObject({ id: "default" });
      expect(methods.some(({ deck }) => deck === "apple")).toBe(true);
      expect(methods.some(({ deck }) => deck === "pear")).toBe(true);
      expect(disconnect).toHaveBeenCalledTimes(5);
      expect(discover).toHaveBeenCalledTimes(1);
      expect(headers.length).toBeGreaterThan(0);
      expect(headers.every((value) => value === "retained")).toBe(true);
      expect(writes).not.toContain("default");
    } finally {
      release();
      await plugin.shutdown();
      disconnect.mockRestore();
      discover.mockRestore();
      await new Promise<void>((resolve, reject) =>
        http.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("clears client state even if native MCP disconnect fails", async () => {
    const plugin = new PresentationPlugin({});
    Object.assign(plugin, {
      client: {
        disconnect: async () => {
          throw new Error("Native disconnect failed");
        },
      },
    });
    await expect(plugin.shutdown()).rejects.toThrow("Native disconnect failed");
    await plugin.shutdown();
  });
});
