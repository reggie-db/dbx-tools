import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type express from "express";

import { type ModelGateway, ModelGatewayContextLimitError } from "../src/gateway.ts";
import { sendHealth, sendInference, sendModels } from "../src/routes.ts";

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

  it("returns a client-recognizable context limit error with request metrics", async () => {
    const gateway = {
      async inference(): Promise<Response> {
        throw new ModelGatewayContextLimitError("databricks-gpt-test", {
          duplicateItems: 2,
          duplicateTools: 1,
          estimatedInputTokens: 120_000,
          inputLimitTokens: 112_000,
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
    assert.equal(body.error.code, "context_length_exceeded");
    assert.equal(body.error.type, "invalid_request_error");
    assert.equal(response.headerValue("x-dbx-tools-request-normalization"), "deduplicated");
    assert.equal(response.headerValue("x-dbx-tools-request-input-tokens"), "120000");
    assert.equal(response.headerValue("x-dbx-tools-request-input-limit"), "112000");
  });
});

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
