#!/usr/bin/env bun
/**
 * Send repeated chat turns to a running demo on one thread, then print each
 * turn's span waterfall from a local Phoenix instance.
 *
 * Usage:
 *   bun scripts/chat-trace-probe.ts [--prompt "print hello"]... [--turns 2]
 *     [--agent support] [--app http://127.0.0.1:8000]
 *     [--phoenix http://127.0.0.1:6006] [--project default]
 *     [--min-ms 50] [--trace <traceId>] [--server-follow-ups]
 *     [--request-context '{"page":"unknown","route":"/"}']...
 *
 * Turns match the shipped chat UI by default: the body sends
 * `generateFollowUpSuggestions: false`, then starts the client suggestion
 * request when the visible answer settles. `visibleDone` reports that point,
 * while `terminalFinish` reports the real `finish`. The probe reads through
 * `[DONE]` so post-turn work stays visible.
 *
 * Repeat `--prompt` to send a different message on each turn, in order; the
 * turn count then defaults to the number of prompts. A turn that has not ended
 * within `--turn-timeout` seconds is aborted and reported with its last chunks,
 * so a hung stream shows where it stopped. Repeat `--header "Name: value"` to
 * add request headers, such as a bearer token for a deployed app.
 * Repeat `--request-context` to merge JSON objects into the chat body in
 * command-line order. Later values replace earlier values at the top level.
 *
 * `--reconnect-after <chunk-type>` drops the chat stream on the first chunk of
 * that type in each turn, then re-attaches through the durable run-observe
 * route exactly as the chat UI does after a disconnect. The timeline marks the
 * switch with `<reconnected>`.
 *
 * The demo must export OTLP to Phoenix (`OTEL_EXPORTER_OTLP_ENDPOINT`).
 * `--trace` skips sending and prints an existing trace.
 *
 * `--replay-run <runId> --thread <threadId> --output <path>` instead fetches a
 * saved run's native event snapshot directly from the API and writes JSON.
 * It sends no model request, does not query Phoenix, and opens no browser.
 */

import { parseArgs } from "node:util";
import {
  agentChatRoutePath,
  MASTRA_ROUTES,
  THREAD_ID_HEADER,
  TURN_REPLAY_PART_TYPE,
  TurnReplayPartDataSchema,
} from "@dbx-tools/shared-mastra";
import { parseJsonEventStream, uiMessageChunkSchema, type UIMessageChunk } from "ai";
import { parseRequestContext } from "./chat-trace-probe-options.ts";

const { values: args } = parseArgs({
  options: {
    prompt: { type: "string", multiple: true, default: ["print hello"] },
    turns: { type: "string" },
    "turn-timeout": { type: "string", default: "180" },
    header: { type: "string", multiple: true, default: [] },
    "reconnect-after": { type: "string" },
    agent: { type: "string", default: "support" },
    app: { type: "string", default: "http://127.0.0.1:8000" },
    phoenix: { type: "string", default: "http://127.0.0.1:6006" },
    project: { type: "string", default: "default" },
    "min-ms": { type: "string", default: "50" },
    trace: { type: "string" },
    thread: { type: "string" },
    "replay-run": { type: "string" },
    output: { type: "string" },
    "server-follow-ups": { type: "boolean", default: false },
    "request-context": { type: "string", multiple: true, default: [] },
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
  prompt: string;
  timedOut: boolean;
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
const prompts = args.prompt;
const turnTimeoutMs = Number(args["turn-timeout"]) * 1000;
const requestContext = parseRequestContext(args["request-context"]);

/** Extra request headers parsed from repeated `--header "Name: value"` flags. */
const extraHeaders = Object.fromEntries(
  args.header.map((header) => {
    const separator = header.indexOf(":");
    if (separator <= 0) throw new Error(`--header must look like "Name: value": ${header}`);
    return [header.slice(0, separator).trim(), header.slice(separator + 1).trim()];
  }),
);

/** Prompt sent on a one-based turn, cycling through the supplied prompts. */
const promptForTurn = (turn: number): string => prompts[(turn - 1) % prompts.length]!;

async function sendTurn(turn: number, threadId: string): Promise<TurnResult> {
  const prompt = promptForTurn(turn);
  const started = performance.now();
  const timeout = AbortSignal.timeout(turnTimeoutMs);
  const runId = crypto.randomUUID();
  const chatHeaders = {
    ...extraHeaders,
    "content-type": "application/json",
    "x-mastra-thread-id": threadId,
  };
  const initial = new AbortController();
  const response = await fetch(`${args.app}/api/mastra/chat/${args.agent}`, {
    method: "POST",
    signal: AbortSignal.any([timeout, initial.signal]),
    headers: chatHeaders,
    body: JSON.stringify({
      runId,
      messages: [
        {
          id: `probe-${turn}-${Date.now()}`,
          role: "user",
          parts: [{ type: "text", text: prompt }],
        },
      ],
      ...(requestContext ? { requestContext } : {}),
      ...(args["server-follow-ups"] ? {} : { generateFollowUpSuggestions: false }),
    }),
  });
  if (!response.ok || !response.body) {
    throw new Error(`turn ${turn}: HTTP ${response.status} ${await response.text()}`);
  }
  const result: TurnResult = {
    turn,
    prompt,
    timedOut: false,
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
          headers: { ...extraHeaders, "content-type": "application/json" },
          body: JSON.stringify({
            context: {
              "User message": prompt,
              "Assistant answer": assistantText,
            },
            maxSuggestions: 3,
            existingSuggestions: [prompt],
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
  let reconnected = false;
  try {
    await readFrames(response.body);
    if (reconnected) {
      const observed = await fetch(`${args.app}/api/mastra/chat/${args.agent}/runs/${runId}`, {
        signal: timeout,
        headers: chatHeaders,
      });
      result.chunkTimeline.push(
        `${(performance.now() - started).toFixed(0).padStart(6)}ms <reconnected HTTP ${observed.status}>`,
      );
      if (!observed.ok || !observed.body) {
        throw new Error(`turn ${turn}: observe HTTP ${observed.status} ${await observed.text()}`);
      }
      buffer = "";
      await readFrames(observed.body);
    }
  } catch (error) {
    if (!timeout.aborted) throw error;
    result.timedOut = true;
    result.chunkTimeline.push(
      `${(performance.now() - started).toFixed(0).padStart(6)}ms <timed out after ${turnTimeoutMs}ms>`,
    );
  }
  result.totalMs = performance.now() - started;
  return result;

  async function readFrames(body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    while (true) {
      let next: Awaited<ReturnType<typeof reader.read>>;
      try {
        next = await reader.read();
      } catch (error) {
        if (reconnected && initial.signal.aborted && !timeout.aborted) return;
        throw error;
      }
      if (next.done) return;
      const bytes = next.value;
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
          if (type === "data-mlflow-trace" && chunk.data?.traceId) {
            result.traceId = chunk.data.traceId.replace(/^tr-/, "");
          }
          const last = result.chunkTimeline.at(-1);
          if (!last?.endsWith(` ${type}`)) {
            result.chunkTimeline.push(`${now.toFixed(0).padStart(6)}ms ${type}`);
          }
          if (!reconnected && type === args["reconnect-after"]) {
            reconnected = true;
            result.chunkTimeline.push(`${now.toFixed(0).padStart(6)}ms <disconnecting>`);
            initial.abort();
            await reader.cancel().catch(() => undefined);
            return;
          }
        } catch {
          result.chunkTimeline.push(`${now.toFixed(0).padStart(6)}ms <unparsed>`);
        }
      }
    }
  }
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
  if (args["replay-run"]) {
    if (!args.thread || !args.output) {
      throw new Error("--replay-run requires --thread and --output");
    }
    const runId = args["replay-run"];
    const url = new URL(
      `/api/mastra${agentChatRoutePath(args.agent, MASTRA_ROUTES.runs, runId)}`,
      args.app,
    );
    url.searchParams.set("snapshot", "1");
    const response = await fetch(url, {
      headers: { ...extraHeaders, [THREAD_ID_HEADER]: args.thread },
      signal: AbortSignal.timeout(turnTimeoutMs),
    });
    if (!response.ok || !response.body) {
      throw new Error(`replay HTTP ${response.status}: ${await response.text()}`);
    }
    const events: UIMessageChunk[] = [];
    for await (const parsed of parseJsonEventStream({
      stream: response.body,
      schema: uiMessageChunkSchema,
    })) {
      if (!parsed.success) throw parsed.error;
      events.push(parsed.value);
    }
    const marker = events.findLast((event) => event.type === TURN_REPLAY_PART_TYPE);
    const replay = TurnReplayPartDataSchema.parse(
      marker && "data" in marker ? marker.data : undefined,
    );
    if (
      !events.some(
        (event) => event.type !== TURN_REPLAY_PART_TYPE && event.type !== "data-stream-heartbeat",
      )
    ) {
      throw new Error("Replay contains no events; it may have expired.");
    }
    await Bun.write(
      args.output,
      `${JSON.stringify({ runId, threadId: args.thread, replay, events }, null, 2)}\n`,
    );
    console.log(
      `Saved ${events.length} events to ${args.output} (${replay.complete ? "complete" : `incomplete: ${replay.reason ?? "unknown"}`}).`,
    );
    return;
  }
  const since = new Date(Date.now() - 60_000).toISOString();
  if (args.trace) {
    printWaterfall(await fetchSpans(new Date(Date.now() - 86_400_000).toISOString()), args.trace);
    return;
  }
  const threadId = args.thread ?? `probe-${Date.now()}`;
  const results: TurnResult[] = [];
  const turns = Number(args.turns ?? Math.max(2, prompts.length));
  for (let turn = 1; turn <= turns; turn++) {
    const result = await sendTurn(turn, threadId);
    results.push(result);
    if (result.timedOut) break;
  }
  await Promise.all(results.map((result) => result.suggestionSettled));
  // Give the batch span processor time to flush to Phoenix.
  await Bun.sleep(6_000);
  const spans = await fetchSpans(since);
  console.log(`thread ${threadId}`);
  for (const result of results) {
    console.log(
      `\n== turn ${result.turn}${result.timedOut ? " TIMED OUT" : ""} prompt ${JSON.stringify(result.prompt)} total ${result.totalMs.toFixed(0)}ms firstByte ${result.firstByteMs.toFixed(0)}ms firstText ${result.firstTextMs?.toFixed(0) ?? "-"}ms visibleDone ${result.visibleDoneMs?.toFixed(0) ?? "-"}ms terminalFinish ${result.terminalFinishMs?.toFixed(0) ?? "-"}ms trace ${result.traceId ?? "?"}`,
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
