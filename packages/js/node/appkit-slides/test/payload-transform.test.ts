import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MastraMcpProvider } from "@dbx-tools/appkit-mastra";
import { SlidesPlugin } from "../index.ts";
import { slidesToolTransform } from "../src/_payload-transform.ts";
import { nativeContract, nativeInput, nativeOutput } from "./fixtures/native-contract.ts";

type ToolDefinition = Parameters<NonNullable<MastraMcpProvider["mastraMcpToolTransform"]>>[0];
type ToolTransform = NonNullable<ReturnType<typeof slidesToolTransform>>;
type Phase = keyof NonNullable<ToolTransform["display"]>;

const SENTINEL = "SENTINEL-7f3c-slide-body";

/** A discovered definition carrying the pinned native schemas unmodified. */
function definition(name: string): ToolDefinition {
  const withDefs = (schema: Record<string, unknown> | undefined) =>
    schema ? { ...schema, $defs: nativeContract.$defs } : undefined;
  const outputSchema = withDefs(nativeContract.outputSchemas[name]);
  return {
    name,
    inputSchema: withDefs(nativeContract.inputSchemas[name]),
    ...(outputSchema ? { outputSchema } : {}),
    server: { name: "slides" },
  } as ToolDefinition;
}

function slide(id: string, title: string) {
  return {
    schemaVersion: 1,
    id,
    kind: "content",
    title,
    notes: `${SENTINEL} speaker notes`,
    html: { css: ".lead { color: red; }", markup: `<p>${SENTINEL} markup</p>` },
    layout: { type: "stack" },
    slots: {
      main: [
        { id: "lead", type: "paragraph", text: `${SENTINEL} lead paragraph` },
        { id: "detail", type: "paragraph", text: `${SENTINEL} detail paragraph` },
      ],
    },
  };
}

async function run(
  transform: ToolTransform,
  target: "display" | "transcript",
  phase: Phase,
  context: Record<string, unknown>,
): Promise<unknown> {
  const fn = transform[target]?.[phase];
  assert.ok(fn, `${target}.${phase} transform is configured`);
  return fn({
    target,
    phase: "input-available",
    toolName: "slides_tool",
    toolCallId: "call-1",
    ...context,
  });
}

describe("Slides payload transforms", () => {
  it("summarizes an inserted slide for input, approval, suspension and transcript", async () => {
    const input = {
      sectionId: "intro",
      after: "cover",
      baseRevision: 7,
      slide: slide("growth", "Growth"),
    };
    assert.equal(nativeInput("deck_insert_slide").safeParse(input).success, true);
    const transform = slidesToolTransform(definition("deck_insert_slide"));
    assert.ok(transform);

    const expected = {
      sectionId: "intro",
      after: "cover",
      baseRevision: 7,
      slide: {
        id: "growth",
        title: "Growth",
        kind: "content",
        layout: "stack",
        blockCount: 2,
        notesCharacters: input.slide.notes.length,
        htmlCharacters: input.slide.html.css.length + input.slide.html.markup.length,
      },
    };
    for (const target of ["display", "transcript"] as const) {
      for (const phase of ["input", "approval"] as const) {
        const projected = await run(transform, target, phase, { input });
        assert.deepEqual(projected, expected);
        assert.doesNotMatch(JSON.stringify(projected), new RegExp(SENTINEL));
      }
      const suspended = await run(transform, target, "suspend", {
        input,
        suspendPayload: { input },
      });
      assert.deepEqual(suspended, { input: expected });
    }
    // Mastra suppresses raw argument deltas when no delta transform exists.
    assert.equal(transform.display?.inputDelta, undefined);
    // The caller's value is projected, never mutated.
    assert.equal(input.slide.slots.main[0]?.text, `${SENTINEL} lead paragraph`);
  });

  it("keeps the identifiers that distinguish two writes", async () => {
    const transform = slidesToolTransform(definition("deck_insert_slide"));
    assert.ok(transform);
    const first = await run(transform, "display", "approval", {
      input: { sectionId: "intro", baseRevision: 3, slide: slide("growth", "Growth") },
    });
    const second = await run(transform, "display", "approval", {
      input: { sectionId: "close", baseRevision: 4, slide: slide("risks", "Risks") },
    });
    assert.notDeepEqual(first, second);
    assert.match(JSON.stringify(second), /"risks"/);
    assert.match(JSON.stringify(second), /"close"/);
  });

  it("retains a native deck target when the discovered schema sends one", async () => {
    const transform = slidesToolTransform(definition("deck_insert_slide"));
    assert.ok(transform);
    const projected = await run(transform, "transcript", "input", {
      input: {
        targetDeck: "quarterly-review",
        sectionId: "intro",
        baseRevision: 2,
        slide: slide("growth", "Growth"),
      },
    });
    assert.equal((projected as { targetDeck?: string }).targetDeck, "quarterly-review");
  });

  it("summarizes native mutation lists without their slide documents", async () => {
    const input = {
      slideId: "growth",
      baseRevision: 9,
      mutations: [
        { op: "slide.insert", sectionId: "intro", slide: slide("extra", "Extra") },
        { op: "slide.remove", slideId: "old" },
      ],
    };
    assert.equal(nativeInput("deck_update_slide").safeParse(input).success, true);
    const transform = slidesToolTransform(definition("deck_update_slide"));
    assert.ok(transform);
    const projected = await run(transform, "transcript", "approval", { input });
    assert.deepEqual(projected, {
      slideId: "growth",
      baseRevision: 9,
      mutations: { count: 2, ops: ["slide.insert", "slide.remove"] },
    });
  });

  it("summarizes a read slide without blocks, notes, markup, assets or render data", async () => {
    const output = {
      slide: slide("growth", "Growth"),
      n: 3,
      section: "intro",
      assets: {},
      render: null,
    };
    assert.equal(nativeOutput("deck_get_slide").safeParse(output).success, true);
    const transform = slidesToolTransform(definition("deck_get_slide"));
    assert.ok(transform);
    for (const target of ["display", "transcript"] as const) {
      const projected = await run(transform, target, "output", {
        input: { slideId: "growth" },
        output,
      });
      assert.deepEqual(projected, {
        slide: {
          id: "growth",
          title: "Growth",
          kind: "content",
          layout: "stack",
          blockCount: 2,
          notesCharacters: output.slide.notes.length,
          htmlCharacters: output.slide.html.css.length + output.slide.html.markup.length,
        },
        n: 3,
        section: "intro",
        assets: { count: 0 },
        render: null,
      });
      assert.doesNotMatch(JSON.stringify(projected), new RegExp(SENTINEL));
    }
    const withAsset = await run(transform, "display", "output", {
      output: { ...output, assets: { logo: { id: "logo", alt: SENTINEL } } },
    });
    assert.deepEqual((withAsset as { assets?: unknown }).assets, { count: 1 });
    assert.doesNotMatch(JSON.stringify(withAsset), new RegExp(SENTINEL));
  });

  it("keeps revision and outline counts from a write result", async () => {
    const transform = slidesToolTransform(definition("deck_insert_slide"));
    assert.ok(transform);
    const projected = await run(transform, "display", "output", {
      output: {
        slide: slide("growth", "Growth"),
        revision: 8,
        outline: [
          {
            id: "intro",
            name: "Intro",
            slides: [
              { id: "cover", n: 1, title: "Cover" },
              { id: "growth", n: 2, title: "Growth" },
            ],
          },
        ],
      },
    });
    assert.equal((projected as { revision?: number }).revision, 8);
    assert.deepEqual((projected as { outline?: unknown }).outline, { sections: 1, slides: 2 });
    assert.doesNotMatch(JSON.stringify(projected), new RegExp(SENTINEL));
  });

  it("bounds native errors and MCP error envelopes", async () => {
    const transform = slidesToolTransform(definition("deck_insert_slide"));
    assert.ok(transform);
    const long = `Stale revision. ${"x".repeat(2_000)}`;
    const projected = await run(transform, "transcript", "error", {
      input: { sectionId: "intro", baseRevision: 1, slide: slide("growth", "Growth") },
      error: new Error(long),
    });
    assert.ok((projected as { error: string }).error.startsWith("Stale revision."));
    assert.ok((projected as { error: string }).error.length <= 500);
    const envelope = await run(transform, "display", "output", {
      output: { isError: true, content: [{ type: "text", text: "409: baseRevision 1 is stale" }] },
    });
    assert.deepEqual(envelope, { isError: true, message: "409: baseRevision 1 is stale" });
  });

  it("returns a bounded summary for malformed values without throwing", async () => {
    const transform = slidesToolTransform(definition("deck_insert_slide"));
    assert.ok(transform);
    assert.deepEqual(await run(transform, "display", "input", { input: undefined }), {
      omitted: "undefined",
    });
    assert.deepEqual(
      await run(transform, "display", "input", {
        input: { slide: "not a slide", nested: { a: 1 } },
      }),
      { slide: { characters: 11 }, omitted: ["nested"] },
    );
    const many = await run(transform, "display", "input", {
      input: { slideIds: Array.from({ length: 80 }, (_, i) => `s${i}`) },
    });
    assert.equal((many as { slideIds: unknown[] }).slideIds.length, 51);
  });

  it("leaves tools without native document fields unchanged", () => {
    for (const name of [
      "deck_list",
      "deck_get_info",
      "deck_validate",
      "deck_lint",
      "deck_list_templates",
    ]) {
      assert.equal(slidesToolTransform(definition(name)), undefined, name);
    }
  });

  it("selects tools whose schemas reach document fields through a local $ref", () => {
    const transform = slidesToolTransform({
      name: "deck_insert_slide",
      inputSchema: {
        $ref: "#/$defs/SlideInsertInput",
        $defs: {
          ...nativeContract.$defs,
          SlideInsertInput: nativeContract.inputSchemas.deck_insert_slide,
        },
      },
      server: { name: "slides" },
    } as ToolDefinition);
    assert.ok(transform);
  });

  it("is the Slides plugin's MCP tool transform", () => {
    const plugin = new SlidesPlugin({ mcpUrl: false });
    assert.ok(plugin.mastraMcpToolTransform(definition("deck_insert_slide")));
    assert.equal(plugin.mastraMcpToolTransform(definition("deck_list")), undefined);
  });
});
