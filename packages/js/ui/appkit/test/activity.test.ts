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
  for (const presentation of ["expanded", "separate"] as const) {
    it(`animates running children and leaves queued children static in ${presentation} activity`, () => {
      const html = renderToStaticMarkup(
        createElement(Activity, {
          items: [
            {
              id: "search",
              kind: "call",
              title: "Search",
              status: "running",
              children: [
                { id: "fetch", kind: "call", title: "Fetch", status: "running" },
                { id: "queued", kind: "call", title: "Queued", status: "pending" },
              ],
            },
            { id: "read", kind: "call", title: "Read", status: "running" },
            { id: "done", kind: "call", title: "Done", status: "complete" },
          ],
          label: "Search",
          status: "running",
          presentation,
        }),
      );
      const icons = html.match(/<svg\b[^>]*data-slot="activity-icon"[^>]*>/g) ?? [];
      const running = icons.filter((icon) => icon.includes('data-status="running"'));
      assert.equal(running.length, 3);
      for (const icon of running) {
        assert.match(icon, /lucide-loader-circle/);
        assert.match(icon, /data-spinning="true"/);
      }
      for (const icon of icons.filter((icon) => !running.includes(icon))) {
        assert.doesNotMatch(icon, /data-spinning|lucide-loader-circle/);
      }
      assert.doesNotMatch(html, />Queued</);
    });
  }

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

  it("defers large child logs and counts nested issues without mounting rows", () => {
    let enumerations = 0;
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "call",
            kind: "call",
            title: "Fetch",
            status: "running",
            getChildren: () => {
              enumerations += 1;
              return events(50_000);
            },
            issueCount: 2,
          },
        ],
        status: "running",
        label: "Fetching",
        presentation: "compact",
      }),
    );
    assert.equal(enumerations, 0);
    assert.match(html, /2 issues · continuing/);
    assert.doesNotMatch(html, /Event 49999/);
  });

  it("does not eagerly open a deferred child event log in an expanded activity", () => {
    let enumerations = 0;
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "call",
            kind: "call",
            title: "Fetch",
            status: "complete",
            getChildren: () => [
              {
                id: "log",
                kind: "event",
                title: "Events",
                status: "complete",
                getChildren: () => {
                  enumerations += 1;
                  return events(100_000);
                },
              },
            ],
          },
        ],
        status: "complete",
        label: "Fetch",
        presentation: "expanded",
      }),
    );
    assert.equal(enumerations, 0);
    assert.match(html, />Events/);
    assert.doesNotMatch(html, /Event 99999/);
  });

  it("shows continuous progress only for a known total", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: events(2),
        status: "running",
        label: "Reading sources",
        progress: { completed: 2, total: 5, label: "Stages complete" },
        presentation: "expanded",
      }),
    );
    assert.match(html, /2 of 5/);
    assert.match(html, /<progress[^>]*value="2"[^>]*max="5"/);
  });

  it("shows discrete stages as horizontal blocks", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: events(3),
        status: "running",
        label: "Building brand",
        progress: { completed: 3, total: 5, label: "Stages complete", kind: "stages" },
        presentation: "expanded",
      }),
    );
    assert.match(html, /3 of 5/);
    assert.match(html, /data-slot="activity-stage-blocks"/);
    assert.equal((html.match(/data-complete="true"/g) ?? []).length, 3);
    assert.doesNotMatch(html, /<progress/);
  });

  it("keeps progress and issue controls inside the compact disclosure", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [{ id: "source", kind: "call", title: "Read source", status: "warning" }],
        status: "complete",
        label: "Build process",
        progress: { completed: 2, total: 5, label: "Stages complete" },
      }),
    );
    assert.match(html, /1 issue/);
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /data-slot="activity-progress"|data-slot="activity-issues"/);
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

  it("does not carry an earlier headline into a newer activity without one", () => {
    const items: ActivityItem[] = [
      {
        id: "skills",
        kind: "event",
        title: "Discovering skills",
        status: "complete",
        headline: "Workspace skills ready",
      },
      { id: "query", kind: "call", title: "Ask Genie", status: "running" },
    ];
    const html = renderToStaticMarkup(
      createElement(Activity, { items, status: "running", label: "Ask Genie" }),
    );
    assert.doesNotMatch(html, /Workspace skills ready|data-slot="activity-headline"/);
  });

  it("shows the latest event title rather than searching older headlines", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "skills",
            kind: "event",
            title: "Discovering skills",
            status: "complete",
            headline: "Workspace skills ready",
          },
          { id: "read", kind: "event", title: "Reading sources", status: "complete" },
        ],
        status: "complete",
        label: "Activity",
      }),
    );
    assert.match(html, /data-slot="activity-headline"[^>]*>Reading sources/);
    assert.doesNotMatch(html, /Workspace skills ready/);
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
    assert.doesNotMatch(html, /data-slot="activity-chevron"/);
  });

  for (const presentation of ["compact", "expanded", "separate"] as const) {
    it(`does not add a one-row disclosure for a lone ${presentation} status`, () => {
      const html = renderToStaticMarkup(
        createElement(Activity, {
          items: [
            {
              id: "skills",
              kind: "event",
              title: "Discovering skills",
              status: "running",
              headline: "Loading available workspace skills",
            },
          ],
          status: "running",
          label: "Discovering skills",
          presentation,
        }),
      );
      assert.equal((html.match(/data-spinning="true"/g) ?? []).length, 1);
      assert.doesNotMatch(
        html,
        /data-slot="activity-row"|data-slot="activity-chevron"|data-slot="activity-viewport"/,
      );
      assert.match(html, /Loading available workspace skills/);
    });
  }

  it("opens a sole operation directly to its payload rather than a second disclosure", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "query",
            kind: "call",
            title: "Run query",
            status: "complete",
            renderDetails: () => "Query result",
          },
        ],
        status: "complete",
        label: "Run query",
        presentation: "expanded",
      }),
    );
    assert.match(html, /Query result/);
    assert.doesNotMatch(html, /data-slot="activity-row"/);
  });

  it("skips intermediate single-child groups on the way to the details", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "group",
            kind: "call",
            title: "Research",
            status: "complete",
            children: [
              {
                id: "step",
                kind: "call",
                title: "Read page",
                status: "complete",
                children: [
                  {
                    id: "result",
                    kind: "event",
                    title: "Read page",
                    status: "complete",
                    renderDetails: () => "Official page content",
                  },
                ],
              },
            ],
          },
        ],
        status: "complete",
        label: "Research",
        presentation: "expanded",
      }),
    );
    assert.match(html, /Official page content/);
    assert.doesNotMatch(html, /data-slot="activity-row"/);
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
