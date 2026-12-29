import assert from "node:assert/strict";
import type { WorkspaceClient } from "@databricks/appkit";
import { getListeningPort, runWithRequestContext } from "@databricks/appkit/testing";
import { MASTRA_USER_KEY } from "@dbx-tools/appkit";
import { Agent } from "@mastra/core/agent";
import { Mastra } from "@mastra/core/mastra";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import express from "express";
import { afterEach, describe, it } from "vitest";
import { z } from "zod";

import { MastraServer } from "../src/_server-adapter.ts";
import type { MastraPluginConfig } from "../src/config.ts";

import { mcpServerOptions } from "../src/mcp.ts";

describe("built-in MCP configuration", () => {
  it("exposes read tools and keeps writes and approval-gated tools out by default", () => {
    const options = mcpServerOptions({
      name: "Test MCP",
      tools: {
        read: tool("read", true),
        write: tool("write", false),
        approve: tool("approve", false, true),
      },
      config: {
        featuredAgents: ["analyst"],
        featuredWorkflows: ["review"],
      },
    });

    assert.deepEqual(options.toolsets, ["agents", "workflows", "tools"]);
    assert.deepEqual(options.include, { tools: ["read"] });
    assert.deepEqual(options.exclude, { tools: ["approve"] });
    assert.deepEqual(options.featured, {
      agents: ["analyst"],
      workflows: ["review"],
    });
  });

  it("allows non-approval writes only when requested", () => {
    const options = mcpServerOptions({
      name: "Test MCP",
      tools: {
        read: tool("read", true),
        write: tool("write", false),
        approve: tool("approve", false, true),
      },
      config: { allowWrites: true },
    });

    assert.deepEqual(options.include, { tools: ["read", "write"] });
    assert.deepEqual(options.exclude, { tools: ["approve"] });
  });
});

describe("built-in MCP transport", () => {
  const servers: Array<{ close(callback: (error?: Error) => void): void }> = [];

  afterEach(async () => {
    await Promise.all(
      servers
        .splice(0)
        .map(
          (server) =>
            new Promise<void>((resolve, reject) =>
              server.close((error) => (error ? reject(error) : resolve())),
            ),
        ),
    );
  });

  it("initializes, lists tools, calls a tool, and preserves AppKit identity", async () => {
    const identityTool = createTool({
      id: "viewer_identity",
      description: "Return the authenticated viewer id.",
      inputSchema: z.object({}),
      outputSchema: z.object({ userId: z.string() }),
      mcp: { annotations: { readOnlyHint: true } },
      execute: async (_input, context) => ({
        userId: (context.requestContext?.get(MASTRA_USER_KEY) as { id: string }).id,
      }),
    });
    const tools = { viewer_identity: identityTool };
    const mastra = new Mastra({
      logger: false,
      tools,
      agents: {
        deck_builder: new Agent({
          id: "deck_builder",
          name: "Deck Builder",
          description: "Build a presentation.",
          instructions: "Build a presentation.",
          model: new MastraLanguageModelV2Mock({
            doGenerate: async () => ({
              content: [{ type: "text", text: "Saved deck: night-shift" }],
              finishReason: "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              warnings: [],
            }),
          }),
        }),
      },
      server: {
        mcp: mcpServerOptions({
          name: "Test MCP",
          tools,
          config: { featuredAgents: ["deck_builder"] },
        }),
      },
    });
    const app = express();
    // Production AppKit's JSON parser precedes the Mastra adapter.
    app.use(express.json());
    const adapter = new MastraServer(
      { name: "mastra", telemetry: false } as MastraPluginConfig,
      { mlflowFeedback: false },
      { app, mastra, prefix: "" },
    );
    await adapter.init();
    const server = app.listen(0, "127.0.0.1");
    servers.push(server);
    const port = await getListeningPort(server);
    const url = `http://127.0.0.1:${port}/mcp`;
    const client = {} as WorkspaceClient;

    await runWithRequestContext(
      async () => {
        for (const [protocolVersion, negotiatedVersion] of [
          ["2025-06-18", "2025-06-18"],
          ["2026-07-28", "2025-11-25"],
        ]) {
          const initialized = await rpc(url, "initialize", {
            protocolVersion,
            capabilities: {},
            clientInfo: { name: "dbx-tools-test", version: "1.0.0" },
          });
          assert.equal(initialized.result?.protocolVersion, negotiatedVersion);

          const listed = await rpc(url, "tools/list", {});
          const names = (listed.result?.tools as Array<{ name: string }>).map(({ name }) => name);
          assert.ok(names.includes("tool_viewer_identity"));
          assert.ok(names.includes("agent_deck_builder"));
          const deck = await rpc(url, "tools/call", {
            name: "agent_deck_builder",
            arguments: { message: "Build a deck about the night shift." },
          });
          assert.match(JSON.stringify(deck.result), /Saved deck: night-shift/);

          const called = await rpc(url, "tools/call", {
            name: "tool_viewer_identity",
            arguments: {},
          });
          const content = called.result?.content as Array<{ type: string; text?: string }>;
          assert.deepEqual(JSON.parse(content[0]?.text ?? "null"), { userId: "viewer-1" });
        }
      },
      {
        userDatabricksClient: client,
        serviceDatabricksClient: client,
        userId: "viewer-1",
      },
    );
  });
});

function tool(id: string, readOnly: boolean, approval = false) {
  return createTool({
    id,
    description: id,
    inputSchema: z.object({}),
    mcp: { annotations: { readOnlyHint: readOnly } },
    ...(approval ? { requireApproval: true } : {}),
    execute: async () => ({ ok: true }),
  });
}

async function rpc(
  url: string,
  method: string,
  params: Record<string, unknown>,
): Promise<{ result?: Record<string, unknown>; error?: unknown }> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "x-forwarded-access-token": "user-token",
      "x-forwarded-user": "viewer-1",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  assert.equal(response.status, 200, text);
  const payload = response.headers.get("content-type")?.includes("text/event-stream")
    ? text
        .split("\n")
        .find((line) => line.startsWith("data: "))
        ?.slice("data: ".length)
    : text;
  assert.ok(payload);
  return JSON.parse(payload) as { result?: Record<string, unknown>; error?: unknown };
}
