import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type { WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import type { AiDecideInvoker } from "@dbx-tools/model";
import { ModelRequestTerminalSchema, type ModelRequestTerminal } from "@dbx-tools/shared-model";
import {
  AiDecideDecisionRecordSchema,
  AiDecideDecisionSummarySchema,
  AiDecideSessionRecordSchema,
  AiDecideSessionSummarySchema,
  AiDecideUpgradeInputSchema,
  type ModelTarget,
} from "@dbx-tools/shared-model-gateway";
import type express from "express";

import { AiDecideRouterService, ModelGateway, ModelGatewayError } from "@dbx-tools/model-runtime";
import type { ModelRegistry } from "@dbx-tools/model-runtime";
import {
  isCodexRequest,
  sendAiDecideDecision,
  sendAiDecideSession,
  sendAiDecideUpgrade,
  sendEvents,
  sendHealth,
  sendInference,
  sendModels,
} from "../src/routes.ts";

/** Fail if the chat content AI Decide was shown appears anywhere in a response. */
function assertNoMessages(value: unknown): void {
  const serialized = JSON.stringify(value);
  for (const field of ["current_request", "conversation_context"]) {
    assert.doesNotMatch(serialized, new RegExp(field), `${field} appears without messages=true`);
  }
  assert.doesNotMatch(serialized, /route this/, "the user's message appears without messages=true");
}

/** Fail if prompt-derived decision fields appear anywhere in a serialized response. */
function assertNoPromptFields(value: unknown): void {
  const serialized = JSON.stringify(value);
  for (const field of ["presented", "explanation", "alternatives"]) {
    assert.doesNotMatch(serialized, new RegExp(`"${field}"`), `${field} appears in a summary`);
  }
}

describe("model gateway Express lifecycle", () => {
  it("detects Codex requests from Originator before client_version", () => {
    const detects = (originator?: string, query: Record<string, unknown> = {}) => {
      const request = new MockRequest(query);
      if (originator) request.headers.originator = originator;
      return isCodexRequest(request as unknown as express.Request);
    };
    assert.equal(detects("OpenAI-CoDeX-CLI"), true);
    assert.equal(detects("openai-cli"), false);
    assert.equal(detects(undefined, { client_version: "0.1.0" }), true);
    assert.equal(detects(undefined, { client_version: "  " }), false);
  });

  it("measures terminal latency at response finish rather than headers or the first chunk", async () => {
    let clock = 10;
    let source!: ReadableStreamDefaultController<Uint8Array>;
    let firstByte!: () => void;
    const written = new Promise<void>((resolve) => {
      firstByte = resolve;
    });
    const { gateway, reports } = terminalGateway(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              source = controller;
              controller.enqueue(new TextEncoder().encode("first"));
            },
          }),
        ),
    );
    const response = new MockResponse();
    response.once("data", () => firstByte());
    const request = new MockRequest();
    const pending = sendInference(
      gateway,
      "openai-responses",
      request as unknown as express.Request,
      response as unknown as express.Response,
      () => clock,
    );
    await written;
    assert.deepEqual(reports, []);
    clock = 55;
    source.close();
    await pending;
    assert.deepEqual(reports, [{ durationMs: 45, outcome: "completed", status: 200 }]);
    response.emit("close");
    assert.equal(reports.length, 1);
    assert.equal(request.listenerCount("aborted"), 0);
    assert.equal(response.listenerCount("finish"), 0);
  });

  it("uses the aborted denominator for a pre-header disconnect", async () => {
    let clock = 20;
    const { gateway, reports } = terminalGateway(
      (signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
    );
    const request = new MockRequest();
    const response = new MockResponse();
    const closed = new Promise<void>((resolve) => response.once("close", resolve));
    const pending = sendInference(
      gateway,
      "openai-responses",
      request as unknown as express.Request,
      response as unknown as express.Response,
      () => clock,
    );
    clock = 35;
    request.emit("aborted");
    await pending;
    await closed;
    assert.deepEqual(reports, [
      {
        durationMs: 15,
        outcome: "aborted",
        status: 499,
        errorCategory: "cancelled",
        failureStage: "upstream-headers",
      },
    ]);
  });

  it("keeps a post-header upstream body error out of completed and aborted latency", async () => {
    let clock = 1;
    let source!: ReadableStreamDefaultController<Uint8Array>;
    let firstByte!: () => void;
    const written = new Promise<void>((resolve) => {
      firstByte = resolve;
    });
    const { gateway, reports } = terminalGateway(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              source = controller;
              controller.enqueue(new TextEncoder().encode("first"));
            },
          }),
        ),
    );
    const response = new MockResponse();
    response.once("data", () => {
      response.headersSent = true;
      firstByte();
    });
    const pending = sendInference(
      gateway,
      "openai-responses",
      new MockRequest() as unknown as express.Request,
      response as unknown as express.Response,
      () => clock,
    );
    await written;
    clock = 90;
    source.error(new Error("upstream failed after headers"));
    await pending;
    assert.deepEqual(reports, [
      {
        durationMs: 89,
        outcome: "error",
        status: 200,
        errorCategory: "transport",
        failureStage: "upstream-body",
      },
    ]);
  });

  it("records the final error-response status for a pre-header failure", async () => {
    let clock = 3;
    const { gateway, reports } = terminalGateway(async () => {
      clock = 12;
      throw new ModelGatewayError(400, "bad request");
    });
    const response = new MockResponse();
    response.resume();
    const finished = new Promise<void>((resolve) => response.once("finish", resolve));
    await sendInference(
      gateway,
      "openai-responses",
      new MockRequest() as unknown as express.Request,
      response as unknown as express.Response,
      () => clock,
    );
    await finished;
    assert.deepEqual(reports, [
      {
        durationMs: 9,
        outcome: "error",
        status: 400,
        errorCategory: "validation",
        failureStage: "validation",
      },
    ]);
  });

  it("preserves downstream failure attribution when the pipeline subsequently destroys the source", async () => {
    const { gateway, reports } = terminalGateway(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("private output"));
            },
          }),
        ),
    );
    const response = new MockResponse();
    response.once("data", () => {
      response.headersSent = true;
      response.destroy(new Error("downstream failure"));
    });
    await sendInference(
      gateway,
      "openai-chat",
      new MockRequest() as unknown as express.Request,
      response as unknown as express.Response,
      () => 10,
    );
    assert.deepEqual(reports, [
      {
        durationMs: 0,
        outcome: "error",
        status: 200,
        errorCategory: "transport",
        failureStage: "downstream-delivery",
      },
    ]);
  });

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
    const gateway = new ModelGateway({ events: true });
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

  it("serves a retained AI Decide decision record, and 404 for an unknown id", async () => {
    const { gateway, service } = aiDecideGateway();
    try {
      const routed = await gateway.inference(
        "openai-chat",
        { model: "ai-decide-auto", messages: [{ role: "user", content: "route this" }] },
        new Headers({ "x-dbx-tools-session-id": "route-session" }),
        new AbortController().signal,
      );
      await routed.text();
      const decisionId = routed.headers.get("x-dbx-tools-ai-decide-decision");
      assert.ok(decisionId);
      assert.equal(routed.headers.get("x-dbx-tools-ai-decide-service"), "ai-decide-v2");
      assert.equal(routed.headers.get("x-dbx-tools-ai-decide-decision-model"), "decision-backend");
      assert.equal(routed.headers.get("x-dbx-tools-ai-decide-input-tokens"), "0");
      assert.equal(routed.headers.get("x-dbx-tools-ai-decide-output-tokens"), "5");
      assert.equal(routed.headers.get("x-dbx-tools-ai-decide-total-tokens"), "5");

      const found = new MockResponse();
      const foundBody = bodyOf(found);
      await sendAiDecideDecision(
        gateway,
        new MockRequest({}, { decisionId }) as unknown as express.Request,
        found as unknown as express.Response,
      );
      assert.equal(found.statusCode, 200);
      const decision = JSON.parse(await foundBody);
      assert.equal(decision.decisionId, decisionId);
      assert.equal(decision.decisionService, "ai-decide-v2");
      assert.equal(decision.decisionModel, "decision-backend");
      assert.deepEqual(decision.usage, { inputTokens: 0, outputTokens: 5, totalTokens: 5 });
      assert.equal(found.headerValue("x-dbx-tools-ai-decide-service"), "ai-decide-v2");
      assert.equal(found.headerValue("x-dbx-tools-ai-decide-decision-model"), "decision-backend");
      assert.equal(found.headerValue("x-dbx-tools-ai-decide-input-tokens"), "0");
      assert.equal(found.headerValue("x-dbx-tools-ai-decide-output-tokens"), "5");
      assert.equal(found.headerValue("x-dbx-tools-ai-decide-total-tokens"), "5");

      assert.ok(decision.presented, "the default view is the full record");
      AiDecideDecisionRecordSchema.parse(decision);
      const criteria = Object.values(decision.presented.questions.selection.criteria);
      assert.ok(criteria.length > 0);
      for (const criterion of criteria) {
        assert.equal(typeof criterion, "object", "JSON held in criterion strings is expanded");
      }
      assertNoMessages(decision);

      const withMessages = new MockResponse();
      const withMessagesBody = bodyOf(withMessages);
      await sendAiDecideDecision(
        gateway,
        new MockRequest({ messages: "true" }, { decisionId }) as unknown as express.Request,
        withMessages as unknown as express.Response,
      );
      const full = JSON.parse(await withMessagesBody);
      assert.match(JSON.stringify(full.presented), /route this/);
      assert.deepEqual(
        { ...full, presented: undefined },
        { ...decision, presented: undefined },
        "messages=true changes only the presented chat content",
      );

      const invalidMessages = new MockResponse();
      await sendAiDecideDecision(
        gateway,
        new MockRequest({ messages: "yes" }, { decisionId }) as unknown as express.Request,
        invalidMessages as unknown as express.Response,
      );
      assert.equal(invalidMessages.statusCode, 400);
      assert.match(decision.decidedAt, /^\d{4}-\d{2}-\d{2}T/);

      const summary = new MockResponse();
      const summaryBody = bodyOf(summary);
      await sendAiDecideDecision(
        gateway,
        new MockRequest({ view: "summary" }, { decisionId }) as unknown as express.Request,
        summary as unknown as express.Response,
      );
      assert.equal(summary.statusCode, 200);
      const summarized = JSON.parse(await summaryBody);
      assert.deepEqual(summarized, AiDecideDecisionSummarySchema.parse(summarized));
      assertNoPromptFields(summarized);
      assert.equal(summarized.decisionId, decisionId);
      assert.equal(summarized.decidedAt, decision.decidedAt);
      assert.deepEqual(summarized.usage, decision.usage);

      const invalid = new MockResponse();
      await sendAiDecideDecision(
        gateway,
        new MockRequest({ view: "compact" }, { decisionId }) as unknown as express.Request,
        invalid as unknown as express.Response,
      );
      assert.equal(invalid.statusCode, 400);

      const missing = new MockResponse();
      await sendAiDecideDecision(
        gateway,
        new MockRequest({}, { decisionId: crypto.randomUUID() }) as unknown as express.Request,
        missing as unknown as express.Response,
      );
      assert.equal(missing.statusCode, 404);
    } finally {
      await gateway.close();
      service.dispose();
    }
  });

  it("serves the routing state of a session, and 404 for an unknown session", async () => {
    const { gateway, service } = aiDecideGateway();
    try {
      const routed = await gateway.inference(
        "openai-chat",
        { model: "ai-decide-auto", messages: [{ role: "user", content: "route this" }] },
        new Headers({ "x-dbx-tools-session-id": "route-session" }),
        new AbortController().signal,
      );
      await routed.text();

      const found = new MockResponse();
      const foundBody = bodyOf(found);
      await sendAiDecideSession(
        gateway,
        new MockRequest({}, { sessionId: "route-session" }) as unknown as express.Request,
        found as unknown as express.Response,
      );
      assert.equal(found.statusCode, 200);
      const session = AiDecideSessionRecordSchema.parse(JSON.parse(await foundBody));
      assert.equal(session.session, "route-session");
      assert.equal(session.decisions.length, 1);
      assert.ok(session.decisions[0]!.presented);
      assertNoMessages(session);

      const withMessages = new MockResponse();
      const withMessagesBody = bodyOf(withMessages);
      await sendAiDecideSession(
        gateway,
        new MockRequest(
          { messages: "true" },
          { sessionId: "route-session" },
        ) as unknown as express.Request,
        withMessages as unknown as express.Response,
      );
      assert.match(await withMessagesBody, /route this/);

      const summary = new MockResponse();
      const summaryBody = bodyOf(summary);
      await sendAiDecideSession(
        gateway,
        new MockRequest(
          { view: "summary" },
          { sessionId: "route-session" },
        ) as unknown as express.Request,
        summary as unknown as express.Response,
      );
      assert.equal(summary.statusCode, 200);
      const summarized = AiDecideSessionSummarySchema.parse(JSON.parse(await summaryBody));
      assert.equal(summarized.decisions.length, 1);
      assertNoPromptFields(summarized);

      const missing = new MockResponse();
      await sendAiDecideSession(
        gateway,
        new MockRequest({}, { sessionId: "unknown-session" }) as unknown as express.Request,
        missing as unknown as express.Response,
      );
      assert.equal(missing.statusCode, 404);
    } finally {
      await gateway.close();
      service.dispose();
    }
  });

  it("reports originating decision metadata before streaming and retains it on session reuse", async () => {
    let calls = 0;
    const { gateway, service } = aiDecideGateway(() => {
      calls += 1;
      return Promise.resolve({
        response: { answers: { selection: { type: "choice", choice: "choice_1" } } },
        metadata: { version: "2.0", model: "backend", usage: { output_tokens: 0 } },
      });
    });
    const stream = 'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: [DONE]\n\n';
    (gateway as unknown as { executor: { forward: () => Promise<Response> } }).executor.forward =
      () =>
        Promise.resolve(new Response(stream, { headers: { "content-type": "text/event-stream" } }));
    try {
      for (const source of ["router", "affinity"]) {
        const routed = await gateway.inference(
          "openai-chat",
          {
            model: "ai-decide-auto",
            stream: true,
            messages: [{ role: "user", content: "route this" }],
          },
          new Headers({ "x-dbx-tools-session-id": "stream-session" }),
          new AbortController().signal,
        );
        assert.equal(routed.headers.get("content-type"), "text/event-stream");
        assert.equal(routed.headers.get("x-dbx-tools-ai-decide-source"), source);
        assert.equal(routed.headers.get("x-dbx-tools-ai-decide-service"), "ai-decide-v2");
        assert.equal(routed.headers.get("x-dbx-tools-ai-decide-decision-model"), "backend");
        assert.equal(routed.headers.get("x-dbx-tools-ai-decide-input-tokens"), null);
        assert.equal(routed.headers.get("x-dbx-tools-ai-decide-output-tokens"), "0");
        assert.equal(routed.headers.get("x-dbx-tools-ai-decide-total-tokens"), null);
        assert.equal(await routed.text(), stream);
        const decisionId = routed.headers.get("x-dbx-tools-ai-decide-decision");
        assert.ok(decisionId);
        const found = new MockResponse();
        const foundBody = bodyOf(found);
        await sendAiDecideDecision(
          gateway,
          new MockRequest({}, { decisionId }) as unknown as express.Request,
          found as unknown as express.Response,
        );
        const decision = JSON.parse(await foundBody);
        assert.deepEqual(decision.usage, { outputTokens: 0 });
        assert.equal(decision.source, source);
        for (const name of [
          "service",
          "decision-model",
          "input-tokens",
          "output-tokens",
          "total-tokens",
        ]) {
          const header = `x-dbx-tools-ai-decide-${name}`;
          assert.equal(found.headerValue(header) ?? null, routed.headers.get(header));
        }
      }
      assert.equal(calls, 1);
    } finally {
      await gateway.close();
      service.dispose();
    }
  });

  it("omits unreported usage and identity headers, including on fail-open fallback", async () => {
    for (const failOpen of [false, true]) {
      const { gateway, service } = aiDecideGateway(() =>
        failOpen
          ? Promise.reject(new Error("Decision unavailable"))
          : Promise.resolve({
              response: { answers: { selection: { type: "choice", choice: "choice_1" } } },
              metadata: { version: "2.0" },
            }),
      );
      try {
        const routed = await gateway.inference(
          "openai-chat",
          { model: "ai-decide-auto", messages: [{ role: "user", content: "route this" }] },
          new Headers(),
          new AbortController().signal,
        );
        assert.equal(
          routed.headers.get("x-dbx-tools-ai-decide-service"),
          failOpen ? null : "ai-decide-v2",
        );
        for (const name of ["decision-model", "input-tokens", "output-tokens", "total-tokens"]) {
          assert.equal(routed.headers.get(`x-dbx-tools-ai-decide-${name}`), null);
        }
        await routed.text();
      } finally {
        await gateway.close();
        service.dispose();
      }
    }
  });

  it("answers 400 for an invalid upgrade request body", async () => {
    const { gateway, service } = aiDecideGateway();
    try {
      for (const body of [{ reason: "" }, { reason: "ok", extra: true }, {}]) {
        assert.throws(() => AiDecideUpgradeInputSchema.parse(body));
        const response = new MockResponse();
        await sendAiDecideUpgrade(
          gateway,
          new MockRequest({}, { sessionId: "route-session" }, body) as unknown as express.Request,
          response as unknown as express.Response,
        );
        assert.equal(response.statusCode, 400);
      }
    } finally {
      await gateway.close();
      service.dispose();
    }
  });

  it("answers 409 when the upgrade is rejected for a session without a measured stronger model", async () => {
    const { gateway, service } = aiDecideGateway();
    try {
      const routed = await gateway.inference(
        "openai-chat",
        { model: "ai-decide-auto", messages: [{ role: "user", content: "route this" }] },
        new Headers({ "x-dbx-tools-session-id": "route-session" }),
        new AbortController().signal,
      );
      await routed.text();

      const rejected = new MockResponse();
      const rejectedBody = bodyOf(rejected);
      await sendAiDecideUpgrade(
        gateway,
        new MockRequest(
          {},
          { sessionId: "route-session" },
          { reason: "needs planning" },
        ) as unknown as express.Request,
        rejected as unknown as express.Response,
      );
      assert.equal(rejected.statusCode, 409);
      assert.match(await rejectedBody, /No stronger measured route/);

      const unknown = new MockResponse();
      await sendAiDecideUpgrade(
        gateway,
        new MockRequest(
          {},
          { sessionId: "unknown-session" },
          { reason: "needs planning" },
        ) as unknown as express.Request,
        unknown as unknown as express.Response,
      );
      assert.equal(unknown.statusCode, 409);
    } finally {
      await gateway.close();
      service.dispose();
    }
  });
});

/** Gateway whose AI Decide router always picks the first offered model; upstream sends are stubbed. */
function aiDecideGateway(invoke?: AiDecideInvoker): {
  gateway: ModelGateway;
  service: AiDecideRouterService;
} {
  const service = new AiDecideRouterService(
    {},
    {
      invoke:
        invoke ??
        (() =>
          Promise.resolve({
            response: {
              answers: { selection: { type: "choice", choice: "choice_1", confidence: 1 } },
            },
            metadata: { version: "2.0" },
            model: "decision-backend",
            usage: { input_tokens: 0, output_tokens: 5 },
            error_message: null,
          })),
    },
  );
  const client = {
    async getHost() {
      return "https://primary.example";
    },
    async authenticate() {},
  } as unknown as WorkspaceFetchClient;
  const gateway = new ModelGateway(
    {
      aiDecideService: service,
      profiles: [
        {
          profile: "PRIMARY",
          workspace: "https://primary.example",
          identity: "primary-test",
          client,
        },
      ],
    },
    registry(["model-1", "model-2"].map(chatTarget)),
  );
  (gateway as unknown as { executor: { forward: () => Promise<Response> } }).executor.forward =
    () => Promise.resolve(Response.json({ choices: [] }));
  return { gateway, service };
}

/** Collect the text written to a mock response. */
function bodyOf(response: MockResponse): Promise<string> {
  const chunks: Buffer[] = [];
  response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  return new Promise((resolve) =>
    response.once("end", () => resolve(Buffer.concat(chunks).toString())),
  );
}

function registry(targets: ModelTarget[]): ModelRegistry {
  return {
    async list() {
      return targets;
    },
    async search() {
      return targets;
    },
    async resolve(query) {
      return query === undefined ? targets[0] : targets.find((target) => target.id === query);
    },
    async refresh() {},
  };
}

function terminalGateway(open: (signal: AbortSignal) => Promise<Response>): {
  gateway: ModelGateway;
  reports: ModelRequestTerminal[];
} {
  const reports: ModelRequestTerminal[] = [];
  const gateway = {
    async inference(...args: Parameters<ModelGateway["inference"]>): Promise<Response> {
      args[4]?.((report) => reports.push(ModelRequestTerminalSchema.parse(report)));
      return open(args[3]);
    },
  } as unknown as ModelGateway;
  return { gateway, reports };
}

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
      fallbackChain: ["gpt-code:model-1,model-2"],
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
  readonly headers: Record<string, string> = {};
  readonly method = "GET";
  readonly path = "/v1/models";

  constructor(
    readonly query: Readonly<Record<string, unknown>> = {},
    readonly params: Readonly<Record<string, string>> = {},
    readonly body: unknown = { model: "databricks-gpt-test", stream: true },
  ) {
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
  constructor() {
    super();
    Object.defineProperty(this, "writableNeedDrain", { value: true });
  }
}
