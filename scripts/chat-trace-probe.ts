#!/usr/bin/env bun
/**
 * Send repeated chat turns to a running demo on one thread, then print each
 * turn's span waterfall from a local Phoenix instance.
 *
 * Usage:
 *   bun scripts/chat-trace-probe.ts [--prompt "print hello"] [--turns 2]
 *     [--agent support] [--app http://127.0.0.1:8000]
 *     [--phoenix http://127.0.0.1:6006] [--project default]
 *     [--min-ms 50] [--trace <traceId>] [--server-follow-ups]
 *
 * Turns match the shipped chat UI by default: the body sends
 * `generateFollowUpSuggestions: false`, then starts the client suggestion
 * request when the visible answer settles. `visibleDone` reports that point,
 * while `terminalFinish` reports the real `finish`. The probe reads through
 * `[DONE]` so post-turn work stays visible.
 *
 * The demo must export OTLP to Phoenix (`OTEL_EXPORTER_OTLP_ENDPOINT`).
 * `--trace` skips sending and prints an existing trace.
 */

import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    prompt: { type: "string", default: "print hello" },
    turns: { type: "string", default: "2" },
    agent: { type: "string", default: "support" },
    app: { type: "string", default: "http://127.0.0.1:8000" },
    phoenix: { type: "string", default: "http://127.0.0.1:6006" },
    project: { type: "string", default: "default" },
    "min-ms": { type: "string", default: "50" },
    trace: { type: "string" },
    thread: { type: "string" },
    "server-follow-ups": { type: "boolean", default: false },
  },
});

/** Subset of the Phoenix span payload this script reads. */
interface PhoenixSpan {
  name: string;
  start_time: string;
  end_time: string;
  parent_id: string | null;
  context: { trace_id: string; span_id: string };
  status_code?: string;
  attributes?: Record<string, unknown>;
}

/** One streamed chat turn measured from the client side. */
interface TurnResult {
  turn: number;
  traceId: string | null;
  totalMs: number;
  firstByteMs: number;
  firstTextMs: number | null;
  visibleDoneMs: number | null;
  terminalFinishMs: number | null;
  suggestionStartedMs: number | null;
  suggestionFinishedMs: number | null;
  suggestionCount: number | null;
  suggestionError: string | null;
  suggestionSettled: Promise<void> | null;
  chunkTypes: Map<string, number>;
  chunkTimeline: string[];
}

const minMs = Number(args["min-ms"]);

async function sendTurn(turn: number, threadId: string): Promise<TurnResult> {
  const started = performance.now();
  const response = await fetch(`${args.app}/api/mastra/chat/${args.agent}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-mastra-thread-id": threadId },
    body: JSON.stringify({
      messages: [
        {
          id: `probe-${turn}-${Date.now()}`,
          role: "user",
          parts: [{ type: "text", text: args.prompt }],
        },
      ],
      ...(args["server-follow-ups"] ? {} : { generateFollowUpSuggestions: false }),
    }),
  });
  if (!response.ok || !response.body) {
    throw new Error(`turn ${turn}: HTTP ${response.status} ${await response.text()}`);
  }
  const result: TurnResult = {
    turn,
    traceId: null,
    totalMs: 0,
    firstByteMs: 0,
    firstTextMs: null,
    visibleDoneMs: null,
    terminalFinishMs: null,
    suggestionStartedMs: null,
    suggestionFinishedMs: null,
    suggestionCount: null,
    suggestionError: null,
    suggestionSettled: null,
    chunkTypes: new Map(),
    chunkTimeline: [],
  };
  const decoder = new TextDecoder();
  let buffer = "";
  let sawByte = false;
  let assistantText = "";
  const startClientSuggestions = (now: number): void => {
    if (args["server-follow-ups"] || result.suggestionSettled) return;
    result.suggestionStartedMs = now;
    result.suggestionSettled = (async () => {
      try {
        const suggestionResponse = await fetch(`${args.app}/api/mastra/suggestions/generate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            context: {
              "User message": args.prompt,
              "Assistant answer": assistantText,
            },
            maxSuggestions: 3,
            existingSuggestions: [args.prompt],
          }),
        });
        if (!suggestionResponse.ok) {
          throw new Error(`HTTP ${suggestionResponse.status} ${await suggestionResponse.text()}`);
        }
        const payload = (await suggestionResponse.json()) as { questions?: unknown };
        result.suggestionCount = Array.isArray(payload.questions) ? payload.questions.length : 0;
      } catch (error) {
        result.suggestionError = error instanceof Error ? error.message : String(error);
      } finally {
        result.suggestionFinishedMs = performance.now() - started;
      }
    })();
  };
  for await (const bytes of response.body) {
    const now = performance.now() - started;
    if (!sawByte) {
      result.firstByteMs = now;
      sawByte = true;
    }
    buffer += decoder.decode(bytes, { stream: true });
    let index: number;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      const frame = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const data = frame
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("");
      if (!data) continue;
      if (data === "[DONE]") {
        result.chunkTimeline.push(`${now.toFixed(0).padStart(6)}ms [DONE]`);
        continue;
      }
      try {
        const chunk = JSON.parse(data) as {
          type?: string;
          delta?: string;
          data?: { traceId?: string };
        };
        const type = chunk.type ?? "?";
        result.chunkTypes.set(type, (result.chunkTypes.get(type) ?? 0) + 1);
        if (type === "text-delta") {
          if (result.firstTextMs === null) result.firstTextMs = now;
          if (typeof chunk.delta === "string") assistantText += chunk.delta;
        }
        if (
          (type === "data-response-complete" || type === "finish" || type === "abort") &&
          result.visibleDoneMs === null
        ) {
          result.visibleDoneMs = now;
          startClientSuggestions(now);
        }
        if (type === "finish" && result.terminalFinishMs === null) {
          result.terminalFinishMs = now;
        }
        if (type === "data-mlflow-trace" && chunk.data?.traceId)
          result.traceId = chunk.data.traceId.replace(/^tr-/, "");
        const last = result.chunkTimeline.at(-1);
        if (!last?.endsWith(` ${type}`)) {
          result.chunkTimeline.push(`${now.toFixed(0).padStart(6)}ms ${type}`);
        }
      } catch {
        result.chunkTimeline.push(`${now.toFixed(0).padStart(6)}ms <unparsed>`);
      }
    }
  }
  result.totalMs = performance.now() - started;
  return result;
}

async function fetchSpans(sinceIso: string): Promise<PhoenixSpan[]> {
  const spans: PhoenixSpan[] = [];
  let cursor: string | undefined;
  do {
    const url = new URL(`${args.phoenix}/v1/projects/${args.project}/spans`);
    url.searchParams.set("limit", "1000");
    url.searchParams.set("start_time", sinceIso);
    if (cursor) url.searchParams.set("cursor", cursor);
    const page = (await (await fetch(url)).json()) as {
      data: PhoenixSpan[];
      next_cursor?: string | null;
    };
    spans.push(...page.data);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return spans;
}

function printWaterfall(spans: PhoenixSpan[], traceId: string): void {
  const inTrace = spans.filter((span) => span.context.trace_id === traceId);
  if (!inTrace.length) {
    console.log(`  (no spans in Phoenix for trace ${traceId})`);
    return;
  }
  const ids = new Set(inTrace.map((span) => span.context.span_id));
  const children = new Map<string | null, PhoenixSpan[]>();
  for (const span of inTrace) {
    const parent = span.parent_id && ids.has(span.parent_id) ? span.parent_id : null;
    children.set(parent, [...(children.get(parent) ?? []), span]);
  }
  const t0 = Math.min(...inTrace.map((span) => Date.parse(span.start_time)));
  const walk = (parent: string | null, depth: number): void => {
    const kids = (children.get(parent) ?? []).sort(
      (a, b) => Date.parse(a.start_time) - Date.parse(b.start_time),
    );
    for (const span of kids) {
      const start = Date.parse(span.start_time) - t0;
      const duration = Date.parse(span.end_time) - Date.parse(span.start_time);
      if (duration >= minMs || depth === 0) {
        const status = span.status_code === "ERROR" ? " ERROR" : "";
        console.log(
          `  +${String(start).padStart(6)}ms ${String(duration).padStart(6)}ms ${"  ".repeat(depth)}${span.name}${status}`,
        );
      }
      walk(span.context.span_id, depth + 1);
    }
  };
  walk(null, 0);
}

async function main(): Promise<void> {
  const since = new Date(Date.now() - 60_000).toISOString();
  if (args.trace) {
    printWaterfall(await fetchSpans(new Date(Date.now() - 86_400_000).toISOString()), args.trace);
    return;
  }
  const threadId = args.thread ?? `probe-${Date.now()}`;
  const results: TurnResult[] = [];
  for (let turn = 1; turn <= Number(args.turns); turn++) {
    results.push(await sendTurn(turn, threadId));
  }
  await Promise.all(results.map((result) => result.suggestionSettled));
  // Give the batch span processor time to flush to Phoenix.
  await Bun.sleep(6_000);
  const spans = await fetchSpans(since);
  console.log(`thread ${threadId} prompt ${JSON.stringify(args.prompt)}`);
  for (const result of results) {
    console.log(
      `\n== turn ${result.turn} total ${result.totalMs.toFixed(0)}ms firstByte ${result.firstByteMs.toFixed(0)}ms firstText ${result.firstTextMs?.toFixed(0) ?? "-"}ms visibleDone ${result.visibleDoneMs?.toFixed(0) ?? "-"}ms terminalFinish ${result.terminalFinishMs?.toFixed(0) ?? "-"}ms trace ${result.traceId ?? "?"}`,
    );
    console.log(
      `  suggestions start ${result.suggestionStartedMs?.toFixed(0) ?? "-"}ms finish ${result.suggestionFinishedMs?.toFixed(0) ?? "-"}ms count ${result.suggestionCount ?? "-"}${result.suggestionError ? ` error ${JSON.stringify(result.suggestionError)}` : ""}`,
    );
    console.log(
      `  chunks ${[...result.chunkTypes].map(([type, count]) => `${type}=${count}`).join(" ")}`,
    );
    console.log(result.chunkTimeline.map((line) => `  ${line}`).join("\n"));
    if (result.traceId) printWaterfall(spans, result.traceId);
  }
}

await main();
