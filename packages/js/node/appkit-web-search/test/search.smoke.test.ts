import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { IdentityExpiredError, runInCallerContext, type WorkspaceClient } from "@databricks/appkit";

import { createWebSearchRuntime } from "../src/runtime.ts";
import { resolveWebSearchContext, runWebSearch, type WebSearchContext } from "../src/search.ts";

describe("web-search provider fallback", () => {
  it("uses an explicit operator model workspace instead of ambient execution context", async () => {
    const client = {
      async getHost() {
        return "https://developer.example.com";
      },
    } as unknown as WebSearchContext["client"];

    assert.deepEqual(await resolveWebSearchContext(client), {
      client,
      host: "https://developer.example.com",
    });
  });

  it("reports a rejected credential as an expired identity", async () => {
    const client = {
      config: { async authenticate(_headers: Headers) {} },
      servingEndpoints: {
        async *list() {
          yield { name: "databricks-gpt-5-6-sol", task: "llm/v1/chat" };
        },
      },
    } as unknown as WebSearchContext["client"];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input, init) =>
      String(input).includes("/serving-endpoints/")
        ? new Response("expired", { status: 401 })
        : originalFetch(input, init)) as typeof fetch;
    try {
      await assert.rejects(
        runInCallerContext(
          {
            client: client as unknown as WorkspaceClient,
            principal: { type: "user", userId: "alice" },
            workspaceId: Promise.resolve("1"),
          },
          () =>
            runWebSearch({ query: "What changed?" }, createWebSearchRuntime(), {
              client,
              host: "https://workspace.example.com",
            }),
        ),
        IdentityExpiredError,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("probes Gemini once and caches the GPT fallback across concurrent calls", async () => {
    const endpointNames = ["databricks-gemini-3-8-flash", "databricks-gpt-5-6-sol"];
    const client = {
      config: {
        async authenticate(_headers: Headers) {},
      },
      servingEndpoints: {
        async *list() {
          for (const name of endpointNames) yield { name, task: "llm/v1/chat" };
        },
      },
    } as unknown as WebSearchContext["client"];
    const context: WebSearchContext = { client, host: "https://workspace.example.com" };
    const runtime = createWebSearchRuntime();
    const originalFetch = globalThis.fetch;
    const models: string[] = [];
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      if (!url.includes("/serving-endpoints/")) return originalFetch(input, init);
      const body = JSON.parse(String(init?.body)) as { model: string; stream?: boolean };
      models.push(body.model);
      if (body.model.includes("gemini")) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return new Response(
          JSON.stringify({
            error_code: "INVALID_PARAMETER_VALUE",
            message:
              "Web search for Gemini is not available when cross-region processing is disabled.",
          }),
          { status: 400 },
        );
      }
      if (!body.stream) {
        return Response.json({ output_text: "GPT fallback answer", output: [] });
      }
      const frames = [
        { type: "response.web_search_call.in_progress", item_id: "search-1" },
        { type: "response.web_search_call.searching", item_id: "search-1" },
        { type: "response.web_search_call.completed", item_id: "search-1" },
        {
          type: "response.output_item.done",
          item: {
            id: "search-1",
            type: "web_search_call",
            action: {
              type: "search",
              query: "Databricks MCP",
              queries: ["Databricks MCP", "Databricks MCP migration"],
            },
          },
        },
        {
          type: "response.completed",
          response: {
            output_text: "GPT fallback answer",
            output: [
              {
                content: [
                  {
                    type: "output_text",
                    text: "GPT fallback answer",
                    annotations: [{ url: "https://docs.example.com/", title: "Documentation" }],
                  },
                ],
              },
            ],
          },
        },
      ];
      return new Response(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""), {
        headers: { "content-type": "text/event-stream" },
      });
    }) as typeof fetch;

    try {
      const request = {
        query: "What changed?",
        model: "databricks-gpt-5-6-sol",
      };
      const progress: unknown[] = [];
      const [first, second, third] = await Promise.all([
        runWebSearch(request, runtime, context, undefined, async (event) => {
          progress.push(event);
        }),
        runWebSearch(request, runtime, context),
        runWebSearch(request, runtime, context),
      ]);
      const fourth = await runWebSearch(request, runtime, context);

      assert.equal(first.model, "databricks-gpt-5-6-sol");
      assert.equal(second.model, "databricks-gpt-5-6-sol");
      assert.equal(third.model, "databricks-gpt-5-6-sol");
      assert.equal(fourth.model, "databricks-gpt-5-6-sol");
      assert.deepEqual(models, [
        "databricks-gemini-3-8-flash",
        "databricks-gpt-5-6-sol",
        "databricks-gpt-5-6-sol",
        "databricks-gpt-5-6-sol",
        "databricks-gpt-5-6-sol",
      ]);
      assert.ok(runtime.familyCooldowns.get("gemini")! > Date.now());
      assert.deepEqual(
        progress.filter(
          (event) => typeof event === "object" && event !== null && "groupId" in event,
        ),
        [
          {
            type: "tool_status",
            status: "search",
            message: "Preparing web search",
            groupId: "search-1",
          },
          {
            type: "tool_status",
            status: "search",
            message: "Searching the web",
            groupId: "search-1",
          },
          {
            type: "tool_status",
            status: "result",
            message: "Web search finished",
            groupId: "search-1",
          },
          {
            type: "tool_status",
            status: "search",
            message: "Databricks MCP",
            groupId: "search-1",
          },
          {
            type: "tool_status",
            status: "search",
            message: "Databricks MCP migration",
            groupId: "search-1",
          },
          {
            type: "tool_status",
            status: "result",
            message: "Web search finished",
            groupId: "search-1",
          },
        ],
      );
      assert.deepEqual(progress.at(-1), {
        type: "tool_status",
        status: "source",
        message: "Documentation",
        url: "https://docs.example.com/",
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
