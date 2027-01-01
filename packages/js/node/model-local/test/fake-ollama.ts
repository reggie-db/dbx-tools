/** In-memory Ollama API and machine, shared by the tests and their child processes. */
import type { Hardware, ModelMemory } from "../src/model-fit.ts";
import type { LocalModelHost } from "../src/ollama-host.ts";

export const GIB = 1024 ** 3;

export const HARDWARE: Hardware = {
  platform: "darwin",
  arch: "arm64",
  ramBytes: 32 * GIB,
  availableRamBytes: 24 * GIB,
  unifiedMemory: true,
  gpus: [],
};

export interface FakeState {
  running: boolean;
  /** An Ollama executable exists on this machine. */
  runtime: boolean;
  freeDiskBytes: number;
  readonly downloaded: Set<string>;
  readonly loaded: Set<string>;
  /** Models without a generate endpoint. */
  readonly embedding: Set<string>;
  /** Estimated accelerator bytes per model. */
  readonly memory: Map<string, number>;
  readonly pulls: string[];
  readonly requests: string[];
  installs: number;
  starts: number;
  stops: number;
  pullError?: string;
}

/** An Ollama server and registry answering the endpoints the package uses. */
export function fakeOllama(initial: Partial<FakeState> = {}) {
  const state: FakeState = {
    running: false,
    runtime: false,
    freeDiskBytes: 500 * GIB,
    downloaded: new Set(),
    loaded: new Set(),
    embedding: new Set(),
    memory: new Map(),
    pulls: [],
    requests: [],
    installs: 0,
    starts: 0,
    stops: 0,
    ...initial,
  };

  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    state.requests.push(url.pathname);
    if (url.pathname.startsWith("/v2/")) {
      return Response.json({ config: { size: 100 }, layers: [{ size: GIB }] });
    }
    if (!state.running) return Response.json({ error: "not running" }, { status: 503 });
    const body = (request.method === "POST" ? await request.json() : {}) as {
      model?: string;
      name?: string;
    };
    const model = body.model ?? body.name ?? "";
    switch (url.pathname) {
      case "/api/version":
        return Response.json({ version: "0.40.26" });
      case "/api/tags":
        return Response.json({ models: [...state.downloaded].map((name) => ({ name })) });
      case "/api/ps":
        return Response.json({ models: [...state.loaded].map((name) => ({ name })) });
      case "/api/show":
        return Response.json({
          capabilities: state.embedding.has(model) ? ["embedding"] : ["completion"],
        });
      case "/api/pull": {
        state.pulls.push(model);
        await new Promise((resolve) => setTimeout(resolve, 25));
        if (state.pullError) return new Response(`${JSON.stringify({ error: state.pullError })}\n`);
        state.downloaded.add(model);
        const lines = [{ status: "pulling layer", total: 10, completed: 5 }, { status: "success" }];
        return new Response(lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
      }
      case "/api/generate":
        if (state.embedding.has(model)) {
          return Response.json({ error: "does not support generate" }, { status: 400 });
        }
        state.loaded.delete(model);
        return Response.json({ done: true });
      case "/api/embed":
        state.loaded.delete(model);
        return Response.json({ embeddings: [] });
      default:
        return Response.json({ error: "not found" }, { status: 404 });
    }
  };

  const fetch = (async (input: string | URL | Request, init?: RequestInit) =>
    handle(
      input instanceof Request ? new Request(input, init) : new Request(String(input), init),
    )) as typeof globalThis.fetch;

  const timers: { run: () => void; delayMs: number; cancelled: boolean }[] = [];
  const environments: NodeJS.ProcessEnv[] = [];
  const host: LocalModelHost = {
    fetch,
    hardware: async () => HARDWARE,
    freeDiskBytes: async () => state.freeDiskBytes,
    findRuntime: async () => (state.runtime ? "/opt/fake/ollama" : undefined),
    runtimeDownloadBytes: () => 200 * 1_000 ** 2,
    installRuntime: async (_install, onProgress) => {
      state.installs += 1;
      state.runtime = true;
      onProgress?.({ name: "ollama", completed: 1, total: 2 });
      return "/opt/fake/ollama";
    },
    estimateMemory: async (model): Promise<ModelMemory> => ({
      gpuBytes: state.memory.get(model) ?? GIB,
      hostBytes: 0,
    }),
    startServer: (_executable, env) => {
      environments.push(env);
      state.starts += 1;
      state.running = true;
      return {
        stop: async () => {
          state.stops += 1;
          state.running = false;
        },
      };
    },
    setTimer: (run, delayMs) => {
      const timer = { run, delayMs, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  };

  return {
    state,
    host,
    handle,
    timers,
    environments,
    /** Run the newest pending idle timer and let its work finish. */
    async fireIdleTimer() {
      const timer = timers.filter((candidate) => !candidate.cancelled).at(-1);
      if (!timer) throw new Error("no pending timer");
      timer.cancelled = true;
      timer.run();
      await new Promise((resolve) => setTimeout(resolve, 10));
    },
  };
}

/** A listen address no other test uses, so cross-process locks do not collide. */
export function uniqueListen(): string {
  return `127.0.0.1:${20_000 + Math.floor(Math.random() * 40_000)}`;
}
