import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  LAKEBOX_ROUTES,
  type LakeboxMetricsResponse,
  type LakeboxMetricsSnapshot,
  type LakeboxService,
  type LakeboxSummary,
} from "@dbx-tools/shared-lakebox";
import { Window } from "happy-dom";
import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LakeboxClient } from "../src/react/client.ts";
import { LakeboxPanel } from "../src/react/lakebox-panel.tsx";
import { useLakebox, useLakeboxMetrics } from "../src/react/use-lakebox.ts";

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<Value>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const service: LakeboxService = {
  name: "terminal",
  kind: "terminal",
  state: "ready",
  port: 8080,
  route: true,
  path: "/lakebox/user/terminal/",
  openUrl: "/lakebox/user/terminal/",
};

function summary(name: string): LakeboxSummary {
  return {
    name,
    supported: true,
    auto: true,
    status: "running",
    user: {
      hash: "user",
      name: "user",
      uid: 1000,
      home: "/home/user",
      routePrefix: "/lakebox/user",
    },
    services: [service],
    servicesStale: false,
    canStart: false,
    canStop: true,
  };
}

function sample(usedPercent: number): LakeboxMetricsSnapshot {
  return {
    at: "2026-12-06T00:00:00.000Z",
    cpu: { cores: 2, usedPercent, load1: 0 },
    memory: { totalBytes: 1000, usedBytes: 100 },
    storage: { totalBytes: 1000, usedBytes: 100 },
    network: { rxBytesPerSecond: 0, txBytesPerSecond: 0 },
  };
}

let browser: Window;
const roots: Root[] = [];
const originalGlobals = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"].map((name) => ({
  name,
  descriptor: Object.getOwnPropertyDescriptor(globalThis, name),
}));

beforeEach(() => {
  browser = new Window({ url: "https://example.test" });
  Object.defineProperties(globalThis, {
    window: { configurable: true, writable: true, value: browser },
    document: { configurable: true, writable: true, value: browser.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, writable: true, value: true },
  });
});

afterEach(async () => {
  await act(async () => {
    for (const root of roots.splice(0)) root.unmount();
  });
  await browser.happyDOM.close();
  for (const { name, descriptor } of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function mountHook<Value>(hook: (...args: Required<Parameters<typeof useLakebox>>) => Value) {
  let current!: Value;
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  function Probe({ args }: { args: Required<Parameters<typeof useLakebox>> }) {
    current = hook(...args);
    return null;
  }
  return {
    get current() {
      return current;
    },
    async render(client: LakeboxClient, enabled = true, strict = false) {
      await act(async () => {
        const probe = createElement(Probe, { args: [client, enabled] });
        root.render(strict ? createElement(StrictMode, {}, probe) : probe);
      });
    },
    async unmount() {
      await act(async () => root.unmount());
      roots.splice(roots.indexOf(root), 1);
    },
  };
}

describe("LakeboxPanel", () => {
  it("replaces a failed load with Retry and reports a failed service log", async () => {
    const original = globalThis.fetch;
    let available = false;
    globalThis.fetch = new Proxy(original, {
      apply: async (_target, _receiver, [input]: Parameters<typeof original>) =>
        available && String(input).endsWith(LAKEBOX_ROUTES.status)
          ? Response.json(summary("box"))
          : Response.json({ error: "Unavailable" }, { status: 503 }),
    });
    const container = document.createElement("div");
    const root = createRoot(container);
    roots.push(root);
    try {
      await act(async () => root.render(createElement(LakeboxPanel)));
      assert.match(container.textContent ?? "", /Unavailable/);
      assert.doesNotMatch(container.textContent ?? "", /Loading/);
      const retry = [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "Retry",
      );
      assert.ok(retry);
      available = true;
      await act(async () => retry.click());
      const show = container.querySelector<HTMLButtonElement>('[aria-label="Show terminal log"]');
      assert.ok(show);
      await act(async () => show.click());
      assert.match(
        container.querySelector('[role="alert"]')?.textContent ?? "",
        /Could not load the latest log/,
      );
      assert.doesNotMatch(container.textContent ?? "", /Loading log/);
      assert.equal(container.querySelector('[aria-label="Copy terminal log"]'), null);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("useLakebox", () => {
  it("aborts replaced status requests and ignores their late results", async () => {
    const oldStatus = deferred<LakeboxSummary>();
    const nextStatus = deferred<LakeboxSummary>();
    let oldSignal: AbortSignal | undefined;
    const oldClient = Object.assign(new LakeboxClient(), {
      status: (signal?: AbortSignal) => {
        oldSignal = signal;
        return oldStatus.promise;
      },
    });
    const nextClient = Object.assign(new LakeboxClient(), { status: () => nextStatus.promise });
    const hook = mountHook(useLakebox);
    await hook.render(oldClient);
    await hook.render(nextClient);
    assert.equal(oldSignal?.aborted, true);
    await act(async () => oldStatus.resolve(summary("old")));
    assert.equal(Boolean(hook.current.summary), false);
    assert.equal(hook.current.loading, true);
    await act(async () => nextStatus.resolve(summary("next")));
    assert.equal(hook.current.summary?.name, "next");
    assert.equal(hook.current.loading, false);
  });

  it("ignores errors from replaced status requests", async () => {
    const oldStatus = deferred<LakeboxSummary>();
    const oldClient = Object.assign(new LakeboxClient(), { status: () => oldStatus.promise });
    const nextClient = Object.assign(new LakeboxClient(), {
      status: async () => summary("next"),
    });
    const hook = mountHook(useLakebox);
    await hook.render(oldClient);
    await hook.render(nextClient);
    await act(async () => oldStatus.reject(new Error("old failure")));
    assert.equal(hook.current.summary?.name, "next");
    assert.equal(hook.current.error, undefined);
  });

  it("aborts status on disable and unmount and skips disabled actions", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    let starts = 0;
    const client = Object.assign(new LakeboxClient(), {
      status: (signal?: AbortSignal) => {
        signals.push(signal);
        return deferred<LakeboxSummary>().promise;
      },
      start: async () => {
        starts++;
        return summary("unexpected");
      },
    });
    const hook = mountHook(useLakebox);
    await hook.render(client);
    await hook.render(client, false);
    assert.equal(signals[0]?.aborted, true);
    assert.equal(hook.current.loading, false);
    await act(async () => {
      await hook.current.refresh();
      await hook.current.start();
    });
    assert.equal(signals.length, 1);
    assert.equal(starts, 0);
    await hook.render(client);
    await hook.unmount();
    assert.equal(signals[1]?.aborted, true);
  });

  for (const action of ["start", "stop"] as const) {
    it(`ignores late ${action} completion after switching clients`, async () => {
      const result = deferred<LakeboxSummary>();
      let oldRequests = 0;
      const oldClient = Object.assign(new LakeboxClient(), {
        status: async () => {
          oldRequests++;
          return summary("old");
        },
        [action]: () => result.promise,
      });
      const nextClient = Object.assign(new LakeboxClient(), {
        status: async () => summary("next"),
      });
      const hook = mountHook(useLakebox);
      await hook.render(oldClient);
      let operation!: Promise<void>;
      await act(async () => {
        operation = hook.current[action]();
      });
      assert.equal(hook.current.busy.has(`lakebox:${action}`), true);
      await hook.render(nextClient);
      await act(async () => {
        result.resolve(summary("obsolete"));
        await operation;
      });
      assert.equal(hook.current.summary?.name, "next");
      assert.equal(hook.current.busy.size, 0);
      assert.equal(oldRequests, 1);
    });
  }

  it("does not clear a new client's busy action or surface an old action error", async () => {
    const oldStart = deferred<LakeboxSummary>();
    const nextStart = deferred<LakeboxSummary>();
    const oldClient = Object.assign(new LakeboxClient(), {
      status: async () => summary("old"),
      start: () => oldStart.promise,
    });
    const nextClient = Object.assign(new LakeboxClient(), {
      status: async () => summary("next"),
      start: () => nextStart.promise,
    });
    const hook = mountHook(useLakebox);
    await hook.render(oldClient);
    let oldOperation!: Promise<void>;
    let nextOperation!: Promise<void>;
    await act(async () => {
      oldOperation = hook.current.start();
    });
    await hook.render(nextClient);
    await act(async () => {
      nextOperation = hook.current.start();
    });
    await act(async () => {
      oldStart.reject(new Error("old action failed"));
      await oldOperation;
    });
    assert.equal(hook.current.busy.has("lakebox:start"), true);
    assert.equal(hook.current.error, undefined);
    await act(async () => {
      nextStart.resolve(summary("next"));
      await nextOperation;
    });
  });

  for (const action of ["startService", "stopService", "open"] as const) {
    it(`ignores late ${action} service updates and browser opens`, async () => {
      const result = deferred<LakeboxService>();
      const opened: unknown[] = [];
      Object.defineProperty(window, "open", { value: (...args: unknown[]) => opened.push(args) });
      const oldClient = Object.assign(new LakeboxClient(), {
        status: async () => summary("old"),
        startService: () => result.promise,
        stopService: () => result.promise,
      });
      const nextClient = Object.assign(new LakeboxClient(), {
        status: async () => summary("next"),
      });
      const hook = mountHook(useLakebox);
      await hook.render(oldClient);
      let operation!: Promise<void>;
      await act(async () => {
        operation =
          action === "open"
            ? hook.current.open({ ...service, state: "stopped" })
            : hook.current[action](service.name);
      });
      await hook.render(nextClient);
      await act(async () => {
        result.resolve({
          ...service,
          state: action === "open" ? "ready" : "error",
          openUrl: "/obsolete",
        });
        await operation;
      });
      assert.equal(hook.current.summary?.services[0]?.state, "ready");
      assert.equal(hook.current.error, undefined);
      assert.equal(opened.length, 0);
    });
  }

  it("keeps the current request alive after StrictMode effect replay", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const client = Object.assign(new LakeboxClient(), {
      status: async (signal?: AbortSignal) => {
        signals.push(signal);
        return summary("current");
      },
    });
    const hook = mountHook(useLakebox);
    await hook.render(client, true, true);
    assert.equal(signals.length, 2);
    assert.equal(signals[0]?.aborted, true);
    assert.equal(signals[1]?.aborted, false);
    assert.equal(hook.current.summary?.name, "current");
  });
});

describe("useLakeboxMetrics", () => {
  it("clears old metrics on client changes and ignores late aborted stream data", async () => {
    const late = deferred<LakeboxMetricsResponse>();
    let oldSignal: AbortSignal | undefined;
    const oldClient = Object.assign(new LakeboxClient(), {
      async *metricsStream(signal?: AbortSignal) {
        oldSignal = signal;
        yield { status: "running", series: [sample(10)] } satisfies LakeboxMetricsResponse;
        yield await late.promise;
      },
    });
    const nextClient = Object.assign(new LakeboxClient(), {
      async *metricsStream() {
        yield { status: "running", series: [sample(20)] } satisfies LakeboxMetricsResponse;
      },
    });
    const hook = mountHook(useLakeboxMetrics);
    await hook.render(oldClient);
    assert.equal(hook.current[0]?.cpu.usedPercent, 10);
    await hook.render(nextClient);
    assert.equal(oldSignal?.aborted, true);
    await act(async () => late.resolve({ status: "running", series: [sample(99)] }));
    assert.deepEqual(
      hook.current.map((entry) => entry.cpu.usedPercent),
      [20],
    );
  });

  it("clears metrics and aborts streams on disable and unmount", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const client = Object.assign(new LakeboxClient(), {
      async *metricsStream(signal?: AbortSignal) {
        signals.push(signal);
        yield { status: "running", series: [sample(10)] } satisfies LakeboxMetricsResponse;
      },
    });
    const hook = mountHook(useLakeboxMetrics);
    await hook.render(client);
    assert.equal(hook.current.length, 1);
    await hook.render(client, false);
    assert.equal(signals[0]?.aborted, true);
    assert.deepEqual(hook.current, []);
    await hook.render(client);
    await hook.unmount();
    assert.equal(signals[1]?.aborted, true);
  });

  it("retains only the most recent sixty samples", async () => {
    const client = Object.assign(new LakeboxClient(), {
      async *metricsStream() {
        yield {
          status: "running",
          series: Array.from({ length: 70 }, (_, index) => sample(index)),
        } satisfies LakeboxMetricsResponse;
      },
    });
    const hook = mountHook(useLakeboxMetrics);
    await hook.render(client);
    assert.equal(hook.current.length, 60);
    assert.equal(hook.current[0]?.cpu.usedPercent, 10);
    assert.equal(hook.current[59]?.cpu.usedPercent, 69);
  });
});
