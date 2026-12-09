import assert from "node:assert/strict";
import { it, mock } from "node:test";
import type { UIMessage } from "ai";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import {
  useActivityTiming,
  type ActivityTimingObservation,
} from "../src/react/_activity-timing.ts";
import { AssistantActivity } from "../src/react/assistant-activity.tsx";
import { ChatView } from "../src/react/chat-view.tsx";
import type { ToolEvent } from "../src/react/types.ts";

it("uses one shared tick only while timed elapsed fields are mounted, freezing on parent termination", async () => {
  const browser = new Window({ url: "https://example.test" });
  const names = [
    "window",
    "document",
    "Element",
    "ResizeObserver",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "IS_REACT_ACT_ENVIRONMENT",
  ];
  const originals = names.map((name) => ({
    name,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, name),
  }));
  for (const name of names) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : Reflect.get(browser, name),
    });
  }
  let now = 0;
  mock.timers.enable({ apis: ["setInterval"] });
  const intervals = mock.method(globalThis, "setInterval");
  const cleared = mock.method(globalThis, "clearInterval");
  mock.method(performance, "now", () => now);
  const epoch = Date.parse("2026-12-09T12:00:00.000Z");
  mock.method(Date, "now", () => epoch + now);
  const container = document.createElement("div");
  const root = createRoot(container);
  function Probe({
    observations,
    active,
    visible,
  }: {
    observations: ActivityTimingObservation[];
    active: boolean;
    visible: boolean;
  }) {
    const timing = useActivityTiming(observations, active);
    return createElement(
      "div",
      {},
      visible
        ? observations.map((item) =>
            createElement("span", { key: item.id }, timing.elapsed(item.id)),
          )
        : null,
    );
  }
  const render = async (observations: ActivityTimingObservation[], active = true, visible = true) =>
    act(async () => root.render(createElement(Probe, { observations, active, visible })));
  const running = [
    { id: "a", running: true, execution: true },
    { id: "b", running: true, execution: true },
  ];
  try {
    await render([]);
    now = 100;
    await render(running);
    assert.equal(intervals.mock.callCount(), 1);
    now = 3100;
    await act(async () => mock.timers.tick(1000));
    assert.equal(container.textContent, "3.0s3.0s");
    await render(running, true, false);
    assert.equal(cleared.mock.callCount(), 1);
    now = 4100;
    await render(running, false);
    assert.equal(container.textContent, "4.0s4.0s");
    now = 9100;
    await act(async () => mock.timers.tick(1000));
    assert.equal(container.textContent, "4.0s4.0s");
    assert.equal(intervals.mock.callCount(), 1);

    const queued: ToolEvent = {
      id: "native-tool",
      toolName: "ask_genie",
      status: "running",
      progress: [
        {
          type: "tool_status",
          status: "running",
          message: "Queued",
          presentation: { kind: "genie", phase: "before" },
        },
      ],
    };
    const renderActivity = async (event: ToolEvent, active = true) =>
      act(async () =>
        root.render(
          createElement(AssistantActivity, {
            items: [{ type: "tool", key: event.id, event }],
            status: active ? "running" : "complete",
            presentation: "expanded",
          }),
        ),
      );
    await renderActivity(queued);
    assert.equal(intervals.mock.callCount(), 1);
    now = 10_000;
    const started: ToolEvent = {
      ...queued,
      progress: [...queued.progress!, { type: "started", spaceId: "space", content: "Orders?" }],
    };
    await renderActivity(started);
    assert.equal(intervals.mock.callCount(), 2);
    now = 12_000;
    await act(async () => mock.timers.tick(1000));
    assert.equal(container.querySelector('[data-slot="activity-time"]')?.textContent, "2.0s");
    await renderActivity(started, false);
    assert.equal(cleared.mock.callCount(), 2);
    now = 15_000;
    await act(async () => mock.timers.tick(1000));
    assert.equal(container.querySelector('[data-slot="activity-time"]')?.textContent, "2.0s");

    const messages: UIMessage[] = [
      { id: "user", role: "user", parts: [{ type: "text", text: "Orders?" }] },
      {
        id: "first-segment",
        role: "assistant",
        metadata: {
          createdAt: "2026-12-09T12:00:19.000Z",
          completedAt: "2026-12-09T12:00:20.000Z",
        },
        parts: [
          {
            type: "tool-search",
            toolCallId: "search",
            state: "output-available",
            input: {},
            output: {},
          },
        ],
      },
      {
        id: "second-segment",
        role: "assistant",
        metadata: { createdAt: "2026-12-09T12:00:19.000Z" },
        parts: [{ type: "tool-fetch", toolCallId: "fetch", state: "input-available", input: {} }],
      },
    ];
    const renderTurn = async (active = true) =>
      act(async () =>
        root.render(
          createElement(ChatView, {
            messages,
            status: active ? "streaming" : "ready",
            sendMessage: () => undefined,
          }),
        ),
      );
    now = 20_000;
    await renderTurn();
    assert.equal(container.querySelector('[data-slot="activity-time"]')?.textContent, "1.0s");
    now = 22_000;
    await act(async () => mock.timers.tick(1000));
    assert.equal(container.querySelector('[data-slot="activity-time"]')?.textContent, "3.0s");
    messages[2] = {
      ...messages[2]!,
      metadata: {
        createdAt: "2026-12-09T12:00:19.000Z",
        completedAt: "2026-12-09T12:00:22.000Z",
      },
    };
    await renderTurn(false);
    now = 30_000;
    await act(async () => mock.timers.tick(1000));
    assert.equal(container.querySelector('[data-slot="activity-time"]')?.textContent, "3.0s");
  } finally {
    await act(async () => root.unmount());
    mock.restoreAll();
    mock.timers.reset();
    await browser.happyDOM.close();
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
