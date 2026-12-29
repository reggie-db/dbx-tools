import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { AGENT_STATUS_PART_TYPE, type AgentStatusPartData } from "@dbx-tools/shared-mastra";
import { RequestContext } from "@mastra/core/request-context";
import { MCPClient } from "@mastra/mcp";

import { MCP_READINESS_PROGRESS_DELAY_MS, registerMCP } from "../src/mcp-client.ts";
import type { MastraMcpProvider } from "../src/mcp.ts";
import { MASTRA_APPLICATION_USER_KEY } from "../src/request-context.ts";

describe("MCP readiness events", () => {
  function setup() {
    let release!: () => void;
    let reject!: (error: Error) => void;
    const loaded = new Promise<undefined>((resolve, fail) => {
      release = () => resolve(undefined);
      reject = fail;
    });
    const provider: MastraMcpProvider = { mastraMcpServer: async () => loaded };
    const tools = registerMCP({ getPlugins: () => new Map([["service", provider]]) });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_APPLICATION_USER_KEY, null);
    const updates: AgentStatusPartData[] = [];
    const abort = new AbortController();
    const args = {
      messages: [],
      requestContext,
      abortSignal: abort.signal,
      writer: {
        custom: async (part: { type: string; data: AgentStatusPartData }) => {
          assert.equal(part.type, AGENT_STATUS_PART_TYPE);
          updates.push(part.data);
        },
      },
    };
    return { tools, args, release, reject, updates, abort };
  }

  it("reports a pending loader and readiness with the same event identity", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const test = setup();
    try {
      const pending = test.tools.readinessProcessor().processInput!(test.args as never);
      mock.timers.tick(MCP_READINESS_PROGRESS_DELAY_MS);
      await Promise.resolve();
      assert.equal(test.updates[0]?.status, "running");
      test.release();
      await pending;
      assert.deepEqual(
        test.updates.map(({ status }) => status),
        ["running", "complete"],
      );
      assert.equal(test.updates[0]?.id, test.updates[1]?.id);
      assert.equal(test.updates[1]?.label, "MCP tools ready");
    } finally {
      test.release();
      await test.tools.shutdown();
      mock.timers.reset();
    }
  });

  it("reports readiness failure without leaking the underlying error", async () => {
    const test = setup();
    try {
      const pending = test.tools.readinessProcessor().processInput!(test.args as never);
      test.reject(new Error("private upstream credentials"));
      await assert.rejects(pending as Promise<unknown>, /private upstream credentials/);
      assert.deepEqual(
        test.updates.map(({ status }) => status),
        ["error"],
      );
      assert.doesNotMatch(JSON.stringify(test.updates), /private upstream credentials/);
    } finally {
      await test.tools.shutdown();
    }
  });

  it("does not report successful readiness after cancellation", async () => {
    const test = setup();
    try {
      const pending = test.tools.readinessProcessor().processInput!(test.args as never);
      test.abort.abort();
      test.release();
      await pending;
      assert.deepEqual(
        test.updates.map(({ status }) => status),
        ["cancelled"],
      );
    } finally {
      await test.tools.shutdown();
    }
  });

  it("memoizes resolved MCP tools per request and disconnects one active client per id", async () => {
    const providerCalls: string[] = [];
    const disconnectClients: MCPClient[] = [];
    const listCalls: MCPClient[] = [];
    const toolsFromDefinitionsCalls: MCPClient[] = [];
    let revision = 0;
    const provider: MastraMcpProvider = {
      async mastraMcpServer(identity) {
        providerCalls.push(String(identity));
        revision += 1;
        return {
          url: new URL(`https://example.invalid/${revision}`),
          requestInit: { headers: { "x-revision": String(revision) } },
        };
      },
    };
    const listMock = mock.method(
      MCPClient.prototype,
      "listToolDefinitionsWithErrors",
      async function (this: MCPClient) {
        listCalls.push(this);
        return { definitions: {}, errors: {} };
      },
    );
    const toolsMock = mock.method(
      MCPClient.prototype,
      "toolsFromDefinitions",
      async function (this: MCPClient) {
        toolsFromDefinitionsCalls.push(this);
        return {};
      },
    );
    const disconnectMock = mock.method(
      MCPClient.prototype,
      "disconnect",
      async function (this: MCPClient) {
        disconnectClients.push(this);
      },
    );
    const registration = registerMCP({ getPlugins: () => new Map([["service", provider]]) });
    const request = () => {
      const context = new RequestContext();
      context.set(MASTRA_APPLICATION_USER_KEY, "alice");
      return context;
    };
    try {
      const first = request();
      await registration.resolve(first);
      await registration.resolve(first);
      assert.equal(providerCalls.length, 1);
      assert.equal(listCalls.length, 1);
      assert.equal(toolsFromDefinitionsCalls.length, 1);

      await registration.resolve(request());
      assert.equal(providerCalls.length, 2);
      // Discovery definitions remain cached by stable id, but the wrapper client
      // is rebuilt and rehydrates tools for the second request.
      assert.equal(listCalls.length, 1);
      assert.equal(toolsFromDefinitionsCalls.length, 2);
    } finally {
      await registration.shutdown();
      listMock.mock.restore();
      toolsMock.mock.restore();
      disconnectMock.mock.restore();
    }
    assert.equal(disconnectMock.mock.callCount(), 2);
    assert.notEqual(disconnectClients[0], disconnectClients[1]);
  });
});
