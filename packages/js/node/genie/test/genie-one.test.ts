import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { ApiError, createWorkspaceClient } from "@databricks/appkit";
import {
  GENIE_ONE_API_PATH,
  genieOneResponsePath,
  GenieOneEventSchema,
  GenieOneResponseSchema,
  type GenieOneResponse,
} from "@dbx-tools/shared-genie";

import { genieOneAvailable, genieOneChat, getGenieOneResponse } from "../src/genie-one.ts";

const host = "https://workspace.example.com";
const client = createWorkspaceClient({ host, token: "caller-token" });

async function collect(events: ReturnType<typeof genieOneChat>) {
  const result = [];
  for await (const event of events) result.push(event);
  return result;
}

function response(status: GenieOneResponse["status"] = "in_progress"): GenieOneResponse {
  return GenieOneResponseSchema.parse({
    id: "response-1",
    conversation_id: "conversation-1",
    status,
    output: [],
  });
}

function stream(events: unknown[]): Response {
  const bytes = new TextEncoder().encode(
    events
      .map(
        (event) =>
          `event: ${GenieOneEventSchema.parse(event).type}\ndata: ${JSON.stringify(event)}\n\n`,
      )
      .join("") + "data: [DONE]\n\n",
  );
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}

afterEach(() => mock.restoreAll());

describe("Genie One HTTP driver", () => {
  it("streams native events with current auth, citations, and complete replacement messages", async () => {
    const item = {
      type: "message",
      role: "assistant",
      phase: "commentary",
      content: [{ type: "output_text", text: "Reading café revenue", annotations: [] }],
    };
    const done = response("completed");
    done.output = [
      {
        ...GenieOneResponseSchema.parse({ ...done, output: [{ ...item, phase: "final_answer" }] })
          .output[0]!,
        content: [
          {
            type: "output_text",
            text: "Revenue [2]",
            annotations: [
              {
                type: "asset",
                title: "Sales",
                asset_type: "TABLE",
                identifier: "catalog.schema.sales",
                index: 2,
              },
            ],
          },
        ],
      },
    ];
    const events = [
      { type: "response.created", sequence_number: 0, response: response() },
      { type: "response.output_item.added", sequence_number: 1, output_index: 0, item },
      {
        type: "response.output_item.updated",
        sequence_number: 2,
        output_index: 0,
        item: {
          ...item,
          content: [{ type: "output_text", text: "Analyzing café revenue", annotations: [] }],
        },
      },
      { type: "response.completed", sequence_number: 3, response: done },
    ];
    const fetcher = mock.method(
      globalThis,
      "fetch",
      async (...[url, init]: Parameters<typeof fetch>) => {
        assert.equal(String(url), `${host}${GENIE_ONE_API_PATH}/responses`);
        assert.equal(init?.method, "POST");
        assert.equal(init?.redirect, "error");
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer caller-token");
        assert.deepEqual(JSON.parse(String(init?.body)), {
          input: "Revenue?",
          conversation_id: "conversation-1",
          warehouse_id: "warehouse-1",
          user_timezone: "America/New_York",
        });
        return stream(events);
      },
    );
    const actual = await collect(
      genieOneChat(client, {
        input: "Revenue?",
        conversation_id: "conversation-1",
        warehouse_id: "warehouse-1",
        user_timezone: "America/New_York",
      }),
    );
    assert.deepEqual(actual, events);
    assert.equal(fetcher.mock.callCount(), 1);
  });

  for (const status of ["completed", "failed", "incomplete", "in_progress"] as const) {
    it(`recovers a dropped stream with GET and preserves ${status}`, async () => {
      const stored = response(status);
      if (status === "failed") {
        stored.error = { type: "server_error", message: "Unavailable", retryable: false };
      }
      const methods: string[] = [];
      mock.method(globalThis, "fetch", async (...[url, init]: Parameters<typeof fetch>) => {
        methods.push(init?.method ?? "GET");
        if (init?.method === "POST") {
          return stream([{ type: "response.created", response: response() }]);
        }
        assert.equal(
          String(url),
          `${host}${genieOneResponsePath({ conversation_id: stored.conversation_id, response_id: stored.id })}`,
        );
        return Response.json(stored);
      });
      const events = await collect(genieOneChat(client, { input: "Revenue?" }));
      assert.deepEqual(events.at(-1)?.response, stored);
      assert.deepEqual(methods, ["POST", "GET"]);
    });
  }

  it("never retries an ambiguous POST failure or probes after an unaccepted stream", async () => {
    const fetcher = mock.method(
      globalThis,
      "fetch",
      async () => new Response("Unexpected error", { status: 502 }),
    );
    await assert.rejects(
      collect(genieOneChat(client, { input: "Revenue?" })),
      (error) => error instanceof ApiError && error.statusCode === 502,
    );
    assert.equal(fetcher.mock.callCount(), 1);
    fetcher.mock.mockImplementation(async () => stream([]));
    await assert.rejects(
      collect(genieOneChat(client, { input: "Revenue?" })),
      /before response.created/,
    );
    assert.equal(fetcher.mock.callCount(), 2);
  });

  it("closes the stream on early return without posting a cancel or another question", async () => {
    const signal = new AbortController();
    let cancelled = false;
    let requestSignal: AbortSignal | null | undefined;
    const fetcher = mock.method(
      globalThis,
      "fetch",
      async (...[_url, init]: Parameters<typeof fetch>) => {
        requestSignal = init?.signal;
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(
                  `data: ${JSON.stringify({ type: "response.created", response: response() })}\n\n`,
                ),
              );
            },
            cancel() {
              cancelled = true;
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        );
      },
    );
    const iterator = genieOneChat(client, { input: "Revenue?" }, signal.signal);
    assert.equal((await iterator.next()).value?.type, "response.created");
    await iterator.return(undefined);
    assert.equal(requestSignal?.aborted, true);
    assert.equal(cancelled, true);
    assert.equal(fetcher.mock.callCount(), 1);
  });

  it("honors aborts and validates requests and origins before sending credentials", async () => {
    const fetcher = mock.method(globalThis, "fetch", async () => {
      throw new Error("No network expected");
    });
    const controller = new AbortController();
    controller.abort(new Error("Stopped"));
    await assert.rejects(
      collect(genieOneChat(client, { input: "Revenue?" }, controller.signal)),
      /Stopped/,
    );
    await assert.rejects(collect(genieOneChat(client, { input: " " })));
    for (const badHost of ["http://workspace.example.com", "https://workspace.example.com/other"]) {
      const badClient = createWorkspaceClient({ host: badHost, token: "not-sent" });
      await assert.rejects(
        collect(genieOneChat(badClient, { input: "Revenue?" })),
        /HTTPS workspace origin/,
      );
    }
    await assert.rejects(
      getGenieOneResponse(client, { conversation_id: "../other", response_id: "id" }),
    );
    assert.equal(fetcher.mock.callCount(), 0);
  });

  it("probes only conversation metadata and distinguishes unavailable from transient errors", async () => {
    let status = 200;
    mock.method(globalThis, "fetch", async (...[url, init]: Parameters<typeof fetch>) => {
      assert.equal(String(url), `${host}${GENIE_ONE_API_PATH}/conversations?page_size=1`);
      assert.equal(init?.body, undefined);
      assert.notEqual(init?.method, "POST");
      return Response.json({ conversations: [] }, { status });
    });
    assert.equal(await genieOneAvailable(client), true);
    for (status of [403, 404]) assert.equal(await genieOneAvailable(client), false);
    for (status of [401, 429, 500]) await assert.rejects(genieOneAvailable(client), ApiError);
  });
});
