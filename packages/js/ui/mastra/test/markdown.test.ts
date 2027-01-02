import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { compile } from "@tailwindcss/node";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { AssistantMarkdown, ToolMarkdown } from "../src/react/markdown.tsx";

const TABLE = "| KPI | Latest week |\n| --- | ---: |\n| Sales per store per week | $48,138.36 |";

describe("Markdown layout", () => {
  it("puts the supported styling hooks on Streamdown's actual root", () => {
    for (const [Component, className] of [
      [AssistantMarkdown, "aui-assistant-markdown"],
      [ToolMarkdown, "aui-tool-markdown"],
    ] as const) {
      const html = renderToStaticMarkup(createElement(Component, { children: "Paragraph." }));
      assert.match(html, new RegExp(`^<div class="[^"]*\\b${className}\\b`));
    }
  });

  it("gives plain fenced code the theme foreground without overriding token colors", async () => {
    const stylesheet = new URL("../src/styles.css", import.meta.url);
    const compiler = await compile(await readFile(stylesheet, "utf8"), {
      base: fileURLToPath(new URL(".", stylesheet)),
      onDependency: () => undefined,
    });
    for (const Component of [AssistantMarkdown, ToolMarkdown]) {
      const html = renderToStaticMarkup(
        createElement(Component, { children: "```text\nPaste into Genie Code\n```" }),
      );
      const classes = html.match(/^<div class="([^"]+)"/)?.[1]?.split(" ") ?? [];
      assert.ok(classes.includes("prose"));
      assert.match(html, /<pre\b[^>]*><code\b.*--sdm-c:inherit.*Paste into Genie Code/);
      // The named `text-foreground` variant is missing from some host builds.
      assert.ok(classes.includes("prose-pre:text-[var(--foreground)]"));
      const css = compiler.build(classes);
      assert.match(
        css,
        /\.prose-pre\\:text-[^{]+:where\(pre\)[^{]*\{\s*color: var\(--foreground\);/,
      );
    }
  });

  it("leaves fenced code without a second box and inline code without backticks", async () => {
    const stylesheet = new URL("../src/styles.css", import.meta.url);
    const compiler = await compile(await readFile(stylesheet, "utf8"), {
      base: fileURLToPath(new URL(".", stylesheet)),
      onDependency: () => undefined,
    });
    const css = compiler.build(["prose", "prose-code:before:content-none"]);
    assert.match(
      css,
      /\[data-streamdown="code-block-body"\] pre \{[^}]*padding: 0;[^}]*background: transparent;/,
    );
    for (const Component of [AssistantMarkdown, ToolMarkdown]) {
      const html = renderToStaticMarkup(createElement(Component, { children: "Edit `pom.xml`." }));
      assert.match(html, /prose-code:before:content-none prose-code:after:content-none/);
    }
  });

  it("compiles paragraph and heading rhythm from the published stylesheet", async () => {
    const stylesheet = new URL("../src/styles.css", import.meta.url);
    const compiler = await compile(await readFile(stylesheet, "utf8"), {
      base: fileURLToPath(new URL(".", stylesheet)),
      onDependency: () => undefined,
    });
    const css = compiler.build(["prose", "prose-sm", "prose-p:my-1.5", "prose-h3:mt-3"]);

    assert.ok(css.includes(".prose-p\\:my-1\\.5"));
    assert.ok(css.includes(".prose-h3\\:mt-3"));
  });
});

describe("streaming Markdown tables", () => {
  it("defers table cells until the response settles", () => {
    const streaming = renderToStaticMarkup(
      createElement(AssistantMarkdown, { animate: true, children: TABLE }),
    );
    const settled = renderToStaticMarkup(
      createElement(AssistantMarkdown, { animate: false, children: TABLE }),
    );

    assert.match(streaming, /Building table/);
    assert.doesNotMatch(streaming, /Sales per store per week/);
    assert.match(settled, /Sales per store per week/);
    assert.doesNotMatch(settled, /Building table/);
  });
});

describe("Markdown links", () => {
  it("preserves Streamdown link safety instead of rendering a raw anchor", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantMarkdown, {
        children: "[Example](https://example.com)",
      }),
    );

    assert.match(html, /<button[^>]*data-streamdown="link"/);
    assert.doesNotMatch(html, /<a[^>]*href="https:\/\/example\.com/);
  });

  it("autolinks a bare URL with the same safety behavior", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantMarkdown, {
        children: "Source: https://example.com/docs",
      }),
    );

    assert.match(html, /<button[^>]*data-streamdown="link"/);
    assert.match(html, />https:\/\/example\.com\/docs<\/button>/);
  });

  it("keeps numeric citation brackets with the citation link", () => {
    const html = renderToStaticMarkup(
      createElement(ToolMarkdown, {
        children: String.raw`Answer. \[[1](https://example.com/source)\]`,
      }),
    );
    assert.match(html, /whitespace-nowrap/);
    assert.match(html, />\[<button[^>]*>1<\/button>\]<\/span>/);
  });

  it("renders missing placeholder link targets as plain text", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantMarkdown, {
        children: "[Download dummy.txt](undefined)",
      }),
    );

    assert.match(html, />Download dummy\.txt<\/p>/);
    assert.doesNotMatch(html, /Blocked URL|\[blocked\]|data-streamdown="link"/);
  });

  it("keeps genuinely unsafe link targets non-clickable", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantMarkdown, {
        children: "[Unsafe](javascript:alert(1))",
      }),
    );

    assert.match(html, />Unsafe<\/p>/);
    assert.doesNotMatch(html, /<a|data-streamdown="link"/);
  });
});

describe("tool Markdown typography", () => {
  it("keeps event tables compact without reducing final response tables", () => {
    const event = renderToStaticMarkup(createElement(ToolMarkdown, { children: TABLE }));
    const response = renderToStaticMarkup(createElement(AssistantMarkdown, { children: TABLE }));
    assert.match(event, /data-slot="aui_chat-table" data-density="compact"/);
    assert.doesNotMatch(response, /data-density="compact"/);
    assert.match(response, /Columns/);
  });

  it("pins prose and inline code to one text size", () => {
    const html = renderToStaticMarkup(
      createElement(ToolMarkdown, {
        children: "Checking `market_name` before querying the next table.",
      }),
    );

    assert.match(html, /!text-xs/);
    assert.match(html, /\[&amp;_p\]:!text-xs/);
    assert.match(html, /\[&amp;_code\]:!text-xs/);
  });
});
