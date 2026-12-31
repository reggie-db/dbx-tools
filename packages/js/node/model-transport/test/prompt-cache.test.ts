import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { promptCacheEndpoint, promptCacheFetch, withPromptCache } from "../src/prompt-cache.ts";

const HOST = "https://example.cloud.databricks.com";

describe("prompt cache signals", () => {
  it("classifies Databricks model endpoints by path", () => {
    assert.equal(promptCacheEndpoint(`${HOST}/ai-gateway/mlflow/v1/responses`), "responses");
    assert.equal(promptCacheEndpoint(`${HOST}/serving-endpoints/responses`), "responses");
    assert.equal(promptCacheEndpoint(`${HOST}/ai-gateway/codex/v1/responses`), "responses");
    assert.equal(
      promptCacheEndpoint(`${HOST}/serving-endpoints/chat/completions`),
      "chat-completions",
    );
    assert.equal(
      promptCacheEndpoint(`${HOST}/serving-endpoints/anthropic/v1/messages`),
      "anthropic-messages",
    );
    assert.equal(promptCacheEndpoint(`${HOST}/api/2.0/serving-endpoints`), undefined);
    assert.equal(promptCacheEndpoint("not a url"), undefined);
  });

  it("adds prompt_cache_key to Responses bodies for every model, keeping a client key", () => {
    const body = { model: "system.ai.claude-opus-5-6", input: "hi" };
    assert.deepEqual(withPromptCache("responses", body, "session-1"), {
      ...body,
      prompt_cache_key: "session-1",
    });
    const own = { ...body, prompt_cache_key: "client" };
    assert.equal(withPromptCache("responses", own, "session-1"), own);
    assert.equal(withPromptCache("responses", body, undefined), body);
  });

  it("adds prompt_cache_key on Chat Completions only for GPT", () => {
    const gpt = { model: "databricks-gpt-6-luna", messages: [] };
    assert.equal(withPromptCache("chat-completions", gpt, "s").prompt_cache_key, "s");
    for (const model of ["databricks-claude-sonnet-4-6", "databricks-llama-4-maverick"]) {
      const body = { model, messages: [] };
      assert.equal(withPromptCache("chat-completions", body, "s"), body);
    }
  });

  it("adds a request-level Anthropic breakpoint unless the client placed one", () => {
    const body = { model: "c", system: "rules", messages: [{ role: "user", content: "hi" }] };
    assert.deepEqual(withPromptCache("anthropic-messages", body, undefined), {
      ...body,
      cache_control: { type: "ephemeral" },
    });
    const marked = [
      { ...body, cache_control: { type: "ephemeral", ttl: "1h" } },
      { ...body, system: [{ type: "text", text: "rules", cache_control: { type: "ephemeral" } }] },
      {
        ...body,
        messages: [
          {
            role: "user",
            content: [{ type: "text", text: "hi", cache_control: { type: "ephemeral" } }],
          },
        ],
      },
      { ...body, tools: [{ name: "t", cache_control: { type: "ephemeral" } }] },
    ];
    for (const value of marked) {
      assert.equal(withPromptCache("anthropic-messages", value, "s"), value);
    }
    assert.equal(
      "prompt_cache_key" in withPromptCache("anthropic-messages", body, "s"),
      false,
      "Anthropic Messages rejects prompt_cache_key",
    );
  });

  it("applies the signal to the final body a provider fetches, once", async () => {
    const sent: Array<{ url: string; body: unknown }> = [];
    const fetcher = promptCacheFetch(async (input, init) => {
      sent.push({
        url: String(input),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return new Response("{}");
    }, "thread-9");
    await fetcher(`${HOST}/ai-gateway/mlflow/v1/responses`, {
      method: "POST",
      body: JSON.stringify({ model: "system.ai.claude-opus-5-6", input: "hi" }),
    });
    await fetcher(`${HOST}/serving-endpoints/anthropic/v1/messages`, {
      method: "POST",
      body: JSON.stringify({ model: "c", messages: [] }),
    });
    await fetcher(`${HOST}/api/2.0/serving-endpoints`, { method: "GET" });
    assert.deepEqual(sent, [
      {
        url: `${HOST}/ai-gateway/mlflow/v1/responses`,
        body: { model: "system.ai.claude-opus-5-6", input: "hi", prompt_cache_key: "thread-9" },
      },
      {
        url: `${HOST}/serving-endpoints/anthropic/v1/messages`,
        body: { model: "c", messages: [], cache_control: { type: "ephemeral" } },
      },
      { url: `${HOST}/api/2.0/serving-endpoints`, body: undefined },
    ]);
  });
});
