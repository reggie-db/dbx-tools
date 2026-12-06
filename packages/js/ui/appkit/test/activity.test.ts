import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Activity, type ActivityItem } from "../src/react/activity.tsx";

const events = (count: number): ActivityItem[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `event-${index}`,
    kind: "event",
    title: `Event ${index}`,
    status: "complete",
  }));

describe("Activity", () => {
  it("keeps compact payloads and rows unmounted", () => {
    let renders = 0;
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "search",
            kind: "call",
            title: "Search",
            status: "running",
            renderDetails: () => {
              renders += 1;
              return "Payload";
            },
            children: events(1_000),
          },
        ],
        label: "Searching sources",
        status: "running",
        eventCount: 1_000,
      }),
    );
    assert.equal(renders, 0);
    assert.match(html, /Searching sources/);
    assert.match(html, /1000 events/);
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /Event 999/);
  });

  it("opens the expanded timeline but bounds large histories", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: events(1_000),
        label: "Finished",
        status: "complete",
        presentation: "expanded",
      }),
    );
    assert.match(html, /Show 40 earlier/);
    assert.match(html, /Event 960/);
    assert.match(html, /Event 999/);
    assert.doesNotMatch(html, />Event 959</);
    assert.equal((html.match(/data-slot="activity-item"/g) ?? []).length, 40);
    assert.doesNotMatch(html, /<button[^>]*data-slot="activity-summary"/);
  });

  it("shows progress only for a known total", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: events(2),
        status: "running",
        label: "Reading sources",
        progress: { completed: 2, total: 5, label: "Stages complete" },
      }),
    );
    assert.match(html, /2 of 5/);
    assert.match(html, /<progress[^>]*value="2"[^>]*max="5"/);
  });

  it("omits singleton counts and keeps the latest headline in the summary", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "search",
            kind: "call",
            title: "Search",
            status: "running",
            headline: "Found official sources",
          },
        ],
        status: "running",
        label: "Searching",
        eventCount: 1,
      }),
    );
    assert.match(html, /data-slot="activity-headline"[^>]*>Found official sources/);
    assert.doesNotMatch(html, /1 step|1 event/);
  });

  it("keeps child errors reviewable without failing the running root", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "step",
            kind: "call",
            title: "Fetch",
            status: "running",
            children: [
              { id: "warning", kind: "event", title: "Page unavailable", status: "warning" },
              { id: "error", kind: "event", title: "Image could not decode", status: "error" },
            ],
          },
        ],
        label: "Continuing research",
        status: "running",
      }),
    );
    assert.match(html, /data-slot="activity"[^>]*data-status="running"/);
    assert.match(html, /2 issues · continuing/);
    assert.doesNotMatch(html, /role="alert"/);
  });

  it("shows fatal errors outside collapsed details", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: events(1),
        status: "error",
        label: "Run failed",
        error: "Could not save result",
      }),
    );
    assert.match(html, /role="alert">Could not save result/);
    assert.match(html, /aria-expanded="false"/);
  });

  it("separates thoughts from calls while preserving full reasoning on demand", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "thought",
            kind: "thought",
            title: "Thoughts",
            status: "complete",
            renderDetails: () => "Compare official sources.",
          },
          {
            id: "call",
            kind: "call",
            title: "Web search",
            status: "running",
            renderDetails: () => "Private payload",
          },
        ],
        status: "running",
        label: "Web search",
        presentation: "separate",
      }),
    );
    assert.match(html, /aria-label="Thoughts"/);
    assert.match(html, /aria-label="Calls and events"/);
    assert.match(html, /Compare official sources/);
    assert.doesNotMatch(html, /Private payload/);
  });

  it("omits inactive empty activity", () => {
    assert.equal(
      renderToStaticMarkup(
        createElement(Activity, {
          items: [],
          status: "complete",
          label: "Activity",
        }),
      ),
      "",
    );
  });
});
