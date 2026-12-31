/**
 * Scripted Databricks model endpoints: replies in each wire format, and a fetch
 * that records what the gateway sent.
 *
 * @module
 */

type Json = Record<string, unknown>;
/** Events up to the end of the last text or call, and those that finish the reply. */
type ReplyEvents = readonly [output: readonly Json[], closing: readonly (Json | string)[]];

/** Wire format of a model endpoint, known from its path. */
export type UpstreamWire = "chat" | "responses" | "anthropic";

/** What the scripted model answers. */
export interface UpstreamReply {
  readonly text?: string;
  readonly calls?: readonly { readonly id: string; readonly name: string; readonly input: Json }[];
  /** Stop within the last text or call, as when the endpoint ends its reply early. */
  readonly truncated?: boolean;
}

/** One request an endpoint received. */
export interface UpstreamRequest {
  readonly host: string;
  readonly path: string;
  readonly wire: UpstreamWire;
  readonly body: Json;
}

/** Every scripted reply uses 11 input tokens, 2 of them cached, and 4 output tokens. */
const INPUT_TOKENS = 11;
const CACHED_TOKENS = 2;
const OUTPUT_TOKENS = 4;

/** Build a fetch that records each request and answers it, by default with the text `ok`. */
export function scriptedUpstream(
  respond: (request: UpstreamRequest) => Response | Promise<Response> = ({ wire }) =>
    upstreamResponse(wire, { text: "ok" }),
): { readonly sent: UpstreamRequest[]; readonly fetch: typeof globalThis.fetch } {
  const sent: UpstreamRequest[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request =
      input instanceof Request ? new Request(input, init) : new Request(String(input), init);
    const { host, pathname: path } = new URL(request.url);
    const received = { host, path, wire: wireOf(path), body: (await request.json()) as Json };
    sent.push(received);
    return respond(received);
  };
  return { sent, fetch: Object.assign(fetch, { preconnect: globalThis.fetch.preconnect }) };
}

/** A streamed reply. The AI SDK always streams, whatever the client asked for. */
export function upstreamResponse(wire: UpstreamWire, reply: UpstreamReply): Response {
  const [output, closing] = replyEvents(wire, reply);
  return eventResponse(reply.truncated ? output : [...output, ...closing]);
}

/** A streamed reply made of `events`. */
export function eventResponse(events: readonly (Json | string)[]): Response {
  return new Response(eventText(events), { headers: { "content-type": "text/event-stream" } });
}

/** A reply that stays open after its output. `cancelled` settles when its reader gives up. */
export function openUpstreamResponse(
  wire: UpstreamWire,
  reply: UpstreamReply,
): { readonly response: Response; readonly cancelled: Promise<void> } {
  const { promise: cancelled, resolve } = Promise.withResolvers<void>();
  const body = new ReadableStream<Uint8Array>({
    start: (controller) =>
      controller.enqueue(new TextEncoder().encode(eventText(replyEvents(wire, reply)[0]))),
    cancel: () => resolve(),
  });
  return {
    response: new Response(body, { headers: { "content-type": "text/event-stream" } }),
    cancelled,
  };
}

function wireOf(path: string): UpstreamWire {
  if (path.endsWith("/messages")) return "anthropic";
  return path.endsWith("responses") ? "responses" : "chat";
}

function replyEvents(wire: UpstreamWire, reply: UpstreamReply): ReplyEvents {
  if (wire === "chat") return chatEvents(reply);
  return wire === "responses" ? responsesEvents(reply) : anthropicEvents(reply);
}

function chatEvents({ text, calls = [] }: UpstreamReply): ReplyEvents {
  const chunk = (delta: Json, finishReason: string | null = null) => ({
    id: "chatcmpl-1",
    object: "chat.completion.chunk",
    created: 1,
    model: "upstream",
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  });
  return [
    [
      ...(text ? [chunk({ role: "assistant", content: text })] : []),
      ...calls.map(({ id, name, input }, index) =>
        chunk({
          tool_calls: [
            { index, id, type: "function", function: { name, arguments: JSON.stringify(input) } },
          ],
        }),
      ),
    ],
    [
      {
        ...chunk({}, calls.length > 0 ? "tool_calls" : "stop"),
        usage: {
          prompt_tokens: INPUT_TOKENS,
          prompt_tokens_details: { cached_tokens: CACHED_TOKENS },
          completion_tokens: OUTPUT_TOKENS,
          total_tokens: INPUT_TOKENS + OUTPUT_TOKENS,
        },
      },
      "[DONE]",
    ],
  ];
}

function responsesEvents({ text, calls = [] }: UpstreamReply): ReplyEvents {
  const items = [
    ...(text
      ? [
          {
            id: "msg_1",
            type: "message",
            role: "assistant",
            content: [{ type: "output_text", text, annotations: [] }],
          },
        ]
      : []),
    ...calls.map(({ id, name, input }) => ({
      id: `fc_${id}`,
      type: "function_call",
      call_id: id,
      name,
      arguments: JSON.stringify(input),
    })),
  ].map((item) => ({ ...item, status: "completed" }));
  const output = items.flatMap((item, index) => {
    const at = { item_id: item.id, output_index: index };
    const empty = "content" in item ? { content: [] } : { arguments: "" };
    return [
      {
        type: "response.output_item.added",
        output_index: index,
        item: { ...item, ...empty, status: "in_progress" },
      },
      "content" in item
        ? { type: "response.output_text.delta", ...at, content_index: 0, delta: text }
        : { type: "response.function_call_arguments.delta", ...at, delta: item.arguments },
      { type: "response.output_item.done", output_index: index, item },
    ];
  });
  const response = { id: "resp_1", object: "response", created_at: 1, model: "upstream" };
  return [
    [
      { type: "response.created", response: { ...response, status: "in_progress", output: [] } },
      ...output.slice(0, -1),
    ],
    [
      ...output.slice(-1),
      {
        type: "response.completed",
        response: {
          ...response,
          status: "completed",
          output: items,
          usage: {
            input_tokens: INPUT_TOKENS,
            input_tokens_details: { cached_tokens: CACHED_TOKENS },
            output_tokens: OUTPUT_TOKENS,
            output_tokens_details: { reasoning_tokens: 0 },
            total_tokens: INPUT_TOKENS + OUTPUT_TOKENS,
          },
        },
      },
    ],
  ];
}

function anthropicEvents({ text, calls = [] }: UpstreamReply): ReplyEvents {
  const blocks = [
    ...(text
      ? [{ start: { type: "text", text: "" }, delta: { type: "text_delta", text } as Json }]
      : []),
    ...calls.map(({ id, name, input }) => ({
      start: { type: "tool_use", id, name, input: {} },
      delta: { type: "input_json_delta", partial_json: JSON.stringify(input) } as Json,
    })),
  ];
  const output = blocks.flatMap(({ start, delta }, index) => [
    { type: "content_block_start", index, content_block: start },
    { type: "content_block_delta", index, delta },
    { type: "content_block_stop", index },
  ]);
  return [
    [
      {
        type: "message_start",
        message: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "upstream",
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: {
            input_tokens: INPUT_TOKENS - CACHED_TOKENS,
            cache_read_input_tokens: CACHED_TOKENS,
            cache_creation_input_tokens: 0,
            output_tokens: 1,
          },
        },
      },
      ...output.slice(0, -1),
    ],
    [
      ...output.slice(-1),
      {
        type: "message_delta",
        delta: { stop_reason: calls.length > 0 ? "tool_use" : "end_turn", stop_sequence: null },
        usage: { output_tokens: OUTPUT_TOKENS },
      },
      { type: "message_stop" },
    ],
  ];
}

function eventText(events: readonly (Json | string)[]): string {
  return events
    .map((event) => {
      if (typeof event === "string") return `data: ${event}\n\n`;
      const name = typeof event.type === "string" ? `event: ${event.type}\n` : "";
      return `${name}data: ${JSON.stringify(event)}\n\n`;
    })
    .join("");
}
