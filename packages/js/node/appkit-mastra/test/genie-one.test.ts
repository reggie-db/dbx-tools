import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { createWorkspaceClient, type CallerContext } from "@databricks/appkit";
import { MASTRA_USER_KEY, type CallerUser } from "@dbx-tools/appkit";
import { GENIE_ONE_API_PATH, GenieOneResponseSchema } from "@dbx-tools/shared-genie";
import { TOOL_PROGRESS_PART_TYPE } from "@dbx-tools/shared-mastra";
import { RequestContext } from "@mastra/core/request-context";
import { ToolStream, type Tool } from "@mastra/core/tools";

import {
  buildGenieOneTools,
  type MastraAgentTools,
  type MastraTools,
  DATABRICKS_OAUTH_SCOPES_KEY,
} from "../index.ts";

const host = "https://workspace.example.com";

function caller(
  userId = "alice",
  token = "alice-token",
  scopes = ["genie"],
  workspaceHost = host,
): RequestContext {
  const executionContext: CallerContext = {
    client: createWorkspaceClient({ host: workspaceHost, token }),
    principal: { type: "user", userId },
    workspaceId: Promise.resolve("123"),
  };
  const user: CallerUser = { id: userId, executionContext };
  const context = new RequestContext();
  context.set(MASTRA_USER_KEY, user);
  context.set(DATABRICKS_OAUTH_SCOPES_KEY, scopes);
  return context;
}

async function resolve(
  tools: MastraAgentTools,
  requestContext: RequestContext,
): Promise<MastraTools> {
  return typeof tools === "function" ? tools({ requestContext }) : tools;
}

afterEach(() => mock.restoreAll());

describe("request-scoped Genie One tools", () => {
  it("defaults off and makes no requests for false or missing OBO and genie scope", async () => {
    const fetcher = mock.method(globalThis, "fetch", async () => {
      throw new Error("No network expected");
    });
    assert.deepEqual(buildGenieOneTools(undefined), {});
    assert.deepEqual(buildGenieOneTools(false), {});
    const automatic = buildGenieOneTools("auto");
    assert.deepEqual(await resolve(automatic, new RequestContext()), {});
    assert.deepEqual(await resolve(automatic, caller("alice", "token", ["ai-gateway"])), {});
    const service = caller();
    const user = service.get(MASTRA_USER_KEY) as CallerUser;
    service.set(MASTRA_USER_KEY, {
      id: "alice",
      executionContext: {
        client: user.executionContext.client,
        serviceUserId: "service",
        workspaceId: Promise.resolve("123"),
      },
    } satisfies CallerUser);
    assert.deepEqual(await resolve(automatic, service), {});
    await assert.rejects(resolve(buildGenieOneTools(true), service), /OBO identity/);
    assert.equal(fetcher.mock.callCount(), 0);
  });

  it("coalesces automatic checks per user/workspace/scopes and does not retain old credentials", async () => {
    const fetcher = mock.method(
      globalThis,
      "fetch",
      async (...[url, init]: Parameters<typeof fetch>) => {
        assert.equal(new URL(String(url)).pathname, `${GENIE_ONE_API_PATH}/conversations`);
        assert.equal(init?.body, undefined);
        return Response.json({ conversations: [] });
      },
    );
    const tools = buildGenieOneTools("auto");
    const alice = caller();
    const results = await Promise.all([
      resolve(tools, alice),
      resolve(tools, alice),
      resolve(tools, alice),
    ]);
    assert.equal(fetcher.mock.callCount(), 1);
    assert.deepEqual(Object.keys(results[0]!).sort(), ["ask_genie_one", "get_genie_one_response"]);
    await resolve(tools, caller("alice", "rotated-token"));
    assert.equal(fetcher.mock.callCount(), 1);
    await resolve(tools, caller("bob"));
    await resolve(tools, caller("alice", "token", ["genie", "sql"]));
    await resolve(tools, caller("alice", "token", ["sql", "genie", "genie"]));
    await resolve(tools, caller("alice", "token", ["genie"], "https://other.example.com"));
    assert.equal(fetcher.mock.callCount(), 4);
  });

  it("caches denied/disabled checks but retries transient failures and late consent", async () => {
    for (const status of [403, 404, 401, 429, 500]) {
      let calls = 0;
      const fetcher = mock.method(globalThis, "fetch", async () => {
        calls += 1;
        return Response.json({}, { status });
      });
      const tools = buildGenieOneTools("auto");
      assert.deepEqual(await resolve(tools, caller()), {});
      assert.deepEqual(await resolve(tools, caller()), {});
      assert.equal(calls, status === 403 || status === 404 ? 1 : 2);
      fetcher.mock.restore();
    }
    const fetcher = mock.method(globalThis, "fetch", async () =>
      Response.json({ conversations: [] }),
    );
    const tools = buildGenieOneTools("auto");
    assert.deepEqual(await resolve(tools, caller("alice", "token", [])), {});
    assert.ok((await resolve(tools, caller())).ask_genie_one);
    assert.equal(fetcher.mock.callCount(), 1);
  });

  it("streams commentary through the native writer, retains citations, and resolves execution credentials afresh", async () => {
    const context = caller();
    const tools = await resolve(buildGenieOneTools(true), context);
    const accepted = GenieOneResponseSchema.parse({
      id: "response-1",
      conversation_id: "conversation-1",
      status: "in_progress",
      output: [],
    });
    const item = {
      type: "message",
      role: "assistant",
      phase: "commentary",
      content: [{ type: "output_text", text: "Checking sales trends", annotations: [] }],
    };
    const completed = GenieOneResponseSchema.parse({
      ...accepted,
      status: "completed",
      output: [
        {
          ...item,
          phase: "final_answer",
          content: [
            {
              type: "output_text",
              text: "Revenue rose [4].",
              annotations: [
                {
                  type: "asset",
                  title: "Sales",
                  asset_type: "TABLE",
                  identifier: "catalog.schema.sales",
                  index: 4,
                },
              ],
            },
          ],
        },
      ],
    });
    const fetcher = mock.method(
      globalThis,
      "fetch",
      async (...[_url, init]: Parameters<typeof fetch>) => {
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer rotated-token");
        return new Response(
          [
            { type: "response.created", response: accepted },
            { type: "response.output_item.updated", output_index: 0, item },
            { type: "response.completed", response: completed },
          ]
            .map((event) => `data: ${JSON.stringify(event)}\n\n`)
            .join(""),
          { headers: { "content-type": "text/event-stream" } },
        );
      },
    );
    const chunks: unknown[] = [];
    const writer = new ToolStream(
      { prefix: "tool-1", callId: "tool-1", name: "ask_genie_one", runId: "run-1" },
      async (chunk) => {
        chunks.push(chunk);
      },
    );
    const result = await (tools.ask_genie_one as Tool).execute!(
      { input: "Revenue?" },
      {
        requestContext: caller("alice", "rotated-token"),
        writer,
        agent: { agentId: "analyst", toolCallId: "tool-1", messages: [], suspend: async () => {} },
      },
    );
    assert.deepEqual(result, completed);
    assert.match(JSON.stringify(chunks), new RegExp(TOOL_PROGRESS_PART_TYPE));
    assert.match(JSON.stringify(chunks), /Checking sales trends/);
    assert.match(JSON.stringify(chunks), /conversation_id=conversation-1 response_id=response-1/);
    await assert.rejects(
      (tools.ask_genie_one as Tool).execute!(
        { input: "Revenue?" },
        { requestContext: caller("bob") },
      ),
      /current OBO identity/,
    );
    assert.equal(fetcher.mock.callCount(), 1);
  });

  it("returns accepted IDs for recovery when the stream and recovery GET both fail", async () => {
    const accepted = {
      id: "response-1",
      conversation_id: "conversation-1",
      status: "in_progress",
      output: [],
    };
    let calls = 0;
    mock.method(globalThis, "fetch", async (...[_url, init]: Parameters<typeof fetch>) => {
      calls += 1;
      if (init?.method === "POST") {
        return new Response(
          `data: ${JSON.stringify({ type: "response.created", response: accepted })}\n\n`,
          { headers: { "content-type": "text/event-stream" } },
        );
      }
      throw new Error("Connection lost");
    });
    const context = caller();
    const tools = await resolve(buildGenieOneTools(true), context);
    assert.deepEqual(
      await (tools.ask_genie_one as Tool).execute!(
        { input: "Revenue?" },
        { requestContext: context },
      ),
      accepted,
    );
    assert.equal(calls, 2);
  });
});
