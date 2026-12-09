import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Activity, createShikiPlugin, highlightToHtml } from "@dbx-tools/ui/react";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import {
  boundedToolPayload,
  genieActivityItems,
  isEmptyToolObject,
  ToolCallDetails,
  toolActivityItem,
  formatRawToolPayload,
  humanizeToolName,
  progressEventLabel,
  structuredToolPayload,
  toolInputPresentation,
  toolOutputPresentation,
  webSearchProgressGroups,
  webSearchQueryLabel,
  webSearchResultLabel,
} from "../src/react/tool-pill.tsx";

describe("tool activity adapter", () => {
  it("uses live status labels and does not invent an expansion for empty calls", () => {
    const item = toolActivityItem({ id: "tool-1", toolName: "ask_genie", status: "running" });
    assert.equal(item.title, "Ask Genie");
    assert.equal(item.status, "running");
    assert.equal(item.renderDetails, undefined);
    assert.equal(item.children, undefined);
  });

  it("preserves question context and every native progress event", () => {
    const progress = Array.from({ length: 100 }, (_, index) => ({
      type: "tool_status" as const,
      status: "running",
      message: `Search ${index}`,
    }));
    const item = toolActivityItem({
      id: "tool-1",
      toolName: "ask_genie",
      status: "running",
      input: { question: "What changed?" },
      progress: [{ type: "started", spaceId: "space-1", content: "What changed?" }, ...progress],
    });
    assert.equal(item.title, "Search 99");
    assert.equal(item.headline, "Search 99");
    assert.equal(item.description, "What changed?");
    assert.equal(item.children, undefined);
    assert.equal(item.getChildren?.()[0]?.getChildren?.().length, 101);
  });

  it("keeps failed call status and lazy full payload details", () => {
    const item = toolActivityItem({
      id: "tool-1",
      toolName: "fetch_page",
      status: "error",
      output: { error: "Page unavailable" },
    });
    assert.equal(item.status, "error");
    assert.equal(typeof item.renderDetails, "function");
  });
});

describe("bounded tool display", () => {
  it("uses producer-authored event text for labels, bounded for long text", () => {
    assert.equal(
      progressEventLabel({
        type: "tool_status",
        status: "running",
        message: "Reading the deck",
      }),
      "Reading the deck",
    );
    assert.equal(
      progressEventLabel({ type: "started", spaceId: "x", content: "a".repeat(1_000) }).length,
      120,
    );
    assert.equal(progressEventLabel({ type: "rows", space_id: "x", row_count: 7 }), "Rows");
  });

  it("bounds nested objects and strings before constructing a record table", () => {
    const data = {
      rows: Array.from({ length: 10_000 }, (_, i) => ({ index: i, payload: "x".repeat(20_000) })),
    };
    const preview = boundedToolPayload(data);
    assert.equal(preview.truncated, true);
    assert.ok(JSON.stringify(preview.value).length < 20_000);
    assert.deepEqual(data.rows.at(-1), { index: 9_999, payload: "x".repeat(20_000) });
  });

  it("does not construct event rows before the event log is opened", () => {
    const item = toolActivityItem({
      id: "large",
      toolName: "web_search",
      status: "done",
      progress: Array.from({ length: 100_000 }, (_, index) => ({
        type: "tool_status" as const,
        status: "result",
        message: `Result ${index}`,
      })),
    });
    const log = item.getChildren?.()[0];
    assert.equal(log?.meta, "100000");
    assert.equal(log?.children, undefined);
    assert.equal(log?.getChildren?.().length, 100_000);
  });
});

describe("raw tool payload formatting", () => {
  it("preserves complete request and response values", () => {
    const payload = {
      query: "all stores",
      rows: Array.from({ length: 1_000 }, (_, index) => ({
        index,
        value: `row-${index}`,
      })),
    };

    const formatted = formatRawToolPayload(payload);

    assert.deepEqual(JSON.parse(formatted), payload);
    assert.match(formatted, /"row-999"/);
  });

  it("preserves string payloads verbatim", () => {
    const payload = "x".repeat(50_000);

    assert.equal(formatRawToolPayload(payload), payload);
  });

  it("detects object payloads and complete JSON strings for table rendering", () => {
    const nested = { rows: [{ store: { id: 1 } }] };

    assert.equal(structuredToolPayload(nested), nested);
    assert.deepEqual(structuredToolPayload(JSON.stringify(nested)), nested);
    assert.deepEqual(structuredToolPayload(JSON.stringify(JSON.stringify(nested))), nested);
    assert.deepEqual(structuredToolPayload(JSON.stringify(JSON.stringify([nested]))), [nested]);
    assert.equal(structuredToolPayload("not json"), undefined);
    assert.equal(structuredToolPayload("{ incomplete"), undefined);
    assert.equal(structuredToolPayload(JSON.stringify("{ incomplete")), undefined);
  });

  it("highlights formatted payloads with the JSON grammar", async () => {
    const payload = formatRawToolPayload({ request: true, count: 3 });
    const html = await highlightToHtml(payload, "json");

    assert.match(html, /<span style="--sdm-c:/);
    assert.match(html, /--shiki-dark:/);
    assert.match(html, /request/);
    assert.match(html, /count/);
  });

  it("highlights plaintext output fences", async () => {
    const output = "779a65e7023cd2e7";
    const plugin = createShikiPlugin();
    const result = await new Promise<NonNullable<ReturnType<typeof plugin.highlight>>>(
      (resolve) => {
        const immediate = plugin.highlight(
          {
            code: output,
            language: "text",
            themes: ["github-light-high-contrast", "github-dark-high-contrast"],
          },
          resolve,
        );
        if (immediate) resolve(immediate);
      },
    );

    assert.equal(plugin.supportsLanguage("text"), true);
    assert.deepEqual(plugin.getThemes(), [
      "github-light-high-contrast",
      "github-dark-high-contrast",
    ]);
    assert.match(result.rootStyle || "", /--shiki-dark:#/);
    assert.equal(
      result.tokens
        .flat()
        .map((token) => token.content)
        .join(""),
      output,
    );
  });
});

describe("tool request source formatting", () => {
  it("extracts Code Mode TypeScript without escaped request JSON", () => {
    assert.deepEqual(
      toolInputPresentation("execute_typescript", {
        code: "const files = await external_mastra_workspace_list_files({ path: '.' });\nreturn files;",
      }),
      {
        label: "Code",
        language: "typescript",
        source:
          "const files = await external_mastra_workspace_list_files({ path: '.' });\nreturn files;",
      },
    );
  });

  it("extracts workspace commands as shell source", () => {
    assert.deepEqual(
      toolInputPresentation("mastra_workspace_execute_command", {
        command: "bun test packages/js/ui/mastra/test/tool-pill.test.ts",
        timeout: 30,
      }),
      {
        label: "Command",
        language: "bash",
        source: "bun test packages/js/ui/mastra/test/tool-pill.test.ts",
      },
    );
  });

  it("keeps generic tool requests on the raw payload path", () => {
    assert.equal(toolInputPresentation("read_url", { url: "https://example.com" }), undefined);
  });

  it("extracts Code Mode results into a separate output panel", () => {
    assert.deepEqual(
      toolOutputPresentation("execute_typescript", {
        success: true,
        result: [
          { path: "alpha.txt", characters: 5 },
          { path: "bravo.txt", characters: 6 },
        ],
        logs: [],
      }),
      {
        label: "Output",
        language: "json",
        source:
          '[\n  {\n    "path": "alpha.txt",\n    "characters": 5\n  },\n  {\n    "path": "bravo.txt",\n    "characters": 6\n  }\n]',
      },
    );
  });
});

describe("skill tool labels", () => {
  it("humanizes the actual Code Mode tool name without renaming its operation", () => {
    assert.equal(humanizeToolName("execute_typescript"), "Execute Typescript");
  });

  it("humanizes Mastra skill meta-tools for session pills", () => {
    assert.equal(humanizeToolName("search_skills"), "Search Skills");
    assert.equal(humanizeToolName("load_skill"), "Load Skill");
  });

  it("drops the Mastra workspace prefix from command and file tools", () => {
    assert.equal(humanizeToolName("mastra_workspace_execute_command"), "Execute Command");
    assert.equal(humanizeToolName("mastra_workspace_read_file"), "Read File");
  });

  it("collapses repeated provider and tool labels without a service-specific map", () => {
    assert.equal(humanizeToolName("web-search__web_search"), "Web Search");
    assert.equal(humanizeToolName("slides__slides_deck_list"), "Slides Deck List");
    assert.equal(humanizeToolName("generator__generate_brand"), "Generator Generate Brand");
  });
});

describe("streaming web-search progress", () => {
  it("does not add spinners inside expanded search details", () => {
    const item = toolActivityItem({
      id: "web-search",
      toolName: "web_search",
      status: "running",
      progress: [
        {
          type: "tool_status",
          status: "search",
          message: "Official sources",
          groupId: "sources",
        },
      ],
    });
    const html = renderToStaticMarkup(createElement("div", null, item.renderDetails?.()));
    assert.match(html, /Official sources/);
    assert.doesNotMatch(html, /animate-spin|lucide-loader/);
  });

  it("groups each search with its nested result", () => {
    assert.deepEqual(
      webSearchProgressGroups({
        id: "web-search-1",
        toolName: "web_search",
        status: "running",
        progress: [
          {
            type: "tool_status",
            status: "search",
            message: "Searching: Databricks MCP",
            groupId: "search-1",
          },
          {
            type: "tool_status",
            status: "result",
            message: "Result",
            groupId: "search-1",
            detail: "4 related searches completed",
          },
        ],
      }),
      [
        {
          key: "search-1",
          search: {
            type: "tool_status",
            status: "search",
            message: "Searching: Databricks MCP",
            groupId: "search-1",
          },
          results: [
            {
              type: "tool_status",
              status: "result",
              message: "Result",
              groupId: "search-1",
              detail: "4 related searches completed",
            },
          ],
        },
      ],
    );
  });

  it("renders one-line query and result labels", () => {
    const [legacy] = webSearchProgressGroups({
      id: "web-search-1",
      toolName: "web_search",
      status: "done",
      progress: [
        {
          type: "tool_status",
          status: "search",
          message: "Searching: Databricks MCP",
          groupId: "search-1",
        },
        {
          type: "tool_status",
          status: "result",
          message: "Result",
          groupId: "search-1",
          detail: "4 related searches completed",
        },
      ],
    });
    const [current] = webSearchProgressGroups({
      id: "web-search-2",
      toolName: "web_search",
      status: "done",
      progress: [
        {
          type: "tool_status",
          status: "search",
          message: "Databricks MCP",
          groupId: "search-2",
        },
        {
          type: "tool_status",
          status: "result",
          message: "Result",
          groupId: "search-2",
          detail: "1 result",
        },
      ],
    });

    assert.equal(webSearchQueryLabel(legacy!), "Databricks MCP");
    assert.equal(webSearchResultLabel(legacy!), "4 results");
    assert.equal(webSearchQueryLabel(current!), "Databricks MCP");
    assert.equal(webSearchResultLabel(current!), "1 result");
  });
});

describe("native nested Genie projection", () => {
  it("reconciles repeated native snapshots in place with updated SQL and preserved Markdown", async () => {
    const { genieSnapshotEvent } = await import("./fixtures/genie-events.ts");
    const event = genieSnapshotEvent();
    assert.equal(event.progress?.length, 19);
    const children = genieActivityItems(event, true);
    assert.equal(children.length, 3);
    assert.deepEqual(
      children.map((child) => child.title),
      ["Thought", "Query", "Result"],
    );
    const html = children
      .map((child) => renderToStaticMarkup(createElement("div", {}, child.renderDetails?.())))
      .join("");
    assert.equal((html.match(/Check/g) ?? []).length, 1);
    assert.match(html, /data-streamdown="strong">orders<\/span>/);
    assert.match(html, /select 2 as total/);
    assert.doesNotMatch(html, /select 1 as total/);
    assert.equal(toolActivityItem(event).title, "How many orders?");
    const item = toolActivityItem(event);
    assert.equal(item.renderDetails, undefined);
    assert.deepEqual(
      item.getChildren?.().map((child) => child.title),
      ["Thought", "Query", "Result", "Raw request / response"],
    );
  });
  it("scopes reused ids and anonymous positional artifacts to their own native message", async () => {
    const { genieMessage } = await import("./fixtures/genie-events.ts");
    const first = genieMessage("first");
    const second = genieMessage("second");
    for (const message of [first, second]) {
      for (const attachment of message.attachments ?? []) delete attachment.attachment_id;
    }
    const event = {
      id: "call",
      toolName: "ask_genie",
      status: "done" as const,
      progress: [first, second, first, second].map((message) => ({
        type: "message" as const,
        space_id: "space-1",
        message_id: message.message_id,
        message,
      })),
    };
    const children = genieActivityItems(event);
    assert.equal(children.length, 6);
    assert.equal(new Set(children.map((child) => child.id)).size, 6);
  });
  it("terminates inner thinking before the outer tool completes and retains failed/cancelled snapshots", async () => {
    const { genieMessage } = await import("./fixtures/genie-events.ts");
    for (const status of ["COMPLETED", "FAILED", "CANCELLED"] as const) {
      const children = genieActivityItems({
        id: "call",
        toolName: "ask_genie",
        status: "running",
        output: { message: genieMessage("first", status) },
      });
      assert.ok(children.every((child) => child.status !== "running"));
      if (status !== "COMPLETED") {
        assert.ok(
          children.some((child) => child.status === (status === "FAILED" ? "error" : "cancelled")),
        );
      }
    }
  });
  it("recovers output-only history without creating a second top-level thought", async () => {
    const { genieMessage } = await import("./fixtures/genie-events.ts");
    for (const message of [genieMessage(), { message: genieMessage() }]) {
      const event = {
        id: "call",
        toolName: "ask_genie",
        status: "done" as const,
        output: message,
      };
      assert.equal(genieActivityItems(event).length, 3);
      const item = toolActivityItem(event);
      assert.equal(item.renderDetails, undefined);
      assert.deepEqual(
        item.getChildren?.().map((child) => child.title),
        ["Thought", "Query", "Result", "Raw request / response"],
      );
    }
  });
});

it("opens Genie semantic rows before lazily mounting raw inspection in live and reloaded activity", async () => {
  const { genieSnapshotEvent, genieMessage } = await import("./fixtures/genie-events.ts");
  const browser = new Window({ url: "https://example.test" });
  const names = [
    "window",
    "document",
    "Element",
    "HTMLElement",
    "Node",
    "MutationObserver",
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
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const click = async (label: string) => {
    const button = [...container.querySelectorAll("button")].find(
      (element) =>
        element.getAttribute("aria-label") === label ||
        element.textContent === label ||
        element.querySelector('[data-slot="activity-row-title"]')?.textContent === label,
    );
    assert.ok(button, `Missing ${label}`);
    await act(async () => button.click());
  };
  try {
    for (const status of ["running", "done", "error", "cancelled"] as const) {
      const event = {
        ...genieSnapshotEvent(),
        status,
        input: { question: "How many orders?", diagnostic: "REQUEST_ONLY" },
        output: {
          message: genieMessage(
            "message-1",
            status === "error" ? "FAILED" : status === "cancelled" ? "CANCELLED" : "COMPLETED",
          ),
          diagnostic: "RESPONSE_ONLY",
        },
        ...(status === "done" ? { progress: [] } : {}),
      };
      const item = toolActivityItem(event);
      await act(async () =>
        root.render(
          createElement(Activity, {
            key: status,
            items: [item],
            status: status === "running" ? "running" : "complete",
            label: "Activity",
            presentation: "expanded",
          }),
        ),
      );
      await click(item.title);
      const titles = [...container.querySelectorAll('[data-slot="activity-row-title"]')].map(
        (element) => element.textContent,
      );
      assert.deepEqual(titles.slice(1, 4), ["Thought", "Query", "Result"]);
      assert.equal(titles.at(-1), "Raw request / response");
      assert.doesNotMatch(container.textContent ?? "", /REQUEST_ONLY|RESPONSE_ONLY/);
      assert.equal(container.querySelector('[data-slot="record-preview-header"]'), null);
      await click("Raw request / response");
      assert.match(container.textContent ?? "", /REQUEST_ONLY/);
      assert.match(container.textContent ?? "", /RESPONSE_ONLY/);
      await click("Raw request / response");
      assert.doesNotMatch(container.textContent ?? "", /REQUEST_ONLY|RESPONSE_ONLY/);
      await click("Expand all activity details");
      assert.match(container.textContent ?? "", /RESPONSE_ONLY/);
      await click("Collapse all activity details");
      assert.doesNotMatch(container.textContent ?? "", /REQUEST_ONLY|RESPONSE_ONLY/);
    }
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

describe("minimal payload sections", () => {
  it("distinguishes real empty objects from all other empty-looking values", () => {
    assert.equal(isEmptyToolObject({}), true);
    for (const value of [undefined, null, [], "", "{}", 0]) {
      assert.equal(isEmptyToolObject(value), false);
    }
    const html = renderToStaticMarkup(
      createElement(ToolCallDetails, {
        event: { id: "a", toolName: "native", status: "done", input: {}, output: {} },
      }),
    );
    assert.match(html, />Request</);
    assert.match(html, />Empty response</);
    assert.doesNotMatch(html, /table|tablist|Show raw JSON/);
    const pending = renderToStaticMarkup(
      createElement(ToolCallDetails, {
        event: { id: "a", toolName: "native", status: "running", input: {} },
      }),
    );
    assert.doesNotMatch(pending, /Empty response/);
  });
  it("keeps raw native Genie output explicitly inspectable without another formatted tree", async () => {
    const { genieMessage } = await import("./fixtures/genie-events.ts");
    const html = renderToStaticMarkup(
      createElement(ToolCallDetails, {
        rawOutput: true,
        event: {
          id: "a",
          toolName: "ask_genie",
          status: "done",
          output: { message: genieMessage() },
        },
      }),
    );
    assert.match(html, /Show structured value/);
    assert.doesNotMatch(html, /data-streamdown="strong">orders<\/span>/);
  });
});

it("waits for native completion before showing after labels and preserves custom live updates", () => {
  const progress = [
    {
      type: "tool_status" as const,
      status: "presentation",
      message: "Load Tool",
      presentation: { kind: "tool" as const, phase: "before" as const, label: "Load Tool" },
    },
    {
      type: "tool_status" as const,
      status: "presentation",
      message: "Loaded 2 tools",
      presentation: { kind: "tool" as const, phase: "after" as const, label: "Loaded 2 tools" },
    },
  ];
  assert.equal(
    toolActivityItem({ id: "load", toolName: "load_tool", status: "running", progress }).title,
    "Load Tool",
  );
  assert.equal(
    toolActivityItem({ id: "load", toolName: "load_tool", status: "done", progress }).title,
    "Loaded 2 tools",
  );
  assert.equal(
    toolActivityItem({ id: "load", toolName: "load_tool", status: "cancelled", progress }).title,
    "Load Tool",
  );
  const custom = progress.map((part) => ({
    ...part,
    presentation: { ...part.presentation, phase: undefined },
  }));
  assert.equal(
    toolActivityItem({ id: "custom", toolName: "custom", status: "running", progress: custom })
      .title,
    "Loaded 2 tools",
  );
});
