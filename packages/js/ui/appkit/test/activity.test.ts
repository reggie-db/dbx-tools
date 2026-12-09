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
  for (const presentation of ["expanded"] as const) {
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
      assert.equal(running.filter((icon) => icon.includes('data-spinning="true"')).length, 2);
      for (const icon of running.filter((icon) => icon.includes('data-spinning="true"'))) {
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
            getChildren: (): ActivityItem[] => [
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
    assert.match(html, />Fetch/);
    assert.doesNotMatch(html, />Events</);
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

  for (const presentation of ["compact", "expanded"] as const) {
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

  it("retains row headers and lazy payloads for singleton operations", () => {
    let mounts = 0;
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "query",
            kind: "call",
            title: "Run query",
            status: "complete",
            renderDetails: () => {
              mounts++;
              return "Query result";
            },
          },
        ],
        status: "complete",
        label: "Run query",
        presentation: "expanded",
      }),
    );
    assert.match(html, /data-slot="activity-row"/);
    assert.match(html, /Expand all activity details/);
    assert.equal(mounts, 0);
  });

  it("keeps nested row headers without eagerly mounting single-child payloads", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "group",
            kind: "call",
            title: "Research",
            status: "complete",
            defaultOpen: true,
            children: [
              {
                id: "step",
                kind: "call",
                title: "Read page",
                status: "complete",
                renderDetails: () => "Official page content",
              },
            ],
          },
        ],
        status: "complete",
        label: "Research",
        presentation: "expanded",
      }),
    );
    assert.match(html, />Read page</);
    assert.doesNotMatch(html, /Official page content/);
    assert.equal((html.match(/data-slot="activity-row"/g) ?? []).length, 2);
  });

  it("retains thought and call order in the same recursive list", () => {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "thought",
            kind: "thought",
            title: "Thinking",
            status: "running",
            defaultOpen: true,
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
        label: "Activity",
        presentation: "expanded",
      }),
    );
    assert.match(html, /Compare official sources/);
    assert.ok(html.indexOf('data-kind="thought"') < html.indexOf('data-kind="call"'));
    assert.doesNotMatch(html, /Calls and events|Private payload/);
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

it("retains semantic icons, timer accessibility, and native error precedence", () => {
  for (const status of ["running", "pending", "complete", "error"] as const) {
    const html = renderToStaticMarkup(
      createElement(Activity, {
        items: [
          {
            id: "semantic",
            kind: "call",
            title: "Operation",
            status,
            icon: createElement("span", { "data-semantic": true }, "Icon"),
            elapsed: "3s",
          },
        ],
        status,
        label: "Operation",
        presentation: "expanded",
      }),
    );
    // A terminal error replaces the supplied icon rather than looking successful.
    assert.equal(html.includes('data-semantic="true"'), status !== "error");
    assert.equal(html.includes('data-pulsing="true"'), status === "running");
  }
  const html = renderToStaticMarkup(
    createElement(Activity, {
      items: [
        {
          id: "timed",
          kind: "call",
          title: "Call",
          status: "running",
          elapsed: "3s",
          renderDetails: () => "Details",
        },
      ],
      status: "running",
      label: "Activity",
      presentation: "expanded",
    }),
  );
  assert.match(html, /data-slot="activity-time" aria-hidden="true">3s/);
  assert.doesNotMatch(html.match(/role="status"[^]*?<\/span>/)?.[0] ?? "", /3s/);
});

it("keeps a root total separate from row clocks and renders raw inspection quietly", () => {
  const html = renderToStaticMarkup(
    createElement(Activity, {
      items: [
        {
          id: "genie",
          kind: "call",
          title: "Ask Genie",
          status: "running",
          elapsed: "2s",
          defaultOpen: true,
          children: [
            {
              id: "raw",
              kind: "event",
              title: "Raw request / response",
              status: "complete",
              tone: "secondary",
              renderDetails: () => "Payload",
            },
          ],
        },
      ],
      status: "running",
      label: "Activity",
      headline: "Running query",
      elapsed: "5s",
      presentation: "expanded",
    }),
  );
  assert.match(html, /data-slot="activity-label"[^>]*>Activity/);
  assert.match(html, /data-slot="activity-time" aria-hidden="true">5s/);
  assert.match(html, /data-tone="secondary"/);
  assert.doesNotMatch(html.match(/role="status"[^]*?<\/span>/)?.[0] ?? "", /5s/);
});
