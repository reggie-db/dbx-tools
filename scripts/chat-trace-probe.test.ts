/** Exercise replay probing through HTTP without a model, Phoenix, or browser. */
import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  agentChatRoutePath,
  MASTRA_ROUTES,
  THREAD_ID_HEADER,
  TURN_REPLAY_PART_TYPE,
} from "@dbx-tools/shared-mastra";
import type { UIMessageChunk } from "ai";

async function probeReplay(response: Response) {
  const directory = await mkdtemp(join(tmpdir(), "chat-replay-probe-"));
  const output = join(directory, "events.json");
  const requests: { method: string; url: URL; thread: string | null; auth: string | null }[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      requests.push({
        method: request.method,
        url: new URL(request.url),
        thread: request.headers.get(THREAD_ID_HEADER),
        auth: request.headers.get("x-probe-auth"),
      });
      return response;
    },
  });
  try {
    const child = Bun.spawn(
      [
        process.execPath,
        fileURLToPath(new URL("./chat-trace-probe.ts", import.meta.url)),
        "--app",
        server.url.origin,
        "--agent",
        "support",
        "--thread",
        "thread-probe",
        "--replay-run",
        "run-probe",
        "--output",
        output,
        "--header",
        "x-probe-auth: fixture",
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    let saved: unknown;
    try {
      saved = JSON.parse(await readFile(output, "utf8"));
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    assert.equal(requests.length, 1, "replay must not start a model or contact Phoenix");
    const request = requests[0]!;
    assert.equal(request.method, "GET");
    assert.equal(
      request.url.pathname,
      `/api/mastra${agentChatRoutePath("support", MASTRA_ROUTES.runs, "run-probe")}`,
    );
    assert.equal(request.url.search, "?snapshot=1");
    assert.equal(request.thread, "thread-probe");
    assert.equal(request.auth, "fixture");
    return { exitCode, stdout, stderr, saved };
  } finally {
    await server.stop(true);
    await rm(directory, { recursive: true, force: true });
  }
}

function replayResponse(events: UIMessageChunk[]): Response {
  return new Response(
    [...events.map((event) => `data: ${JSON.stringify(event)}\n\n`), "data: [DONE]\n\n"].join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
}

describe("chat trace probe replay", () => {
  it("writes native events and explicit completeness using only the snapshot endpoint", async () => {
    const events: UIMessageChunk[] = [
      { type: "start", messageId: "answer" },
      { type: "finish", finishReason: "stop" },
      { type: TURN_REPLAY_PART_TYPE, data: { complete: true } },
    ];
    const result = await probeReplay(replayResponse(events));
    assert.equal(result.exitCode, 0, result.stderr);
    assert.deepEqual(result.saved, {
      runId: "run-probe",
      threadId: "thread-probe",
      replay: { complete: true },
      events,
    });
    assert.match(result.stdout, /Saved 3 events.*complete/);
  });

  it("preserves incomplete replay rather than calling it complete", async () => {
    const result = await probeReplay(
      replayResponse([
        { type: "start", messageId: "answer" },
        { type: TURN_REPLAY_PART_TYPE, data: { complete: false, reason: "suspended" } },
      ]),
    );
    assert.equal(result.exitCode, 0, result.stderr);
    assert.match(result.stdout, /incomplete: suspended/);
  });

  it("reports the HTTP gate and does not write a success artifact", async () => {
    const result = await probeReplay(
      new Response("Run does not belong to caller", { status: 403 }),
    );
    assert.notEqual(result.exitCode, 0);
    assert.match(result.stderr, /replay HTTP 403: Run does not belong to caller/);
    assert.equal(result.saved, undefined);
  });

  it("rejects expired replay containing only the completeness marker", async () => {
    const result = await probeReplay(
      replayResponse([
        { type: TURN_REPLAY_PART_TYPE, data: { complete: false, reason: "unavailable" } },
      ]),
    );
    assert.notEqual(result.exitCode, 0);
    assert.match(result.stderr, /Replay contains no events/);
    assert.equal(result.saved, undefined);
  });

  it("rejects replay without native completeness metadata", async () => {
    const result = await probeReplay(replayResponse([{ type: "finish", finishReason: "stop" }]));
    assert.notEqual(result.exitCode, 0);
    assert.equal(result.saved, undefined);
  });
});
