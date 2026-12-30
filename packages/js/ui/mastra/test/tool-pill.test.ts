import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Activity, createShikiPlugin, highlightToHtml } from "@dbx-tools/ui/react";
import { Window } from "happy-dom";
import {
  act,
  Children,
  createElement,
  isValidElement,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { DataGrid } from "../src/react/data-grid.tsx";

import { prettySource } from "../src/react/markdown.tsx";
import {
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

import type { ToolEvent } from "../src/react/types.ts";

describe("tool activity adapter", () => {
  it("uses live status labels and does not invent an expansion for empty calls", () => {
    const item = toolActivityItem({ id: "tool-1", toolName: "ask_genie", status: "running" });
    assert.equal(item.title, "Ask Genie");
    assert.equal(item.status, "running");
    assert.equal(item.renderDetails, undefined);
    assert.equal(item.getChildren, undefined);
    const call = { id: "tool-2", toolName: "lookup", status: "running" } as const;
    for (const input of [{}, { question: "Why?" }]) {
      assert.equal(toolActivityItem({ ...call, input }).renderDetails, undefined);
    }
    const details = toolActivityItem({
      ...call,
      input: { question: "Why?", region: "West" },
    }).renderDetails;
    assert.match(renderToStaticMarkup(createElement("div", {}, details?.())), /West/);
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

  it("renders nested calls exactly like top-level calls", () => {
    const child = {
      id: "child",
      toolName: "execute_typescript",
      status: "done" as const,
      input: { code: "return 1" },
      output: { success: true, result: 1 },
    };
    const parent = {
      id: "tool-1",
      toolName: "agent-deck_builder",
      children: [child, { id: "render", toolName: "deck_render", status: "running" as const }],
    };
    const running = toolActivityItem({ ...parent, status: "running" });
    assert.equal(running.title, "Agent Deck Builder");
    assert.equal(running.headline, "Deck Render");
    assert.equal(running.defaultOpen, true);
    assert.equal(running.meta, "2 steps");
    const outer = toolActivityItem({
      id: "outer",
      toolName: "agent-main",
      status: "running",
      children: [
        { ...parent, status: "running" },
        { id: "bad", toolName: "deck_lint", status: "error" },
        { id: "worse", toolName: "deck_lint", status: "error" },
      ],
    });
    assert.equal(outer.nestedCallCount, 5);
    assert.equal(outer.issueCount, 2);
    assert.match(
      renderToStaticMarkup(
        createElement(Activity, { items: [outer], status: "running", label: "Activity" }),
      ),
      /6 steps/,
    );
    const [nested] = running.getChildren!();
    const alone = toolActivityItem(child);
    assert.deepEqual(Object.keys(nested!), Object.keys(alone));
    assert.equal(nested!.title, alone.title);
    assert.equal(
      renderToStaticMarkup(createElement("div", null, nested!.renderDetails?.())),
      renderToStaticMarkup(createElement("div", null, alone.renderDetails?.())),
    );
    const stopped = toolActivityItem({ ...parent, status: "cancelled" });
    assert.equal(stopped.getChildren?.().at(-1)?.status, "cancelled");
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
  it("reconciles Agent Mode statement artifacts without dropping narrative or separate thought identity", async () => {
    const { agentModeGenieEvent } = await import("./fixtures/genie-events.ts");
    const event = agentModeGenieEvent();
    const rows = genieActivityItems(event);
    assert.deepEqual(
      rows.map((row) => row.title),
      ["Thought", "Query", "Result", "Result"],
    );
    assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
    assert.ok(rows.every((row) => row.status === "complete"));
    const details = rows.map((row) =>
      renderToStaticMarkup(createElement("div", {}, row.renderDetails?.())),
    );
    assert.match(details[2]!, /data-slot="aui_chat-table"/);
    assert.match(details[2]!, /data-density="compact"/);
    assert.match(details[2]!, /Columns/);
    assert.match(details[2]!, /1,200.5/);
    assert.match(details[3]!, /Sales increased/);
    assert.equal(details.filter((html) => html.includes('data-slot="aui_chat-table"')).length, 1);
    const resultDetails = rows[2]!.renderDetails?.();
    assert.ok(isValidElement<{ children: ReactNode }>(resultDetails));
    const grid = Children.toArray(resultDetails.props.children).find(
      (child) => isValidElement(child) && child.type === DataGrid,
    );
    assert.ok(isValidElement<ComponentProps<typeof DataGrid>>(grid));
    assert.equal(grid.props.rows[0]?.sales, "1200.50");
    const prefix = genieActivityItems({
      ...event,
      status: "running",
      output: undefined,
      progress: event.progress?.slice(0, 4),
    });
    assert.deepEqual(
      prefix.map((row) => row.status),
      ["complete", "pending"],
    );
    const textPrefix = genieActivityItems({
      ...event,
      status: "running",
      output: undefined,
      progress: event.progress?.slice(0, 6),
    });
    assert.deepEqual(
      textPrefix.map((row) => row.status),
      ["complete", "running", "running"],
    );
    const history = genieActivityItems({ ...event, progress: [] });
    assert.deepEqual(
      history.map((row) => row.title),
      ["Thought", "Query", "Result", "Result"],
    );
    const legacyMessage = structuredClone(
      (event.output as { message: import("@dbx-tools/shared-genie").GenieMessage }).message,
    );
    delete legacyMessage.attachments![2]!.text!.query_attachment_id;
    const legacy = genieActivityItems({
      ...event,
      progress: [],
      output: { message: legacyMessage },
    });
    assert.equal(legacy.length, 4);
    assert.equal(
      legacy.filter((row) =>
        renderToStaticMarkup(createElement("div", {}, row.renderDetails?.())).includes(
          'data-slot="aui_chat-table"',
        ),
      ).length,
      1,
    );
  });

  it("projects native live content parts through the real Agent Mode event boundary", async () => {
    const { projectAgentModeMessage, eventsFromMessage, GenieChatEventSchema } =
      await import("@dbx-tools/shared-genie");
    const output = [
      {
        id: "call-1",
        call_id: "call-1",
        type: "function_call",
        status: "completed",
        arguments: '{"sql":"select 1 as total"}',
      },
      {
        id: "call-output",
        call_id: "call-1",
        type: "function_call_output",
        status: "completed",
        output: "| total |\n| --- |\n| 1 |",
        metadata: { statement_id: "statement-1" },
      },
      {
        id: "answer",
        type: "message",
        status: "in_progress",
        content: [
          {
            type: "output_text",
            text: "The total is one.",
            metadata: { statement_id: "statement-1" },
          },
          {
            type: "output_text",
            text: "| total |\n| --- |\n| 1 |",
            metadata: {
              sql: "select 1 as total",
              columns: [{ name: "total", type: "INT" }],
              preview_rows: [["1"]],
              status: "available",
            },
          },
        ],
      },
    ];
    const message = projectAgentModeMessage(
      "space",
      "Count?",
      {
        id: "response",
        status: "in_progress",
      },
      output,
    );
    const progress = [...eventsFromMessage(message, undefined, "space")].map((part) =>
      GenieChatEventSchema.parse(part),
    );
    const event = { id: "call", toolName: "ask_genie", status: "running" as const, progress };
    const live = genieActivityItems(event);
    assert.deepEqual(
      live.map((row) => row.status),
      ["complete", "complete", "running"],
    );
    const details = live.map((row) =>
      renderToStaticMarkup(createElement("div", {}, row.renderDetails?.())),
    );
    assert.match(details[1]!, /Columns/);
    assert.match(details[2]!, /The total is one/);
    const history = genieActivityItems({ ...event, progress: [], output: { message } });
    assert.deepEqual(
      history.map((row) => row.id),
      live.map((row) => row.id),
    );
    assert.deepEqual(
      history.map((row) => row.status),
      live.map((row) => row.status),
    );
  });

  it("does not mark completed call emission as completed SQL or reuse an earlier query phase", () => {
    const progress = [
      {
        type: "query" as const,
        space_id: "s",
        message_id: "m",
        attachment_id: "q1",
        sql: "select 1",
        operation_status: "completed",
      },
      {
        type: "statement" as const,
        space_id: "s",
        message_id: "m",
        attachment_id: "q1",
        statement_id: "s1",
      },
      {
        type: "text" as const,
        space_id: "s",
        message_id: "m",
        attachment_id: "o1",
        text: "One",
        query_attachment_id: "q1",
        operation_status: "completed",
      },
      {
        type: "query" as const,
        space_id: "s",
        message_id: "m",
        attachment_id: "q2",
        sql: "select 2",
        operation_status: "completed",
      },
    ];
    const event = { id: "call", toolName: "ask_genie", status: "running" as const, progress };
    assert.deepEqual(
      genieActivityItems(event).map((row) => row.status),
      ["complete", "complete", "pending"],
    );
    assert.deepEqual(
      genieActivityItems({ ...event, status: "error" }).map((row) => row.status),
      ["complete", "complete", "error"],
    );
    assert.deepEqual(
      genieActivityItems({ ...event, status: "cancelled" }).map((row) => row.status),
      ["complete", "complete", "cancelled"],
    );
  });

  it("keeps an initial zero count active and settles an explicitly available empty output", () => {
    const event: import("../src/react/types.ts").ToolEvent = {
      id: "call",
      toolName: "ask_genie",
      status: "running",
      progress: [
        { type: "query", space_id: "s", message_id: "m", attachment_id: "q", sql: "select 1" },
        {
          type: "rows",
          space_id: "s",
          message_id: "m",
          attachment_id: "q",
          statement_id: "s1",
          row_count: 0,
        },
      ],
    };
    assert.deepEqual(
      genieActivityItems(event).map((row) => row.status),
      ["running"],
    );
    event.progress!.push({
      type: "text",
      space_id: "s",
      message_id: "m",
      attachment_id: "output",
      text: "",
      query_attachment_id: "q",
      metadata: {
        status: "available",
        columns: [{ name: "total", type: "INT" }],
        preview_rows: [],
      },
    });
    assert.deepEqual(
      genieActivityItems(event).map((row) => row.status),
      ["complete", "complete"],
    );
  });

  it("retains distinct same-statement narrative parts and clears explicitly emptied content", () => {
    const event: import("../src/react/types.ts").ToolEvent = {
      id: "call",
      toolName: "ask_genie",
      status: "running",
      progress: [
        {
          type: "text",
          space_id: "s",
          message_id: "m",
          attachment_id: "answer",
          content_index: 0,
          text: "One",
          metadata: { statement_id: "s1" },
        },
        {
          type: "text",
          space_id: "s",
          message_id: "m",
          attachment_id: "answer",
          content_index: 1,
          text: "One again",
          metadata: { statement_id: "s1" },
        },
        {
          type: "text",
          space_id: "s",
          message_id: "m",
          attachment_id: "answer",
          content_index: 0,
          text: "",
          metadata: { statement_id: "s1" },
        },
      ],
    };
    const rows = genieActivityItems(event);
    assert.equal(rows.length, 2);
    assert.equal(
      renderToStaticMarkup(createElement("div", {}, rows[0]!.renderDetails?.())).replace(
        /<[^>]*>/g,
        "",
      ),
      "",
    );
    assert.match(
      renderToStaticMarkup(createElement("div", {}, rows[1]!.renderDetails?.())),
      /One again/,
    );
  });

  it("preserves same-valued results on different statements and resolves later query relationships", async () => {
    const { agentModeGenieEvent } = await import("./fixtures/genie-events.ts");
    const event = agentModeGenieEvent();
    const message = structuredClone(
      (event.output as { message: import("@dbx-tools/shared-genie").GenieMessage }).message,
    );
    const query = message.attachments![1]!;
    message.attachments!.push(
      {
        attachment_id: "q2",
        query: { query: "select 1", statement_id: "statement-2" },
      },
      {
        attachment_id: "o2",
        text: {
          content: message.attachments![2]!.text!.content,
          metadata: { statement_id: "statement-2" },
        },
      },
    );
    message.attachments = [...message.attachments!.filter((item) => item !== query), query];
    const rows = genieActivityItems({ ...event, progress: [], output: { message } });
    const details = rows.map((row) =>
      renderToStaticMarkup(createElement("div", {}, row.renderDetails?.())),
    );
    assert.equal(details.filter((html) => html.includes('data-slot="aui_chat-table"')).length, 2);
    assert.equal(details.filter((html) => html.includes("Sales increased")).length, 1);
  });

  it("bounds structured previews and keeps zero-row results distinct from absent data", async () => {
    const { agentModeGenieEvent } = await import("./fixtures/genie-events.ts");
    const event = agentModeGenieEvent();
    const message = (event.output as { message: import("@dbx-tools/shared-genie").GenieMessage })
      .message;
    const preview = message.attachments!.at(-1)!.text!;
    preview.metadata = {
      statement_id: "statement-1",
      columns: [{ name: "total", type: "INT" }],
      preview_rows: [],
      total_row_count: 0,
      status: "available",
    };
    preview.content = message.attachments![2]!.text!.content;
    let rows = genieActivityItems({ ...event, progress: [], output: { message } });
    let html = rows
      .map((row) => renderToStaticMarkup(createElement("div", {}, row.renderDetails?.())))
      .join("");
    assert.match(html, /No rows/);
    preview.metadata = {
      statement_id: "statement-1",
      columns: [{ name: "total", type: "INT" }],
      preview_rows: Array.from({ length: 150 }, (_, index) => [index]),
      total_row_count: 200,
      status: "available",
    };
    rows = genieActivityItems({ ...event, progress: [], output: { message } });
    html = rows
      .map((row) => renderToStaticMarkup(createElement("div", {}, row.renderDetails?.())))
      .join("");
    assert.match(html, /Showing 100 of 200 rows/);
  });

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
    assert.equal(toolActivityItem(event).title, "Ask Genie");
    const item = toolActivityItem(event);
    assert.match(
      renderToStaticMarkup(createElement("div", {}, item.renderDetails?.())),
      /How many orders/,
    );
    assert.deepEqual(
      item.getChildren?.().map((child) => child.title),
      ["Thought", "Query", "Result", "Details"],
    );
    assert.match(
      renderToStaticMarkup(createElement("div", {}, item.getChildren?.().at(-1)?.icon)),
      /lucide-file-text/,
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
      assert.match(
        renderToStaticMarkup(createElement("div", {}, item.renderDetails?.())),
        /How many orders/,
      );
      assert.deepEqual(
        item.getChildren?.().map((child) => child.title),
        ["Thought", "Query", "Result", "Details"],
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
      assert.equal(titles.at(-1), "Details");
      assert.doesNotMatch(container.textContent ?? "", /REQUEST_ONLY|RESPONSE_ONLY/);
      assert.equal(container.querySelector('[data-slot="record-preview-header"]'), null);
      await click("Details");
      // A failed call opens on its response, where the error is.
      const [shown, hidden] =
        status === "error" ? [/RESPONSE_ONLY/, /REQUEST_ONLY/] : [/REQUEST_ONLY/, /RESPONSE_ONLY/];
      assert.match(container.textContent ?? "", shown);
      assert.doesNotMatch(container.textContent ?? "", hidden);
      assert.equal(container.querySelectorAll('[role="tab"]').length, 2);
      const toolbar = container.querySelector('[data-slot="tool-payload-toolbar"]');
      assert.equal(toolbar?.querySelectorAll('button[aria-label="Show raw JSON"]').length, 1);
      assert.equal(container.querySelector('[data-slot="record-preview-header"]'), null);
      await click("Show raw JSON");
      assert.match(
        container.querySelector("pre")?.textContent ?? "",
        status === "error" ? /"message_id"/ : /"question"/,
      );
      assert.ok(container.querySelector('[data-slot="code-copy"]'));
      await click("Show structured value");
      assert.ok(toolbar?.querySelector('button[aria-label="Show raw JSON"]'));
      await click("Details");
      assert.doesNotMatch(container.textContent ?? "", /REQUEST_ONLY|RESPONSE_ONLY/);
      await click("Expand all activity details");
      assert.match(container.textContent ?? "", shown);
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
  it("uses the installed accessible tabs only when request and response are both meaningful", () => {
    const html = renderToStaticMarkup(
      createElement(ToolCallDetails, {
        event: {
          id: "a",
          toolName: "native",
          status: "done",
          input: { question: "What changed?" },
          output: { answer: { nested: '{"value":42}' } },
        },
      }),
    );
    assert.match(html, /role="tablist"/);
    assert.match(html, /role="tab"[^>]*>Request</);
    assert.match(html, /role="tab"[^>]*>Response</);
    assert.match(html, /border-b border-transparent/);
    assert.doesNotMatch(html, /border-b-2/);
    assert.match(html, /data-\[state=active\]:border-foreground\/70/);
    assert.match(html, /data-\[state=active\]:font-medium/);
    assert.match(html, /gap-1\.5/);
    assert.match(html, /border-b border-border bg-muted/);
  });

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
    assert.match(html, />No parameters</);
    assert.doesNotMatch(html, /table|Show raw JSON/);
  });

  it("shows code at once and lays out one-line programs for reading", async () => {
    const html = renderToStaticMarkup(
      createElement(ToolCallDetails, {
        event: {
          id: "a",
          toolName: "execute_typescript",
          status: "running",
          input: { code: "return 1" },
        },
      }),
    );
    assert.match(html, /return 1/);
    assert.doesNotMatch(html, /collapsible|1 line/);
    const code =
      "const a=await external_x({id:1});for(const b of a.items as string[]){try{await external_y({b});}catch(e:any){}}return {a};";
    const pretty = await prettySource(code, "typescript");
    assert.match(pretty, /^const a = await external_x\(\{ id: 1 \}\);\nfor/);
    assert.match(pretty, /\nreturn \{ a \};$/);
    assert.match(await prettySource("select a from b", "sql"), /^SELECT\n/);
    for (const [source, language] of [
      ["const a = {", "typescript"],
      ["print( 1 )", "python"],
      ["ls  -la", "bash"],
    ] as const) {
      assert.equal(await prettySource(source, language), source);
    }
  });

  it("shows every call under the same request and response bar", () => {
    const tabs = (event: Pick<ToolEvent, "status" | "input" | "output">) => {
      const html = renderToStaticMarkup(
        createElement(ToolCallDetails, { event: { id: "a", toolName: "native", ...event } }),
      );
      return {
        html,
        names: [...html.matchAll(/role="tab"[^>]*>(\w+)</g)].map(([, name]) => name),
        active: html.match(/aria-selected="true"[^>]*>(\w+)</)?.[1],
      };
    };
    const pending = tabs({ status: "running", input: { code: "select 1" } });
    assert.deepEqual([pending.names, pending.active], [["Request"], "Request"]);
    const noParameters = tabs({ status: "done", input: {}, output: { name: "dbx" } });
    assert.deepEqual(
      [noParameters.names, noParameters.active],
      [["Request", "Response"], "Response"],
    );
    const failed = tabs({
      status: "error",
      input: { a: 1 },
      output: { error: "Brand not found." },
    });
    assert.deepEqual([failed.names, failed.active], [["Request", "Response"], "Response"]);
    assert.match(failed.html, /Brand not found\./);
  });
  it("starts Genie details structured and keeps raw JSON available from the payload header", async () => {
    const { genieMessage } = await import("./fixtures/genie-events.ts");
    const html = renderToStaticMarkup(
      createElement(ToolCallDetails, {
        event: {
          id: "a",
          toolName: "ask_genie",
          status: "done",
          output: { message: genieMessage() },
        },
      }),
    );
    assert.match(html, /Show raw JSON/);
    assert.match(html, /Attachment Id/);
    assert.doesNotMatch(html, />Message<\/span>/);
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
