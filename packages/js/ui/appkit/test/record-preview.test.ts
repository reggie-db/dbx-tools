import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { detectCodeLanguage } from "../src/react/highlighted-code.tsx";
import {
  formatRecordPreviewJson,
  looksLikeMarkdown,
  markdownForPreview,
  parseNestedJsonText,
  recordPreviewRows,
  unwrapRecordPreviewEnvelope,
} from "../src/react/record-preview-data.ts";
import { RecordPreview } from "../src/react/record-preview.tsx";

describe("RecordPreview", () => {
  it("keeps top-level and nested fields in one indented table without index headings", () => {
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: {
          type: "write",
          files: [
            { path: "/first", content: "one" },
            { path: "/second", content: "two" },
          ],
        },
      }),
    );

    assert.match(html, />Type<\/div>/);
    assert.match(html, />Files<\/span>/);
    assert.match(html, />Path<\/div>/);
    assert.doesNotMatch(html, />[12]<\/(?:th|span|h3)>/);
    assert.equal(html.match(/data-slot="table"/g)?.length, 1);
    assert.doesNotMatch(html, /max-h-\[inherit\] min-w-0 overflow-auto/);
    assert.match(html, /overflow-clip/);
    assert.match(html, /pointer-events-none sticky top-1 z-20 flex h-0 justify-end pr-1/);
    assert.match(html, /pointer-events-auto size-6 bg-background shadow-sm ring-1 ring-border\/40/);
    assert.doesNotMatch(html, /relative min-w-0 max-w-full overflow-hidden/);
    assert.doesNotMatch(html, /border-l-2 border-border\/70/);
  });

  it("expands quoted JSON object fields and marks that they were parsed from text", () => {
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: {
          metadata: '{"warehouse":"Serverless","output":{"format":"JSON"}}',
        },
      }),
    );

    assert.match(html, /aria-label="JSON parsed from text"/);
    assert.match(html, />Warehouse<\/div>/);
    assert.match(html, /<p>Serverless<\/p>/);
    assert.match(html, />Output<\/span>/);
    assert.equal(html.match(/data-slot="table"/g)?.length, 1);
  });

  it("recursively parses quoted JSON in nested fields and arrays while highlighting SQL", () => {
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: {
          metadata: JSON.stringify({
            config: JSON.stringify({
              query: "SELECT store_id, SUM(sales) FROM sales GROUP BY store_id",
              payloads: [JSON.stringify({ deepValue: "found" })],
            }),
          }),
        },
      }),
    );

    assert.equal(html.match(/aria-label="JSON parsed from text"/g)?.length, 3);
    assert.match(html, /data-language="sql"/);
    assert.match(html, />Deep Value<\/div>/);
    assert.match(html, /<p>found<\/p>/);
    assert.equal(html.match(/data-slot="table"/g)?.length, 1);
  });

  it("renders Markdown strings inside recursively parsed JSON arrays", () => {
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: {
          response: JSON.stringify({
            sections: ["## Result\n\n- first\n- second"],
          }),
        },
      }),
    );

    assert.match(html, /<h2[^>]*>Result<\/h2>/);
    assert.match(html, /<li[^>]*>first<\/li>/);
    assert.match(html, /<li[^>]*>second<\/li>/);
  });

  it("unwraps repeated JSON string encoding before rendering nested Markdown", () => {
    const summary = JSON.stringify({
      answer: "# Stale tables\n\n| Table | Days |\n| --- | ---: |\n| stores | 15 |",
      details: JSON.stringify(JSON.stringify({ status: "**Needs refresh**" })),
    });
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: { name: "scan_genie_responses", summary: JSON.stringify(summary) },
      }),
    );

    assert.match(html, />Answer<\/div>/);
    assert.match(html, /<h1[^>]*>Stale tables<\/h1>/);
    assert.match(html, /data-streamdown="table"/);
    assert.match(html, /data-streamdown="strong">Needs refresh<\/span>/);
    assert.equal(html.match(/data-slot="table"/g)?.length, 1);
  });

  it("renders emphasized text and GFM tables inside fields", () => {
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: {
          content:
            "**Current week inside sales PSPW and total**\n\n| business_week | sales_pspw | total_sales |\n| --- | ---: | ---: |\n| 2025-12-28 | 48138.36 | 8472350.82 |",
        },
      }),
    );

    assert.match(html, /data-streamdown="strong">Current week inside sales PSPW and total<\/span>/);
    assert.match(html, /<table/);
    assert.match(html, />business_week</);
    assert.match(html, /grid-cols-1 gap-1/);
    assert.match(html, /data-streamdown=table-wrapper\]\]:!border-0/);
    assert.match(html, /data-streamdown=table-wrapper\]\]:!bg-transparent/);
    assert.match(html, /data-streamdown=table-wrapper\]\]:!p-0/);
  });

  it("autolinks bare URLs through Streamdown and honors link safety", () => {
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: {
          url: "https://raw.githubusercontent.com/example/project/main/file.ts",
        },
        linkSafety: { enabled: true },
      }),
    );

    assert.match(html, /<button[^>]*data-streamdown="link"/);
    assert.match(html, />https:\/\/raw\.githubusercontent\.com\/example\/project\/main\/file\.ts</);
    assert.doesNotMatch(html, /<a[^>]*href="https:\/\/raw\.githubusercontent\.com/);
  });

  it("autolinks URLs inside primitive arrays", () => {
    const html = renderToStaticMarkup(
      createElement(RecordPreview, {
        value: {
          sources: ["https://example.com/one", "https://example.com/two"],
        },
        linkSafety: { enabled: true },
      }),
    );

    assert.equal(html.match(/data-streamdown="link"/g)?.length, 2);
  });
});

describe("recordPreviewRows", () => {
  it("humanizes object keys into left-column labels", () => {
    assert.deepEqual(recordPreviewRows({ tool_name: "search", maxResults: 5 }), [
      { key: "tool_name", label: "Tool Name", value: "search" },
      { key: "maxResults", label: "Max Results", value: 5 },
    ]);
  });

  it("wraps non-objects as a single Value row", () => {
    assert.deepEqual(recordPreviewRows(["a", "b"]), [
      { key: "value", label: "Value", value: ["a", "b"] },
    ]);
  });

  it("leaves blank fields out of the table and keeps them in raw JSON", () => {
    const value = { a: null, b: "", c: [], d: {}, e: undefined, count: 0, on: false };
    assert.deepEqual(
      recordPreviewRows(value).map((row) => row.key),
      ["count", "on"],
    );
    assert.match(formatRecordPreviewJson(value), /"a": null/);
  });

  it("returns no rows for nullish values", () => {
    assert.deepEqual(recordPreviewRows(null), []);
    assert.deepEqual(recordPreviewRows(undefined), []);
  });

  it("recursively removes sole payload envelopes without changing raw JSON", () => {
    const value = { output: { message: { result: { rows: [{ id: 1 }] } } } };
    const html = renderToStaticMarkup(createElement(RecordPreview, { value }));
    assert.match(html, />Id</);
    assert.doesNotMatch(html, />Output|>Message|>Result/);
    assert.match(formatRecordPreviewJson(value), /"output"/);
    assert.match(formatRecordPreviewJson(value), /"message"/);
    assert.match(formatRecordPreviewJson(value), /"result"/);
  });

  it("stops at siblings and preserves meaningful fields and error metadata", () => {
    const result = { result: { count: 42 }, error: "partial", requestId: "native-id" };
    const value = { response: { output: result } };
    assert.equal(unwrapRecordPreviewEnvelope(value).value, result);
    assert.deepEqual(
      recordPreviewRows(value).map((row) => row.key),
      ["result", "error", "requestId"],
    );
    assert.deepEqual(recordPreviewRows({ question: "Keep its label" }), [
      { key: "question", label: "Question", value: "Keep its label" },
    ]);
  });

  it("collapses envelopes inside arrays and nested records while retaining falsy leaves", () => {
    const value = {
      entries: [
        { output: { message: { result: { amount: 0 } } } },
        { response: { data: { body: { enabled: false } } } },
      ],
    };
    const html = renderToStaticMarkup(createElement(RecordPreview, { value }));
    assert.match(html, />Amount</);
    assert.match(html, />Enabled</);
    assert.match(html, />false</);
    assert.doesNotMatch(html, />(?:Output|Message|Result|Response|Data|Body)<\/span>/);
    for (const leaf of [0, false, "", null, []]) {
      assert.deepEqual(
        unwrapRecordPreviewEnvelope({ output: { message: { result: leaf } } }).value,
        leaf,
      );
    }
  });

  it("keeps all envelope fields and a small shared copy action in raw mode", () => {
    const value = { output: { message: { result: { amount: 0 } } } };
    const html = renderToStaticMarkup(createElement(RecordPreview, { value, raw: true }));
    for (const field of ["output", "message", "result", "amount"]) {
      assert.match(html, new RegExp(`&quot;${field}&quot;`));
    }
    assert.match(html, /data-slot="code-copy"/);
    assert.match(html, /text-muted-foreground/);
    assert.match(html, /size-3\.5/);
    assert.match(html, /sticky top-1/);
    assert.match(html, /hover:bg-transparent hover:text-muted-foreground/);
    assert.doesNotMatch(html, /Show raw JSON|Show structured value|record-preview-header/);
    assert.deepEqual(value, { output: { message: { result: { amount: 0 } } } });
  });

  it("does not loop on a cyclic wrapper", () => {
    const value: { output?: unknown } = {};
    value.output = value;
    assert.equal(unwrapRecordPreviewEnvelope(value).value, value);
  });
});

describe("formatRecordPreviewJson", () => {
  it("pretty-prints objects and leaves strings authored", () => {
    assert.equal(formatRecordPreviewJson({ a: 1 }), '{\n  "a": 1\n}');
    assert.equal(formatRecordPreviewJson("already text"), "already text");
  });
});

describe("parseNestedJsonText", () => {
  it("parses complete quoted objects and arrays without accepting scalar text", () => {
    assert.deepEqual(parseNestedJsonText('{"nested":true}'), { nested: true });
    assert.deepEqual(parseNestedJsonText('[{"id":1}]'), [{ id: 1 }]);
    assert.equal(parseNestedJsonText("plain text"), undefined);
    assert.equal(parseNestedJsonText("true"), undefined);
    assert.equal(parseNestedJsonText("{ incomplete"), undefined);
  });

  it("decodes repeatedly quoted objects and arrays without accepting quoted scalars", () => {
    for (const value of [{ nested: true }, [{ id: 1 }]]) {
      let encoded = JSON.stringify(value);
      for (let depth = 0; depth < 4; depth += 1) {
        assert.deepEqual(parseNestedJsonText(encoded), value);
        encoded = JSON.stringify(encoded);
      }
    }
    for (const value of ["plain text", "true", "null", "42"]) {
      assert.equal(parseNestedJsonText(JSON.stringify(value)), undefined);
    }
  });

  it("does not repair or strip wrappers from malformed or truncated JSON", () => {
    const complete = JSON.stringify({ answer: "# Results\n\n**Needs refresh**" });
    const truncated = complete.slice(0, -4);
    assert.equal(parseNestedJsonText(truncated), undefined);
    assert.equal(parseNestedJsonText(JSON.stringify(truncated)), undefined);
    assert.equal(parseNestedJsonText(`Prefix ${complete}`), undefined);
    assert.equal(formatRecordPreviewJson(truncated), truncated);
  });
});

describe("detectCodeLanguage", () => {
  it("detects SQL independently of field names", () => {
    assert.equal(detectCodeLanguage("SELECT * FROM sales"), "sql");
    for (const sql of [
      "select 1",
      "WITH a AS (SELECT 1) SELECT * FROM a",
      "CREATE OR REPLACE TABLE a.b (id INT)",
      "UPDATE sales SET total = 1",
    ]) {
      assert.equal(detectCodeLanguage(sql), "sql", sql);
    }
    assert.equal(detectCodeLanguage("Create a new editable 10-slide deck"), undefined);
    assert.equal(detectCodeLanguage("Update the title and set a footer"), undefined);
    assert.equal(detectCodeLanguage("plain sentence"), undefined);
  });
});

const SKILL_MD = `---
name: joke-generator
description: Write short, friendly jokes.
---

# Joke generator

## Instructions

1. Use the user's requested topic.
2. Build a clear setup and punchline.
`;

describe("looksLikeMarkdown", () => {
  it("detects skill files with YAML frontmatter and headings", () => {
    assert.equal(looksLikeMarkdown(SKILL_MD), true);
  });

  it("ignores paths, labels, and hex colors", () => {
    assert.equal(
      looksLikeMarkdown("/Workspace/Users/reggie/.assistant/skills/joke-generator/SKILL.md"),
      false,
    );
    assert.equal(looksLikeMarkdown("joke-generator"), false);
    assert.equal(looksLikeMarkdown("#ffffff"), false);
  });

  it("detects emphasized text and GFM table separators", () => {
    assert.equal(looksLikeMarkdown("**Current reporting week**"), true);
    assert.equal(looksLikeMarkdown("| week | sales |\n| --- | ---: |\n| 2025-12-28 | 100 |"), true);
  });
});

describe("markdownForPreview", () => {
  it("fences YAML frontmatter so Streamdown does not treat --- as rules", () => {
    const preview = markdownForPreview(SKILL_MD);
    assert.match(preview, /^```yaml\nname: joke-generator/);
    assert.match(preview, /# Joke generator/);
    assert.doesNotMatch(preview, /^---/m);
  });
});
