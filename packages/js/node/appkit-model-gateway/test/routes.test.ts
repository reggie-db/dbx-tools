import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type { ModelTarget } from "@dbx-tools/shared-model-gateway";
import type express from "express";

import { ModelGateway, ModelGatewayError } from "../src/gateway.ts";
import type { ModelRegistry } from "../src/registry.ts";
import { sendEvents, sendHealth, sendInference, sendModels } from "../src/routes.ts";

describe("model gateway Express lifecycle", () => {
  it("returns the compatibility health payload", async () => {
    const response = new MockResponse();
    const chunks: Buffer[] = [];
    response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    const ended = new Promise<void>((resolve) => response.once("end", resolve));

    sendHealth(response as unknown as express.Response);
    await ended;

    assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()), { ready: true });
  });

  it("disconnects a backpressured event stream without waiting for network drain", async () => {
    const gateway = new ModelGateway({ events: true, smartRouter: "false" });
    const response = new BackpressureResponse();
    const chunks: Buffer[] = [];
    response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    const ended = new Promise<void>((resolve) => response.once("end", resolve));

    sendEvents(gateway, response as unknown as express.Response);
    await ended;

    const body = Buffer.concat(chunks).toString();
    assert.match(body, /event: snapshot/);
    assert.match(body, /event: gap/);
    assert.equal(response.headerValue("content-type"), "text/event-stream; charset=utf-8");
    await gateway.close();
  });

  it("forwards the model catalog opt-in without changing the default", async () => {
    const calls: unknown[][] = [];
    const gateway = {
      async models(...args: unknown[]) {
        calls.push(args);
        return { object: "list", data: [] };
      },
    } as unknown as ModelGateway;
    const response = new MockResponse();

    await sendModels(
      gateway,
      new MockRequest({ catalog: "true" }) as unknown as express.Request,
      response as unknown as express.Response,
    );

    assert.deepEqual(calls, [[false, undefined, "foundation", true]]);
  });

  it("selects the Codex catalogue for a nonblank client_version", async () => {
    const calls: unknown[][] = [];
    const gateway = {
      async models(...args: unknown[]) {
        calls.push(args);
        return { models: [] };
      },
    } as unknown as ModelGateway;
    const response = new MockResponse();

    await sendModels(
      gateway,
      new MockRequest({ client_version: "0.1.0" }) as unknown as express.Request,
      response as unknown as express.Response,
    );

    assert.deepEqual(calls, [[true, undefined, "foundation", false]]);
  });

  it("returns configured fallback chains from the Codex models route", async () => {
    const gateway = chainGateway();
    const response = new MockResponse();
    const chunks: Buffer[] = [];
    response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));

    await sendModels(
      gateway,
      new MockRequest({ client_version: "0.172.0" }) as unknown as express.Request,
      response as unknown as express.Response,
    );

    const body = JSON.parse(Buffer.concat(chunks).toString()) as {
      models: { slug: string; display_name: string }[];
    };
    const chain = body.models.find((model) => model.slug === "databricks/gpt-code");
    assert.equal(chain?.slug, "databricks/gpt-code");
    assert.equal(chain?.display_name, "Databricks GPT Code");
  });

  it("aborts the upstream request when the client disconnects", async () => {
    let upstreamSignal: AbortSignal | undefined;
    const gateway = {
      inference(
        _protocol: unknown,
        _body: unknown,
        _headers: unknown,
        signal: AbortSignal,
      ): Promise<Response> {
        upstreamSignal = signal;
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      },
    } as unknown as ModelGateway;
    const request = new MockRequest();
    const response = new MockResponse();
    const pending = sendInference(
      gateway,
      "openai-responses",
      request as unknown as express.Request,
      response as unknown as express.Response,
    );

    request.emit("aborted");
    await pending;

    assert.equal(upstreamSignal?.aborted, true);
    assert.equal(response.destroyedByGateway, true);
  });

  it("pipes response bytes without rebuilding SSE frames", async () => {
    const bytes = [
      "event: response.created\r\n",
      'data: {"type":"response.created"}\r\n\r\n',
      "data: [DONE]\r\n\r\n",
    ].join("");
    const gateway = {
      async inference(): Promise<Response> {
        return new Response(bytes, {
          headers: { "content-type": "text/event-stream" },
        });
      },
    } as unknown as ModelGateway;
    const request = new MockRequest();
    const response = new MockResponse();
    const chunks: Buffer[] = [];
    response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));

    await sendInference(
      gateway,
      "openai-responses",
      request as unknown as express.Request,
      response as unknown as express.Response,
    );

    assert.equal(Buffer.concat(chunks).toString(), bytes);
  });

  it("returns a gateway error's protocol code and headers", async () => {
    const gateway = {
      async inference(): Promise<Response> {
        throw new ModelGatewayError(400, "Unsupported request", "unsupported_request", {
          "x-dbx-tools-request-normalization": "deduplicated",
        });
      },
    } as unknown as ModelGateway;
    const request = new MockRequest();
    const response = new MockResponse();
    const chunks: Buffer[] = [];
    response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));

    await sendInference(
      gateway,
      "openai-responses",
      request as unknown as express.Request,
      response as unknown as express.Response,
    );

    const body = JSON.parse(Buffer.concat(chunks).toString()) as {
      error: { code: string; type: string };
    };
    assert.equal(response.statusCode, 400);
    assert.equal(body.error.code, "unsupported_request");
    assert.equal(body.error.type, "invalid_request_error");
    assert.equal(response.headerValue("x-dbx-tools-request-normalization"), "deduplicated");
  });
});

function chainGateway(): ModelGateway {
  const targets = ["model-1", "model-2"].map(chatTarget);
  const registry: ModelRegistry = {
    async list() {
      return targets;
    },
    async search() {
      return targets;
    },
    async resolve(query) {
      return targets.find((target) => target.id === query);
    },
    async refresh() {},
  };
  return new ModelGateway(
    {
      rateLimitFallbackModel: ["gpt-code:model-1,model-2"],
      smartRouter: "false",
    },
    registry,
  );
}

function chatTarget(id: string): ModelTarget {
  return {
    id,
    aliases: [id],
    displayName: id,
    endpoint: {
      name: id,
      task: "llm/v1/chat",
      class: "chat-balanced",
      modelSource: "foundation",
    },
    capabilities: {
      responses: true,
      openResponses: true,
      chat: true,
      anthropic: false,
      embeddings: false,
      aiGatewayCodex: true,
      tools: true,
      reasoning: true,
      streaming: true,
      parallelTools: true,
      customTools: true,
      structuredOutput: true,
      webSearch: false,
      imageInput: false,
      applyPatch: true,
    },
    reasoningEfforts: ["low", "medium", "high"],
  };
}

class MockRequest extends EventEmitter {
  readonly body = { model: "databricks-gpt-test", stream: true };
  readonly headers: Record<string, string> = {};
  readonly method = "GET";
  readonly path = "/v1/models";

  constructor(readonly query: Readonly<Record<string, unknown>> = {}) {
    super();
  }

  header(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
  }
}

class MockResponse extends PassThrough {
  headersSent = false;
  destroyedByGateway = false;
  statusCode = 200;
  private readonly headerValues = new Map<string, string>();

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  setHeader(name: string, value: string): this {
    this.headerValues.set(name.toLowerCase(), value);
    return this;
  }

  json(value: unknown): this {
    this.end(JSON.stringify(value));
    return this;
  }

  headerValue(name: string): string | undefined {
    return this.headerValues.get(name.toLowerCase());
  }

  override destroy(error?: Error): this {
    this.destroyedByGateway = true;
    return super.destroy(error);
  }
}

class BackpressureResponse extends MockResponse {
  override get writableNeedDrain(): boolean {
    return true;
  }
}
